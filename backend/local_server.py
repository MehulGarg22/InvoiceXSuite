"""Loopback-only development server for production REST v1 routes."""

import argparse
import base64
import hashlib
import hmac
import importlib.util
import json
import os
import secrets
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, unquote, urlsplit

from invoice_ledger_common import http_utils as http
from invoice_ledger_common.auth import SUBJECT
from invoice_ledger_common.operations import file_key, filename
from invoice_ledger_common.storage import Conflict, Memory, MemoryFiles, MissingFile, URL_TTL, checksum64

DOMAINS = ("session", "invoices", "revisions", "assets", "presets-settings", "exports",
           "originals", "import", "backup-maintenance")
ORIGIN = "http://localhost:3000"
CLIENT = "invoice-ledger-local"
DEFAULT_SUBJECT = "invoice-ledger-development"
FILE_PATH = "/api/development/files/"


class LocalFiles(MemoryFiles):
    def __init__(self):
        super().__init__()
        self.secret = secrets.token_bytes(32)

    def signature(self, method, key, expires):
        return hmac.new(self.secret, f"{method}\n{key}\n{expires}".encode(), hashlib.sha256).hexdigest()

    def url(self, method, key):
        expiry = int(time.time()) + URL_TTL
        return f"{FILE_PATH}{key}?expires={expiry}&signature={self.signature(method, key, expiry)}"

    def upload(self, key, record):
        result = super().upload(key, record)
        return {**result, "url": self.url("PUT", key)}

    def download(self, key, record, filename=None):
        return self.url("GET", key)

    def authorize(self, method, key, args):
        expiry, signature = args.get("expires", ""), args.get("signature", "")
        if (
            not expiry.isascii() or not expiry.isdecimal() or len(expiry) > 12 or int(expiry) <= time.time()
            or not signature.isascii()
            or not hmac.compare_digest(self.signature(method, key, int(expiry)), signature)
        ):
            raise http.HttpError(403, "Invalid or expired development file URL.")


