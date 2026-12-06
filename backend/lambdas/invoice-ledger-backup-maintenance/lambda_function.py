from datetime import datetime, timedelta, timezone
from typing import Literal

from pydantic import Field

from invoice_ledger_common import http_utils as http
from invoice_ledger_common.attachments import ExportRequest, OriginalRequest, original_data
from invoice_ledger_common.models import AssetRequest, Backup, Id, Model, Revision, Settings, serialize
from invoice_ledger_common.operations import (
    ASSET_KINDS, file_key, file_record_key, filename, public_file, relative_file_key,
)
from invoice_ledger_common.storage import Conflict, TooLarge, URL_TTL, now, validate_transaction

COLLECTIONS = {
    "invoices": "INVOICE#", "revisions": "REVISION#", "exports": "EXPORT#",
    "originals": "ORIGINAL#", "assets": "ASSET#", "presets": "PRESET#",
}
FILE_COLLECTIONS = {"assets", "originals", "exports"}


class RestorePlan(Model):
    mode: Literal["merge", "replace"]
    confirmed: bool = Field(strict=True)
    backup: Backup


class StageFile(Model):
    asset: AssetRequest | None = None
    original: OriginalRequest | None = None
    export: ExportRequest | None = None
    invoiceId: Id | None = None


def unavailable(record):
    return record is None or record.get("_deleted") or record.get("_deleting") or record.get("_restore")


def manifest(request):
    settings = http.repository().get(request.owner, "SETTINGS")
    return {"schemaVersion": 1, "createdAt": now(), "settings": settings or serialize(Settings())}


def collection_page(request):
    name = request.path["collection"]
    if name not in COLLECTIONS:
        raise http.HttpError(404, "Backup collection not found.")
    page = http.listing(http.repository(), request.owner, COLLECTIONS[name], request.query.get("cursor"))
    items = [public_file(data) for data in page["items"] if published(request.owner, name, data)]
    return {"items": items, "cursor": page["cursor"]}


def published(owner, collection, data):
    if collection in FILE_COLLECTIONS and data.get("status") != "complete":
        return False
    if "invoiceId" not in data:
        return True
    return not unavailable(http.repository().get(owner, "INVOICE#" + data["invoiceId"]))


def stage_file(request):
    body = request.body(StageFile)
    if sum(value is not None for value in (body.asset, body.original, body.export)) != 1:
        raise http.HttpError(422, "Supply metadata for one backup file.")
    if body.asset is not None:
        if body.invoiceId is not None:
            raise http.HttpError(422, "An asset does not belong to a single invoice.")
        data = serialize(body.asset)
    else:
        invoice_id = body.invoiceId
        if invoice_id is None:
            raise http.HttpError(422, "Supply the invoice ID for this attachment.")
        if body.original is not None:
            data = original_data(invoice_id, serialize(body.original))
        else:
            data = {**serialize(body.export), "invoiceId": invoice_id, "filename": filename(body.export.filename)}

    repo, owner = http.repository(), request.owner
    key = file_record_key(data)
    previous = repo.get(owner, key)
    if previous:
        if previous.get("_deleted") or previous.get("_deleting") or not same_bytes(previous, data):
            raise Conflict("This file ID already belongs to a different or retired file.")
        if previous["status"] == "complete":
            return {"upload": None}
        if not previous.get("_restore"):
            raise Conflict("A regular upload already uses this file ID.")
    expiry = datetime.now(timezone.utc) + timedelta(seconds=URL_TTL + 5)
    created = previous["createdAt"] if previous else now()
    reserved = {**data, "_restore": True, "_uploadExpiresAt": expiry.isoformat(), "status": "pending",
                "createdAt": created, "storageKey": relative_file_key(data)}
    repo.put(owner, key, reserved, create=previous is None, prior=previous)
    return {"upload": http.file_store().upload(file_key(owner, reserved), reserved)}


def same_bytes(left, right):
    return all(left.get(field) == right.get(field) for field in ("mime", "size", "checksum"))


def backup_rows(backup):
    for collection, prefix in COLLECTIONS.items():
        for item in getattr(backup, collection):
            data = serialize(item)
            if collection in FILE_COLLECTIONS:
                key = file_record_key(data)
                data["storageKey"] = relative_file_key(data)
                if data["status"] != "complete":
                    raise http.HttpError(422, "Backup files must be complete.")
                if collection in {"exports", "originals"}:
                    ext = "." + data["storageKey"].rsplit(".", 1)[1]
                    data["filename"] = filename(data["filename"], ext)
            elif collection == "revisions":
                key = f"{prefix}{data['invoiceId']}#{data['id']}"
            else:
                key = prefix + data["id"]
            yield key, collection, data


def verify_file(owner, data, previous):
    if not previous or not same_bytes(previous, data):
        raise Conflict("Stage and upload matching bytes before restoring the backup.")
    if previous.get("_deleted") or previous.get("_deleting"):
        raise Conflict("A retired file ID cannot be restored.")
    if previous.get("status") != "complete" and not previous.get("_restore"):
        raise Conflict("A regular upload already uses this file ID.")
    if (data.get("kind"), data.get("revisionId")) != (previous.get("kind"), previous.get("revisionId")):
        raise Conflict("Backup file metadata conflicts with the reserved file.")
    http.file_store().verify(file_key(owner, data), data)


