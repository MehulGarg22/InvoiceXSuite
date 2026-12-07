"""API Gateway REST v1 Lambda proxy adapter."""

import base64
import json
import logging
import os
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from functools import lru_cache
from urllib.parse import unquote

from pydantic import TypeAdapter, ValidationError

from .auth import AuthError, require_owner
from .models import Id
from .storage import Conflict, Dynamo, MissingFile, S3Files, TooLarge

MAX_BODY = 2 * 1024 * 1024 + 65536
IDENTIFIER = TypeAdapter(Id)
log = logging.getLogger(__name__)


class HttpError(Exception):
    def __init__(self, status, detail, fields=None):
        super().__init__(detail)
        self.status = status
        self.fields = fields


def invalid(location, error):
    return HttpError(422, "Invalid request.", [
        {"path": [*location, *item["loc"]], "message": item["type"]}
        for item in error.errors(include_input=False, include_url=False)
    ])


def body_bytes(event):
    body = event.get("body")
    if body is None:
        return b""
    if not isinstance(body, str):
        raise HttpError(422, "Invalid request.", [{"path": ["body"], "message": "string_type"}])
    encoded = event.get("isBase64Encoded", False)
    if type(encoded) is not bool:
        raise HttpError(400, "Invalid request encoding.")
    limit = 4 * ((MAX_BODY + 2) // 3) if encoded else MAX_BODY
    if len(body) > limit:
        raise TooLarge("Request is too large.")
    try:
        content = base64.b64decode(body, validate=True) if encoded else body.encode("utf-8")
    except ValueError:
        raise HttpError(422, "Invalid request.", [{"path": ["body"], "message": "body_encoding"}]) from None
    if len(content) > MAX_BODY:
        raise TooLarge("Request is too large.")
    return content


@dataclass
class Request:
    owner: str
    path: dict
    query: dict
    content: bytes
    headers: dict

    def body(self, model):
        if not self.content:
            raise HttpError(422, "Invalid request.", [{"path": ["body"], "message": "missing"}])
        try:
            return model.model_validate_json(self.content)
        except ValidationError as error:
            raise invalid(["body"], error) from None

    def query_value(self, name, value_type):
        try:
            return TypeAdapter(value_type).validate_python(self.query.get(name))
        except ValidationError as error:
            raise invalid(["query", name], error) from None


@lru_cache(maxsize=1)
def dynamo_repository():
    return Dynamo(os.environ["INVOICE_LEDGER_TABLE"])


@lru_cache(maxsize=1)
def s3_file_store():
    return S3Files(os.environ["INVOICE_LEDGER_BUCKET"])


stores = ContextVar("invoice_ledger_stores", default=None)


@contextmanager
def use_stores(repo, files):
    token = stores.set((repo, files))
    try:
        yield
    finally:
        stores.reset(token)


def repository():
    local = stores.get()
    return local[0] if local else dynamo_repository()


def file_store():
    local = stores.get()
    return local[1] if local else s3_file_store()


def get_record(repo, owner, key):
    item = repo.get(owner, key)
    if item is None or item.get("_deleting") or item.get("_deleted") or item.get("_restore"):
        raise HttpError(404, "Record not found.")
    return item


def listing(repo, owner, prefix, cursor=None, *, exclude_archived=False):
    if cursor is not None and (not isinstance(cursor, str) or not cursor.startswith(prefix) or len(cursor) > 260):
        raise HttpError(422, "Invalid pagination cursor.")
    items, next_cursor = repo.page(owner, prefix, cursor)
    return {
        "items": [
            item for item in items
            if not item.get("_deleting") and not item.get("_deleted") and not item.get("_restore")
            and not (exclude_archived and item.get("archived"))
        ],
        "cursor": next_cursor,
    }


def path_match(template, path):
    names, values = template.split("/"), path.split("/")
    if len(names) != len(values):
        return None
    result = {}
    for name, value in zip(names, values):
        if name.startswith("{"):
            result[name[1:-1]] = unquote(value)
        elif name != value:
            return None
    return result


def route_candidates(event, routes):
    resource = event.get("resource")
    for key, route in routes.items():
        verb, template = key.split(" ", 1)
        if resource not in (None, "/{proxy+}", template):
            continue
        params = path_match(template, event["path"])
        if params is not None:
            yield verb, route, params


def object_field(event, field):
    value = event.get(field)
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise HttpError(400, "Expected a REST API v1 proxy event.")
    return value


def dispatch(event, routes):
    headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Vary": "Origin"}
    try:
        method, path = event.get("httpMethod"), event.get("path")
        if event.get("version") == "2.0" or not isinstance(method, str) or not isinstance(path, str):
            raise HttpError(400, "Expected a REST API v1 proxy event.")
        incoming = {key.lower(): value for key, value in object_field(event, "headers").items()}
        origins = {value.strip() for value in os.getenv("INVOICE_LEDGER_ORIGIN", "").split(",")}
        origin = incoming.get("origin")
        allowed_origin = bool(origin and origin != "*" and origin in origins)
        if allowed_origin:
            headers["Access-Control-Allow-Origin"] = origin
        candidates = list(route_candidates(event, routes))
        if method == "OPTIONS":
            methods = sorted({verb for verb, _, _ in candidates})
            if not methods:
                raise HttpError(404, "Route not found.")
            if not allowed_origin:
                raise HttpError(403, "Origin is not allowed.")
            headers.update({
                "Access-Control-Allow-Methods": ", ".join([*methods, "OPTIONS"]),
                "Access-Control-Allow-Headers": "Authorization, Content-Type",
            })
            status, payload = 204, None
        else:
            owner = require_owner(event)
            for verb, (handler, status), params in candidates:
                if verb == method:
                    explicit = object_field(event, "pathParameters")
                    for name, value in params.items():
                        if name in explicit and explicit[name] != value:
                            raise HttpError(400, "Path parameters do not match the request path.")
                        try:
                            params[name] = IDENTIFIER.validate_python(value)
                        except ValidationError as error:
                            raise invalid(["path", name], error) from None
                    query = object_field(event, "queryStringParameters")
                    payload = handler(Request(owner, params, query, body_bytes(event), incoming))
                    break
            else:
                raise HttpError(404, "Route not found.")
    except ValidationError as error:
        status = 422
        payload = {"detail": "Invalid request.", "fields": invalid(["body"], error).fields}
    except (AuthError, HttpError, Conflict, TooLarge, MissingFile) as error:
        if isinstance(error, (AuthError, HttpError)):
            status = error.status
        else:
            status = 409 if isinstance(error, Conflict) else 413 if isinstance(error, TooLarge) else 422
        payload = {"detail": str(error)}
        if isinstance(error, HttpError) and error.fields is not None:
            payload["fields"] = error.fields
    except Exception as error:
        log.error("InvoiceLedger request failed (%s)", type(error).__name__)
        status, payload = 500, {"detail": "The request could not be completed."}
    if status != 204:
        headers["Content-Type"] = "application/json"
    return {"statusCode": status, "headers": headers, "isBase64Encoded": False,
            "body": "" if status == 204 else json.dumps(payload, ensure_ascii=False)}