class Workspace:
    def __init__(self):
        self.repo, self.files = Memory(), LocalFiles()
        from invoice_ledger_common.msmepetitions import ROUTES as case_routes, dispatch as case_dispatch
        self.case_routes, self.case_dispatch = case_routes, case_dispatch
        from invoice_ledger_common.msmerecoveries import ROUTES as recovery_routes, dispatch as recovery_dispatch
        self.recovery_routes, self.recovery_dispatch, self.recovery_repo = recovery_routes, recovery_dispatch, Memory()
        self.routes = {}
        for domain in DOMAINS:
            path = Path(__file__).parent / "lambdas" / f"invoice-ledger-{domain}" / "lambda_function.py"
            spec = importlib.util.spec_from_file_location(f"invoice_ledger_local_{domain}", path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            if self.routes.keys() & module.ROUTES.keys():
                raise RuntimeError(f"Duplicate routes in {domain}.")
            self.routes.update(module.ROUTES)

    def activate(self):
        os.environ.update(INVOICE_LEDGER_CLIENT_ID=CLIENT, INVOICE_LEDGER_ORIGIN=ORIGIN)

    def file_request(self, method, key, args, content, headers):
        self.files.authorize(method, key, args)
        parts = key.split("/")
        if len(parts) < 4 or parts[0] != "users" or not SUBJECT.fullmatch(parts[1]):
            raise http.HttpError(404, "File not found.")
        owner = parts[1]
        file_id = parts[-1].rsplit(".", 1)[0]
        if len(parts) == 5 and parts[2] in {"exports", "originals"}:
            prefix = "EXPORT" if parts[2] == "exports" else "ORIGINAL"
            record_key = f"{prefix}#{parts[3]}#{file_id}"
        elif len(parts) == 4 and parts[2] == "assets":
            record_key = f"ASSET#{file_id}"
        else:
            raise http.HttpError(404, "File not found.")
        record = self.repo.get(owner, record_key)
        if not record or record.get("_deleting") or file_key(owner, record) != key:
            raise http.HttpError(404, "File not found.")
        if method == "PUT":
            if record["status"] != "pending":
                raise Conflict("Completed files are immutable.")
            expected = {"If-None-Match": "*", "Content-Type": record["mime"],
                        "x-amz-checksum-sha256": checksum64(record["checksum"])}
            if any(headers.get(name) != value for name, value in expected.items()):
                raise http.HttpError(422, "Supply the signed upload headers.")
            self.files.write(key, content, record)
            return 204, b"", {}
        if method != "GET" or record["status"] != "complete":
            raise http.HttpError(404, "File not found.")
        with self.files.lock:
            data = self.files.objects.get(key)
        if data is None:
            raise http.HttpError(404, "File not found.")
        response_headers = {"Content-Type": record["mime"]}
        if record.get("filename"):
            extension = key.rsplit(".", 1)[1]
            from urllib.parse import quote

            response_headers["Content-Disposition"] = "attachment; filename*=UTF-8''" + quote(
                filename(record["filename"], "." + extension), safe=""
            )
        return 200, data, response_headers


def handler_for(workspace):
    workspace.activate()

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            self.timeout = 15
            super().setup()

        def log_message(self, format, *args):
            pass

        def respond(self, status, body=b"", headers=None):
            self.send_response(status)
            defaults = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Vary": "Origin"}
            if self.headers.get("Origin") == ORIGIN:
                defaults["Access-Control-Allow-Origin"] = ORIGIN
            for name, value in {**defaults, **(headers or {})}.items():
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def handle_request(self):
            try:
                if self.headers.get("Host", "").split(":", 1)[0].lower() not in {"localhost", "127.0.0.1"}:
                    raise http.HttpError(403, "Only loopback requests are accepted.")
                origin = self.headers.get("Origin")
                if origin and origin != ORIGIN:
                    raise http.HttpError(403, "Origin is not allowed.")
                if self.headers.get("Transfer-Encoding"):
                    raise http.HttpError(400, "Use Content-Length.")
                url = urlsplit(self.path)
                query = dict(parse_qsl(url.query, keep_blank_values=True, max_num_fields=50))
                is_file = url.path.startswith(FILE_PATH)
                if is_file and self.command == "OPTIONS" and origin == ORIGIN:
                    return self.respond(204, headers={
                        "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
                        "Access-Control-Allow-Headers": "Content-Type, If-None-Match, x-amz-checksum-sha256",
                    })
                length = int(self.headers.get("Content-Length", "0"))
                if length < 0:
                    raise ValueError()
                if length > (8 * 1024 * 1024 if is_file else http.MAX_BODY):
                    raise http.HttpError(413, "Request is too large.")
                content = self.rfile.read(length)
                if len(content) != length:
                    raise http.HttpError(400, "Incomplete request.")
                if is_file:
                    status, data, headers = workspace.file_request(
                        self.command, unquote(url.path[len(FILE_PATH):]), query, content, self.headers,
                    )
                    return self.respond(status, data, headers)
                subject = self.headers.get("X-Invoice-Ledger-Dev-User", DEFAULT_SUBJECT)
                route = next((
                    (template, params) for entry in {**workspace.routes, **workspace.case_routes, **workspace.recovery_routes}
                    for method, template in [entry.split(" ", 1)]
                    if method == self.command and (params := http.path_match(template, url.path)) is not None
                ), (None, None))
                event = {
                    "httpMethod": self.command, "path": url.path, "resource": route[0],
                    "pathParameters": route[1], "queryStringParameters": query or None,
                    "headers": dict(self.headers), "body": base64.b64encode(content).decode(),
                    "isBase64Encoded": True, "requestContext": {"authorizer": {"claims": {
                        "sub": subject, "aud": CLIENT, "token_use": "id", "exp": int(time.time()) + 300,
                    }}},
                }
                is_recovery = url.path == "/api/msmepetitions/recoveries" or url.path.startswith("/api/msmepetitions/recoveries/")
                with http.use_stores(workspace.recovery_repo if is_recovery else workspace.repo, workspace.files):
                    result = workspace.recovery_dispatch(event) if is_recovery else workspace.case_dispatch(event) if url.path.startswith("/api/msmepetitions/") else http.dispatch(event, workspace.routes)
                if self.command == "OPTIONS" and result["statusCode"] == 204:
                    result["headers"]["Access-Control-Allow-Headers"] += ", X-Invoice-Ledger-Dev-User"
                self.respond(result["statusCode"], result["body"].encode(), result["headers"])
            except (http.HttpError, Conflict, MissingFile) as error:
                status = error.status if isinstance(error, http.HttpError) else 409 if isinstance(error, Conflict) else 422
                self.respond(status, json.dumps({"detail": str(error)}).encode(), {"Content-Type": "application/json"})
            except ValueError:
                self.respond(400)

        do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = handle_request

    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler_for(Workspace())) as server:
        print(f"InvoiceLedger local REST API at http://localhost:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
