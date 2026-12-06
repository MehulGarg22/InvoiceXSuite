"""Consume claims verified by the HTTP API JWT authorizer at the Lambda boundary."""

import os
import time
from hmac import compare_digest


class AuthError(Exception):
    def __init__(self, status, detail):
        super().__init__(detail)
        self.status = status


def require_owner(event: dict) -> str:
    claims = event
    for key in ("requestContext", "authorizer", "jwt", "claims"):
        claims = claims.get(key) if isinstance(claims, dict) else None
    if not isinstance(claims, dict):
        claims = {}
    exp = claims.get("exp")
    try:
        valid_exp = type(exp) in (int, str) and int(exp) > int(time.time())
    except ValueError:
        valid_exp = False
    client = os.getenv("DDG_CLIENT_ID")
    if not valid_exp or claims.get("token_use") != "access" or not client or claims.get("client_id") != client:
        raise AuthError(401, "Sign in to open your resumes.")

    owner = os.getenv("DDG_OWNER_SUB")
    auth_owner = os.getenv("DDG_AUTH_OWNER_SUB")
    sub = claims.get("sub")
    if not owner or not auth_owner or not isinstance(sub, str) or not compare_digest(auth_owner.encode(), sub.encode()):
        raise AuthError(403, "This application is private.")
    return owner