def restore_backup(request):
    body = request.body(RestorePlan)
    if not body.confirmed:
        raise http.HttpError(422, "Review and confirm the restore first.")
    repo, owner = http.repository(), request.owner
    rows = list(backup_rows(body.backup))
    if len(rows) > 99:
        raise TooLarge("A restore supports at most 99 backup records plus settings.")
    planned, compared, changes = {}, {}, {}
    for key, collection, data in rows:
        if key in planned:
            raise http.HttpError(422, "Backup contains duplicate record IDs.")
        previous = repo.get(owner, key)
        if previous and (previous.get("_deleting") or previous.get("_deleted")):
            raise Conflict("A retired record ID cannot be restored.")
        if collection in FILE_COLLECTIONS:
            verify_file(owner, data, previous)
        if collection == "revisions" and previous is not None and serialize(Revision.model_validate(previous)) != data:
            raise Conflict("A revision ID already contains a different immutable snapshot.")
        compared[key] = previous
        if not unavailable(previous) and (previous == data or body.mode == "merge"):
            planned[key] = previous
            continue
        if collection == "invoices" and previous is not None:
            data = {**data, "version": previous["version"] + 1, "updatedAt": now()}
        changes[key] = planned[key] = data

    def resolve(key):
        if key not in planned:
            previous = repo.get(owner, key)
            planned[key] = compared[key] = previous
        record = planned[key]
        if unavailable(record):
            raise Conflict("The backup references a record absent from the resulting workspace.")
        return record

    for key, collection, _ in rows:
        record = planned[key]
        if collection in {"revisions", "exports", "originals"}:
            resolve("INVOICE#" + record["invoiceId"])
        if collection == "exports":
            resolve(f"REVISION#{record['invoiceId']}#{record['revisionId']}")
        if collection in {"invoices", "revisions", "presets"}:
            branding = record if collection == "presets" else record["snapshot"]
            for field, kind in ASSET_KINDS.items():
                if branding.get(field) is not None:
                    asset = resolve("ASSET#" + branding[field])
                    if asset["status"] != "complete" or asset.get("kind") not in {None, kind}:
                        raise Conflict("The backup requires complete assets of the matching kind.")

    settings = repo.get(owner, "SETTINGS")
    if settings is None or body.mode == "replace":
        compared["SETTINGS"] = settings
        changes["SETTINGS"] = {**serialize(body.backup.settings), "version": (settings or {}).get("version", 0) + 1}
    writes = [(key, data, compared[key]) for key, data in changes.items()]
    checks = [(key, prior) for key, prior in compared.items() if key not in changes]
    validate_transaction(writes, checks)
    if writes:
        repo.restore(owner, writes, checks=checks)
    return {"restored": len(writes)}


def cleanup_page(request, prefix):
    cursor = request.query.get("cursor")
    if cursor is not None and (not cursor.startswith(prefix) or len(cursor) > 260):
        raise http.HttpError(422, "Invalid pagination cursor.")
    return http.repository().page(request.owner, prefix, cursor, size=25)


def clean_file(owner, record, *, force=False):
    key = file_record_key(record)
    if record.get("_cleaned"):
        return False
    current_time = now()
    if record.get("_uploadExpiresAt", "").replace("+00:00", "Z") > current_time:
        return False
    old = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat().replace("+00:00", "Z")
    if not (record.get("_deleting") or force or (record["status"] == "pending" and record["createdAt"] < old)):
        return False
    repo = http.repository()
    tombstone = {**record, "_deleting": True}
    try:
        repo.put(owner, key, tombstone, prior=record)
    except Conflict:
        return False
    http.file_store().delete(file_key(owner, record))
    retained = {field: tombstone[field] for field in ("id", "invoiceId", "mime", "kind", "status") if field in tombstone}
    try:
        repo.put(owner, key, {**retained, "_deleting": True, "_cleaned": True}, prior=tombstone)
    except Conflict:
        current = repo.get(owner, key)
        if current and current.get("_cleaned"):
            return False
        raise
    return True


def clean_pending(request):
    collection = request.query.get("collection", "assets")
    if collection not in FILE_COLLECTIONS:
        raise http.HttpError(422, "Select assets, exports or originals.")
    records, cursor = cleanup_page(request, COLLECTIONS[collection])
    removed = sum(clean_file(request.owner, item) for item in records)
    return {"removed": removed, "cursor": cursor}


def clean_invoice(request):
    repo, owner = http.repository(), request.owner
    invoice_id = request.path["invoice_id"]
    parent = repo.get(owner, "INVOICE#" + invoice_id)
    if not parent or not parent.get("_deleted"):
        raise http.HttpError(404, "Deleted invoice not found.")
    collection = request.query.get("collection", "revisions")
    if collection not in {"revisions", "exports", "originals"}:
        raise http.HttpError(422, "Select revisions, exports or originals.")
    prefix = f"{COLLECTIONS[collection]}{invoice_id}#"
    records, cursor = cleanup_page(request, prefix)
    removed = 0
    for record in records:
        if collection == "revisions":
            key = prefix + record["id"]
            try:
                repo.delete(owner, key, record)
            except Conflict:
                if repo.get(owner, key) is not None:
                    raise
            else:
                removed += 1
        else:
            removed += clean_file(owner, record, force=True)
    return {"removed": removed, "cursor": cursor}


ROUTES = {
    "GET /api/backup/manifest": (manifest, 200),
    "GET /api/backup/{collection}": (collection_page, 200),
    "POST /api/backup/stage": (stage_file, 200),
    "POST /api/backup/restore": (restore_backup, 200),
    "POST /api/maintenance/abandoned-uploads": (clean_pending, 200),
    "POST /api/maintenance/invoices/{invoice_id}": (clean_invoice, 200),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
