"""HTTP API payload v2 adapter shared by the domain Lambda entry points."""

import base64
import binascii
import json
import logging
import os
from dataclasses import dataclass
from functools import lru_cache
from urllib.parse import parse_qsl, unquote

from pydantic import TypeAdapter, ValidationError

from .auth import AuthError, require_owner
from .models import Id
from .storage import Conflict, Dynamo, MissingFile, S3Files, TooLarge

MAX_BODY = 2 * 1024 * 1024 + 65536
IDENTIFIER = TypeAdapter(Id)
BOOLEAN = TypeAdapter(bool)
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
    if event.get("isBase64Encoded"):
        if len(body) > 4 * ((MAX_BODY + 2) // 3):
            raise TooLarge("Request is too large.")
        try:
            content = base64.b64decode(body, validate=True)
        except (ValueError, binascii.Error):
            raise HttpError(422, "Invalid request.", [{"path": ["body"], "message": "base64_decode"}]) from None
    else:
        if len(body) > MAX_BODY:
            raise TooLarge("Request is too large.")
        content = body.encode("utf-8")
    if len(content) > MAX_BODY:
        raise TooLarge("Request is too large.")
    return content


@dataclass
class Request:
    owner: str
    path: dict
    query: dict
    content: bytes
    headers: dict | None = None

    def body(self, model):
        if not self.content:
            raise HttpError(422, "Invalid request.", [{"path": ["body"], "message": "missing"}])
        try:
            return model.model_validate_json(self.content)
        except ValidationError as error:
            raise invalid(["body"], error) from None

    def flag(self, name, default=False):
        try:
            return BOOLEAN.validate_python(self.query.get(name, default))
        except ValidationError as error:
            raise invalid(["query", name], error) from None


@lru_cache(maxsize=1)
def repository():
    return Dynamo(os.environ["DDG_TABLE"])


@lru_cache(maxsize=1)
def file_store():
    return S3Files(os.environ["DDG_BUCKET"])


def get_record(repo, owner, key):
    item = repo.get(owner, key)
    if item is None:
        raise HttpError(404, "Record not found.")
    return item


def listing(repo, owner, prefix, cursor=None):
    if cursor and (not cursor.startswith(prefix) or len(cursor) > 260):
        raise HttpError(422, "Invalid pagination cursor.")
    items, next_cursor = repo.page(owner, prefix, cursor)
    return {"items": [item for item in items if not item.get("_deleting")], "cursor": next_cursor}


def match_route(event, routes):
    method = event.get("requestContext", {}).get("http", {}).get("method")
    route_key = event.get("routeKey")
    raw_parts = event.get("rawPath", "").split("/")
    for key, (handler, status) in routes.items():
        verb, template = key.split(" ", 1)
        if method != verb:
            continue
        names = template.split("/")
        if route_key and route_key != "$default":
            if key != route_key:
                continue
            params = event.get("pathParameters") or {}
        else:
            if len(names) != len(raw_parts) or any(
                name != part for name, part in zip(names, raw_parts) if not name.startswith("{")
            ):
                continue
            params = {name[1:-1]: unquote(part) for name, part in zip(names, raw_parts) if name.startswith("{")}
        path = {}
        for name in names:
            if name.startswith("{"):
                field = name[1:-1]
                try:
                    path[field] = IDENTIFIER.validate_python(params.get(field))
                except ValidationError as error:
                    raise invalid(["path", field], error) from None
        return handler, status, path
    raise HttpError(404, "Not Found")


def dispatch(event, routes):
    headers = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Vary": "Origin"}
    incoming = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    origin = os.getenv("DDG_ORIGIN")
    if origin and origin != "*" and incoming.get("origin") == origin:
        headers["Access-Control-Allow-Origin"] = origin
    try:
        if event.get("version") != "2.0":
            raise HttpError(400, "Expected HTTP API payload version 2.0.")
        owner = require_owner(event)
        handler, status, path = match_route(event, routes)
        query = (dict(parse_qsl(event["rawQueryString"], keep_blank_values=True)) if event.get("rawQueryString")
                 else event.get("queryStringParameters") or {})
        payload = handler(Request(owner, path, query, body_bytes(event), incoming))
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
        log.error("DDG request failed (%s)", type(error).__name__)
        status, payload = 500, {"detail": "The request could not be completed."}
    if status != 204:
        headers["Content-Type"] = "application/json"
    return {"statusCode": status, "headers": headers, "isBase64Encoded": False,
            "body": "" if status == 204 else json.dumps(payload, ensure_ascii=False)}
