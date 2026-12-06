"""Tenant-aware invoice and file operations shared across handler groups."""

import re
from datetime import datetime, timedelta, timezone

from . import http_utils as http
from .storage import URL_TTL, Conflict, now

ASSET_KINDS = {"logoAssetId": "logo", "signatureAssetId": "signature", "stampAssetId": "stamp"}
EXTENSIONS = {"application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "text/plain": "txt",
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx"}


def validate_assets(owner, branding):
    repo = http.repository()
    for field, kind in ASSET_KINDS.items():
        asset_id = getattr(branding, field)
        if asset_id is None:
            continue
        asset = http.get_record(repo, owner, f"ASSET#{asset_id}")
        if asset["status"] != "complete":
            raise Conflict(f"Complete the {kind} upload before saving it.")
        if asset.get("kind") not in {None, kind}:
            raise Conflict(f"Select an asset registered as {kind}.")


def file_record_key(record):
    if record.get("kind") == "original":
        return f"ORIGINAL#{record['invoiceId']}#{record['id']}"
    if record.get("invoiceId"):
        return f"EXPORT#{record['invoiceId']}#{record['id']}"
    return f"ASSET#{record['id']}"


def relative_file_key(record):
    extension = EXTENSIONS[record["mime"]]
    if record.get("kind") == "original":
        return f"originals/{record['invoiceId']}/{record['id']}.{extension}"
    if record.get("invoiceId"):
        return f"exports/{record['invoiceId']}/{record['id']}.{extension}"
    return f"assets/{record['id']}.{extension}"


def file_key(owner, record):
    return f"users/{owner}/{relative_file_key(record)}"


def filename(value, extension=".pdf"):
    value = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]', "-", value).strip(" .")
    value = re.sub(re.escape(extension) + r"$", "", value, flags=re.IGNORECASE).strip(" .")[:120]
    if re.fullmatch(r"(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?", value, re.I):
        value = "_" + value
    return (value or "invoice") + extension


def pending(owner, data, *, issue_upload=True):
    repo = http.repository()
    key = file_record_key(data)
    current = repo.get(owner, key)
    if current is None:
        record = {**data, "storageKey": relative_file_key(data), "status": "pending", "createdAt": now()}
        try:
            current = repo.put(owner, key, record, create=True)
        except Conflict:
            current = repo.get(owner, key)
            if current is None:
                raise
    if current.get("_deleting") or current.get("_deleted") or current.get("archived") or current.get("_restore"):
        raise Conflict("This file ID has been retired.")
    if any(current.get(field) != value for field, value in data.items()):
        raise Conflict("An upload with different metadata already uses this ID.")
    upload = None
    if current["status"] == "pending":
        expiry = datetime.now(timezone.utc) + timedelta(seconds=URL_TTL + 5)
        reserved = {**current, "_uploadExpiresAt": expiry.isoformat()}
        current = repo.put(owner, key, reserved, prior=current)
        if issue_upload:
            upload = http.file_store().upload(file_key(owner, current), current)
    return {"record": public_file(current), "upload": upload}


def public_file(record):
    return {key: value for key, value in record.items() if not key.startswith("_")}


def complete(owner, key):
    repo = http.repository()
    current = http.get_record(repo, owner, key)
    if current.get("archived"):
        raise Conflict("This file ID has been retired.")
    if current["status"] == "complete":
        return public_file(current)
    http.file_store().verify(file_key(owner, current), current)
    try:
        return repo.put(owner, key, {**public_file(current), "status": "complete"}, prior=current)
    except Conflict:
        updated = http.get_record(repo, owner, key)
        if updated["status"] == "complete" and not updated.get("archived"):
            return public_file(updated)
        raise


def download(owner, key, name=None):
    current = http.get_record(http.repository(), owner, key)
    if current["status"] != "complete":
        raise Conflict("Complete the upload before downloading it.")
    return {"url": http.file_store().download(file_key(owner, current), current, name)}


def remove_file(owner, key, existing):
    """Retire a pending upload before removing bytes; retain its ID until maintenance."""
    repo = http.repository()
    if not existing.get("_deleting"):
        existing = repo.put(owner, key, {**existing, "_deleting": True}, prior=existing)
    http.file_store().delete(file_key(owner, existing))
    # Keep the tombstone for cleanup of PUT URLs signed before retirement.


def delete_asset(owner, key):
    repo = http.repository()
    current = repo.get(owner, key)
    if current is None or current.get("archived"):
        return
    if current["status"] == "complete":
        # Snapshots and revisions can still resolve assets removed from the picker.
        repo.put(owner, key, {**current, "archived": True}, prior=current)
    else:
        remove_file(owner, key, current)
