"""Loopback development transport for the production Lambda handlers."""

import argparse
import base64
import importlib.util
import json
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from ddg_common import http_utils as http
from ddg_common.operations import file_key
from ddg_common.storage import Memory, MemoryFiles, Conflict, MissingFile

DOMAINS = ("session", "resumes", "revisions", "exports", "originals", "assets",
           "presets-settings", "import", "backup-maintenance")


class Workspace:
    def __init__(self):
        self.repo, self.files = Memory(), MemoryFiles()
        self.routes = {}
        for domain in DOMAINS:
            path = Path(__file__).parent / "lambdas" / ("ddg-" + domain) / "lambda_function.py"
            spec = importlib.util.spec_from_file_location("local_" + domain, path)
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            self.routes.update(module.ROUTES)
        assert len(self.routes) == 40

    def activate(self):
        http.repository = lambda: self.repo
        http.file_store = lambda: self.files
        os.environ.update(DDG_OWNER_SUB="ddg-development", DDG_AUTH_OWNER_SUB="ddg-development",
                          DDG_CLIENT_ID="ddg-local", DDG_ORIGIN="http://localhost:3000")

    def file_request(self, method, key, content):
        owner = "ddg-development"
        if not key.startswith("users/" + owner + "/"):
            raise http.HttpError(404, "File not found.")
        parts = key.split("/")
        if len(parts) == 5 and parts[2] in ("exports", "originals"):
            prefix = "EXPORT" if parts[2] == "exports" else "ORIGINAL"
            record_key = f"{prefix}#{parts[3]}#{parts[4].rsplit('.', 1)[0]}"
        elif len(parts) == 4 and parts[2] == "assets":
            record_key = "ASSET#" + parts[3].rsplit(".", 1)[0]
        else:
            raise http.HttpError(404, "File not found.")
        record = self.repo.get(owner, record_key) or http.get_record(self.repo, owner, "RESTORE#" + record_key)
        if file_key(owner, record) != key:
            raise http.HttpError(404, "File not found.")
        if method == "PUT":
            if record.get("status", "pending") != "pending":
                raise Conflict("Completed files are immutable.")
            if len(content) > record["size"]:
                raise http.HttpError(413, "Upload exceeds the expected size.")
            self.files.write(key, content, record)
            return 204, b"", None
        if method != "GET":
            raise http.HttpError(404, "Not Found")
        if record.get("status") != "complete" or record.get("_deleting"):
            raise Conflict("Complete the upload before downloading it.")
        return 200, self.files.objects[key], record["mime"]


def handler_for(workspace):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

        def respond(self, status, body=b"", headers=None):
            self.send_response(status)
            defaults = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Vary": "Origin"}
            if self.headers.get("Origin") == "http://localhost:3000":
                defaults["Access-Control-Allow-Origin"] = "http://localhost:3000"
            for name, value in {**defaults, **(headers or {})}.items():
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            if self.headers.get("Origin") != "http://localhost:3000":
                return self.respond(403)
            self.respond(204, headers={
                "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type, Authorization, If-None-Match",
            })

        def handle_request(self):
            try:
                origin = self.headers.get("Origin")
                if origin and origin != "http://localhost:3000":
                    raise http.HttpError(403, "Origin is not allowed.")
                if self.headers.get("Transfer-Encoding"):
                    raise http.HttpError(400, "Use Content-Length.")
                length = int(self.headers.get("Content-Length", "0"))
                if length < 0:
                    raise ValueError()
                url = urlsplit(self.path)
                file_path = "/api/development/files/"
                limit = 8 * 1024 * 1024 if url.path.startswith(file_path) else http.MAX_BODY
                if length > limit:
                    raise http.HttpError(413, "Request is too large.")
                content = self.rfile.read(length)
                if len(content) != length:
                    raise http.HttpError(400, "Incomplete request.")
                if url.path.startswith(file_path):
                    status, data, mime = workspace.file_request(self.command, unquote(url.path[len(file_path):]), content)
                    return self.respond(status, data, {"Content-Type": mime} if mime else {})
                event = {
                    "version": "2.0", "rawPath": url.path, "rawQueryString": url.query,
                    "headers": dict(self.headers), "body": base64.b64encode(content).decode(),
                    "isBase64Encoded": True,
                    "requestContext": {"http": {"method": self.command}, "authorizer": {"jwt": {"claims": {
                        "sub": "ddg-development", "client_id": "ddg-local", "token_use": "access",
                        "exp": int(time.time()) + 300,
                    }}}},
                }
                result = http.dispatch(event, workspace.routes)
                self.respond(result["statusCode"], result["body"].encode(), result["headers"])
            except (http.HttpError, Conflict, MissingFile) as error:
                status = error.status if isinstance(error, http.HttpError) else 409 if isinstance(error, Conflict) else 422
                self.respond(status, json.dumps({"detail": str(error)}).encode(), {"Content-Type": "application/json"})
            except ValueError:
                self.respond(400)

        do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = handle_request
    return Handler


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--state", type=Path)
    args = parser.parse_args()
    workspace = Workspace()
    if args.state:
        saved = json.loads(args.state.read_text())
        for key, value in saved["records"].items():
            workspace.repo.put("ddg-development", key, value)
        workspace.files.objects.update({k: base64.b64decode(v) for k, v in saved["files"].items()})
    workspace.activate()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler_for(workspace))
    print(f"DDG local Lambda router at http://localhost:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
