"""Consume claims verified by the REST API Cognito authorizer."""

import os
import re
import time
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from hmac import compare_digest

SUBJECT = re.compile(r"[a-zA-Z0-9_-]{1,128}")


class AuthError(Exception):
    status = 401


def require_owner(event: dict) -> str:
    claims = event
    for key in ("requestContext", "authorizer", "claims"):
        claims = claims.get(key) if isinstance(claims, dict) else None
    if not isinstance(claims, dict):
        raise AuthError("Sign in to open InvoiceLedger.")

    client = os.getenv("INVOICE_LEDGER_CLIENT_ID")
    audience = claims.get("aud")
    subject = claims.get("sub")
    expiry = claims.get("exp")
    try:
        expires = Decimal(str(expiry)) if type(expiry) in (int, float, str) else Decimal('NaN')
        valid_expiry = expires.is_finite() and expires > Decimal(str(time.time()))
    except InvalidOperation:
        try:
            # REST Cognito authorizers serialize NumericDate claims as UTC date strings.
            expires_at = datetime.strptime(expiry, "%a %b %d %H:%M:%S UTC %Y").replace(tzinfo=timezone.utc)
            valid_expiry = expires_at.timestamp() > time.time()
        except (TypeError, ValueError):
            valid_expiry = False

    if (
        valid_expiry and claims.get("token_use") == "id"
        and client and isinstance(audience, str) and compare_digest(client.encode(), audience.encode())
        and isinstance(subject, str) and SUBJECT.fullmatch(subject)
    ):
        return subject
    raise AuthError("Sign in to open InvoiceLedger.")
