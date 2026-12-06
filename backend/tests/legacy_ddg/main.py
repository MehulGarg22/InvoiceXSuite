import os
import re
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from hmac import compare_digest
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from mangum import Mangum
from pydantic import BaseModel, Field

from .importer import MAX_IMPORT, MAX_TEXT, file_review, mapped
from .models import (
    Asset, Backup, Download, Draft, Export, ExportRequest, FileInfo, Id, Page, Pending, Preset, PresetRequest,
    Original, OriginalRequest, Resume, Revision, RevisionRequest, Settings, Short, Update, serialize,
)
from .storage import Conflict, Dynamo, Memory, MemoryFiles, MissingFile, S3Files, TooLarge, iterate, now

SCOPE = "ddg-api/resumes"
MAX_JSON = 2_000_000


class ResumeCreate(Draft):
    id: Id


class Label(BaseModel):
    label: Short


class Duplicate(BaseModel):
    id: Id
    name: Short
    variant: bool = False


class CopySections(BaseModel):
    version: int
    sourceId: Id
    sourceVersion: int
    sectionIds: list[Id]


class Paste(BaseModel):
    text: str = Field(max_length=MAX_TEXT)


class RestoreFile(FileInfo):
    resumeId: Id | None = None
    kind: Literal["original"] | None = None


class RestorePlan(BaseModel):
    mode: Literal["merge", "replace"]
    backup: Backup
    confirmed: bool


def file_record_key(record):
    if record.get("kind") == "original":
        return f"ORIGINAL#{record['resumeId']}#{record['id']}"
    if record.get("resumeId"):
        return f"EXPORT#{record['resumeId']}#{record['id']}"
    return f"ASSET#{record['id']}"


def relative_file_key(record):
    if record.get("kind") == "original":
        extension = "pdf" if record["mime"] == "application/pdf" else "docx"
        return f"originals/{record['resumeId']}/{record['id']}.{extension}"
    if record.get("resumeId"):
        return f"exports/{record['resumeId']}/{record['id']}.pdf"
    extension = "png" if record["mime"] == "image/png" else "jpg"
    return f"assets/{record['id']}.{extension}"


def file_key(owner, record):
    return f"users/{owner}/{relative_file_key(record)}"


def filename(value, extension=".pdf"):
    value = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]', "-", value).strip(" .")
    value = re.sub(re.escape(extension) + r"$", "", value, flags=re.IGNORECASE).strip(" .")[:120]
    if re.fullmatch(r"(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])", value):
        value = "_" + value
    return (value or "resume") + extension


def app_for(development=False, repo=None, files=None, origins=None, owner=None, auth_owner=None):
    repo = repo if repo is not None else (Memory() if development else Dynamo(os.environ["DDG_TABLE"]))
    files = files if files is not None else (MemoryFiles() if development else S3Files(os.environ["DDG_BUCKET"]))
    owner = ("ddg-development" if development else os.getenv("DDG_OWNER_SUB", "")) if owner is None else owner
    auth_owner = owner if auth_owner is None else auth_owner
    app = FastAPI(
        title="Dynamic Document Generation (DDG)", version="1",
        docs_url="/docs" if development else None, redoc_url=None,
        openapi_url="/openapi.json" if development else None,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins if origins is not None else (["http://localhost:3000", "http://127.0.0.1:5173"] if development else []),
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type", "If-None-Match"],
    )

    @app.middleware("http")
    async def protect_responses(request: Request, call_next):
        try:
            length = int(request.headers.get("content-length", "0"))
        except ValueError:
            return JSONResponse({"detail": "Invalid request length."}, 400)
        limit = 8 * 1024 * 1024 if development and request.url.path.startswith("/api/development/files/") else MAX_IMPORT + 65536
        if length > limit:
            return JSONResponse({"detail": "Request is too large."}, 413)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid_request(_request, error):
        return JSONResponse({"detail": "Invalid request.", "fields": [
            {"path": list(item["loc"]), "message": item["type"]} for item in error.errors()
        ]}, 422)

    @app.exception_handler(Conflict)
    async def conflict(_request, error):
        return JSONResponse({"detail": str(error)}, 409)

    @app.exception_handler(TooLarge)
    async def too_large(_request, error):
        return JSONResponse({"detail": str(error)}, 413)

    @app.exception_handler(MissingFile)
    async def missing_file(_request, error):
        return JSONResponse({"detail": str(error)}, 422)

    def require_owner(request: Request):
        if development:
            return owner
        event = request.scope.get("aws.event", {})
        claims = event.get("requestContext", {}).get("authorizer", {}).get("jwt", {}).get("claims", {})
        sub = claims.get("sub", "")
        try:
            valid_session = int(claims.get("exp", 0)) > int(datetime.now(timezone.utc).timestamp())
        except (ValueError, TypeError):
            valid_session = False
        if not valid_session or claims.get("token_use") != "access":
            raise HTTPException(401, "Sign in to open your resumes.")
        if (
            not owner or not auth_owner or not isinstance(sub, str) or not compare_digest(auth_owner, sub)
            or SCOPE not in claims.get("scope", "").split()
        ):
            raise HTTPException(403, "This application is private.")
        return owner

    User = Annotated[str, Depends(require_owner)]

    def get(user, key):
        record = repo.get(user, key)
        if record is None:
            raise HTTPException(404, "Record not found.")
        return record

    def listing(user, prefix, cursor):
        if cursor and (not cursor.startswith(prefix) or len(cursor) > 260):
            raise HTTPException(422, "Invalid pagination cursor.")
        items, next_cursor = repo.page(user, prefix, cursor)
        return {"items": [item for item in items if not item.get("_deleting")], "cursor": next_cursor}

    def validate_photo(user, snapshot):
        if snapshot.content.photoId:
            asset = get(user, f"ASSET#{snapshot.content.photoId}")
            if asset["status"] != "complete":
                raise Conflict("Complete the photo upload before saving it.")

    def add_resume(user, resume_id, draft):
        validate_photo(user, draft.snapshot)
        if draft.masterId:
            get(user, f"RESUME#{draft.masterId}")
        data = serialize(draft)
        stamp = now()
        return repo.put(user, f"RESUME#{resume_id}", {
            **data, "id": resume_id, "createdAt": stamp, "updatedAt": stamp, "version": 1,
        }, create=True)

    @app.get("/api/session")
    def session(user: User):
        return {"owner": user}

    @app.get("/api/resumes", response_model=Page[Resume])
    def resumes(user: User, cursor: str | None = None):
        return listing(user, "RESUME#", cursor)

    @app.post("/api/resumes", status_code=201, response_model=Resume)
    def create_resume(body: ResumeCreate, user: User):
        existing = repo.get(user, f"RESUME#{body.id}")
        draft = Draft.model_validate(body.model_dump(exclude={"id"}))
        if existing is not None:
            if all(existing[key] == value for key, value in serialize(draft).items()):
                return existing
            raise Conflict("Resume ID is already in use.")
        return add_resume(user, body.id, draft)

    @app.get("/api/resumes/{resume_id}", response_model=Resume)
    def resume(resume_id: Id, user: User):
        return get(user, f"RESUME#{resume_id}")

    @app.put("/api/resumes/{resume_id}", response_model=Resume)
    def update_resume(resume_id: Id, body: Update, user: User):
        key = f"RESUME#{resume_id}"
        current = get(user, key)
        validate_photo(user, body.draft.snapshot)
        if current["masterId"] != body.draft.masterId:
            raise Conflict("A resume's master association is immutable.")
        return repo.put(user, key, {**current, **serialize(body.draft), "updatedAt": now(), "version": body.version + 1}, version=body.version)

    @app.post("/api/resumes/{resume_id}/duplicate", status_code=201, response_model=Resume)
    def duplicate(resume_id: Id, body: Duplicate, user: User):
        source = get(user, f"RESUME#{resume_id}")
        source.update(name=body.name or source["name"] + " copy", archived=False,
                      masterId=(source["masterId"] or resume_id) if body.variant else None)
        return add_resume(user, body.id, Draft.model_validate({key: source[key] for key in Draft.model_fields}))

    @app.post("/api/resumes/{resume_id}/copy-sections", response_model=Resume)
    def copy_sections(resume_id: Id, body: CopySections, user: User):
        key = f"RESUME#{resume_id}"
        target = get(user, key)
        source = get(user, f"RESUME#{body.sourceId}")
        if target["version"] != body.version or source["version"] != body.sourceVersion:
            raise Conflict("A resume changed. Review the current sections before copying.")
        selected = [section for section in source["snapshot"]["content"]["sections"] if section["id"] in body.sectionIds]
        sections = target["snapshot"]["content"]["sections"]
        by_id = {section["id"]: section for section in selected}
        previous = {section["id"] for section in sections}
        target["snapshot"]["content"]["sections"] = [by_id.get(section["id"], section) for section in sections] + [
            section for section in selected if section["id"] not in previous
        ]
        data = Resume.model_validate({**target, "version": body.version + 1, "updatedAt": now()})
        return repo.put(user, key, serialize(data), version=body.version)

    @app.delete("/api/resumes/{resume_id}", status_code=204)
    def delete_resume(resume_id: Id, user: User, cascade: bool = False):
        key = f"RESUME#{resume_id}"
        record = repo.get(user, key)
        if record is None:
            return Response(status_code=204)
        if any(item["masterId"] == resume_id for item in iterate(repo, user, "RESUME#")):
            raise Conflict("Delete associated variants before deleting their master resume.")
        exports = list(iterate(repo, user, f"EXPORT#{resume_id}#"))
        originals = list(iterate(repo, user, f"ORIGINAL#{resume_id}#"))
        revisions = list(iterate(repo, user, f"REVISION#{resume_id}#"))
        if (exports or revisions or originals) and not cascade:
            raise Conflict("Confirm deletion of this resume's saved revisions, PDFs, and original files.")
        for item in [*exports, *originals]:
            remove_file(user, file_record_key(item), item)
        for item in revisions:
            repo.delete(user, f"REVISION#{resume_id}#{item['id']}", item)
        repo.delete(user, key, record)
        return Response(status_code=204)

    @app.get("/api/resumes/{resume_id}/revisions", response_model=Page[Revision])
    def revisions(resume_id: Id, user: User, cursor: str | None = None):
        get(user, f"RESUME#{resume_id}")
        return listing(user, f"REVISION#{resume_id}#", cursor)

    @app.post("/api/resumes/{resume_id}/revisions", status_code=201, response_model=Revision)
    def create_revision(resume_id: Id, body: RevisionRequest, user: User):
        get(user, f"RESUME#{resume_id}")
        validate_photo(user, body.snapshot)
        key = f"REVISION#{resume_id}#{body.id}"
        data = serialize(body)
        previous = repo.get(user, key)
        if previous:
            if all(previous[field] == value for field, value in data.items()):
                return previous
            raise Conflict("Revision ID is already in use.")
        return repo.put(user, key, {**data, "resumeId": resume_id, "createdAt": now()}, create=True)

    @app.get("/api/resumes/{resume_id}/revisions/{revision_id}", response_model=Revision)
    def revision(resume_id: Id, revision_id: Id, user: User):
        return get(user, f"REVISION#{resume_id}#{revision_id}")

    @app.post("/api/resumes/{resume_id}/revisions/{revision_id}/restore", response_model=Resume)
    def restore_revision(resume_id: Id, revision_id: Id, user: User, version: Annotated[int, Query(ge=1)]):
        key = f"RESUME#{resume_id}"
        current = get(user, key)
        saved = get(user, f"REVISION#{resume_id}#{revision_id}")
        return repo.put(user, key, {**current, "snapshot": saved["snapshot"], "updatedAt": now(), "version": version + 1}, version=version)

    def pending(user, key, data):
        current = repo.get(user, key)
        if current is None:
            try:
                current = repo.put(user, key, {
                    **data, "storageKey": relative_file_key(data), "status": "pending", "createdAt": now(),
                }, create=True)
            except Conflict:
                current = get(user, key)
        if current.get("_deleting"):
            raise Conflict("The saved file is being deleted.")
        if any(current[field] != val for field, val in data.items()):
            raise Conflict("An upload with different metadata already uses this ID.")
        upload = files.upload(file_key(user, current), current) if current["status"] == "pending" else None
        return {"record": current, "upload": upload}

    def complete(user, key):
        current = get(user, key)
        if current.get("_deleting"):
            raise Conflict("The saved file is being deleted.")
        if current["status"] == "complete":
            return current
        files.verify(file_key(user, current), current)
        try:
            return repo.put(user, key, {**current, "status": "complete"}, prior=current)
        except Conflict:
            updated = get(user, key)
            if updated["status"] == "complete" and not updated.get("_deleting"):
                return updated
            raise

    def download(user, key, name=None):
        current = get(user, key)
        if current["status"] != "complete" or current.get("_deleting"):
            raise Conflict("Complete the upload before downloading it.")
        return {"url": files.download(file_key(user, current), current, name)}

    @app.get("/api/resumes/{resume_id}/exports", response_model=Page[Export])
    def exports(resume_id: Id, user: User, cursor: str | None = None):
        return listing(user, f"EXPORT#{resume_id}#", cursor)

    @app.post("/api/resumes/{resume_id}/exports", response_model=Pending[Export])
    def create_export(resume_id: Id, body: ExportRequest, user: User):
        get(user, f"REVISION#{resume_id}#{body.revisionId}")
        if body.mime != "application/pdf":
            raise HTTPException(422, "Only PDF exports are supported.")
        return pending(user, f"EXPORT#{resume_id}#{body.id}", {**serialize(body), "filename": filename(body.filename), "resumeId": resume_id})

    @app.post("/api/resumes/{resume_id}/exports/{export_id}/complete", response_model=Export)
    def complete_export(resume_id: Id, export_id: Id, user: User):
        return complete(user, f"EXPORT#{resume_id}#{export_id}")

    @app.get("/api/resumes/{resume_id}/exports/{export_id}/download", response_model=Download)
    def export_download(resume_id: Id, export_id: Id, user: User):
        key = f"EXPORT#{resume_id}#{export_id}"
        return download(user, key, get(user, key)["filename"])

    @app.patch("/api/resumes/{resume_id}/exports/{export_id}", response_model=Export)
    def rename_export(resume_id: Id, export_id: Id, body: Label, user: User):
        key = f"EXPORT#{resume_id}#{export_id}"
        existing = get(user, key)
        if existing.get("_deleting"):
            raise Conflict("The saved file is being deleted.")
        return repo.put(user, key, {**existing, "label": body.label}, prior=existing)

    def remove_file(user, key, existing):
        if not existing.get("_deleting"):
            existing = repo.put(user, key, {**existing, "_deleting": True}, prior=existing)
        files.delete(file_key(user, existing))
        try:
            repo.delete(user, key, existing)
        except Conflict:
            if repo.get(user, key) is not None:
                raise

    @app.delete("/api/resumes/{resume_id}/exports/{export_id}", status_code=204)
    def delete_export(resume_id: Id, export_id: Id, user: User):
        key = f"EXPORT#{resume_id}#{export_id}"
        existing = repo.get(user, key)
        if existing:
            remove_file(user, key, existing)
        return Response(status_code=204)

    @app.get("/api/resumes/{resume_id}/originals", response_model=Page[Original])
    def originals(resume_id: Id, user: User, cursor: str | None = None):
        get(user, f"RESUME#{resume_id}")
        return listing(user, f"ORIGINAL#{resume_id}#", cursor)

    @app.post("/api/resumes/{resume_id}/originals", response_model=Pending[Original])
    def create_original(resume_id: Id, body: OriginalRequest, user: User):
        get(user, f"RESUME#{resume_id}")
        extension = ".pdf" if body.mime == "application/pdf" else ".docx"
        return pending(user, f"ORIGINAL#{resume_id}#{body.id}", {
            **serialize(body), "kind": "original", "resumeId": resume_id,
            "filename": filename(body.filename, extension),
        })

    @app.post("/api/resumes/{resume_id}/originals/{original_id}/complete", response_model=Original)
    def complete_original(resume_id: Id, original_id: Id, user: User):
        get(user, f"RESUME#{resume_id}")
        return complete(user, f"ORIGINAL#{resume_id}#{original_id}")

    @app.get("/api/resumes/{resume_id}/originals/{original_id}/download", response_model=Download)
    def original_download(resume_id: Id, original_id: Id, user: User):
        get(user, f"RESUME#{resume_id}")
        key = f"ORIGINAL#{resume_id}#{original_id}"
        return download(user, key, get(user, key)["filename"])

    @app.delete("/api/resumes/{resume_id}/originals/{original_id}", status_code=204)
    def delete_original(resume_id: Id, original_id: Id, user: User):
        key = f"ORIGINAL#{resume_id}#{original_id}"
        existing = repo.get(user, key)
        if existing:
            if existing["status"] != "complete":
                raise Conflict("Finish uploading the original before deleting it.")
            remove_file(user, key, existing)
        return Response(status_code=204)

    @app.get("/api/assets", response_model=Page[Asset])
    def assets(user: User, cursor: str | None = None):
        return listing(user, "ASSET#", cursor)

    @app.post("/api/assets", response_model=Pending[Asset])
    def create_asset(body: FileInfo, user: User):
        if body.mime not in {"image/jpeg", "image/png"} or body.size > MAX_IMPORT:
            raise HTTPException(422, "Photos must be PNG or JPEG up to 2 MiB.")
        return pending(user, f"ASSET#{body.id}", serialize(body))

    @app.post("/api/assets/{asset_id}/complete", response_model=Asset)
    def complete_asset(asset_id: Id, user: User):
        return complete(user, f"ASSET#{asset_id}")

    @app.get("/api/assets/{asset_id}/download", response_model=Download)
    def asset_download(asset_id: Id, user: User):
        return download(user, f"ASSET#{asset_id}")

    @app.delete("/api/assets/{asset_id}", status_code=204)
    def delete_pending_asset(asset_id: Id, user: User):
        key = f"ASSET#{asset_id}"
        record = get(user, key)
        if record["status"] != "pending":
            raise Conflict("Completed photos are retained with their drafts and revisions.")
        files.delete(file_key(user, record))
        repo.delete(user, key, record)
        return Response(status_code=204)

    @app.get("/api/presets", response_model=Page[Preset])
    def presets(user: User, cursor: str | None = None):
        return listing(user, "PRESET#", cursor)

    @app.post("/api/presets", status_code=201, response_model=Preset)
    def create_preset(body: PresetRequest, user: User):
        preset = Preset(**body.model_dump(), id=str(uuid4()), createdAt=now())
        return repo.put(user, f"PRESET#{preset.id}", serialize(preset), create=True)

    @app.delete("/api/presets/{preset_id}", status_code=204)
    def delete_preset(preset_id: Id, user: User):
        key = f"PRESET#{preset_id}"
        repo.delete(user, key, get(user, key))
        return Response(status_code=204)

    @app.get("/api/settings", response_model=Settings)
    def settings(user: User):
        return repo.get(user, "SETTINGS") or serialize(Settings())

    @app.put("/api/settings", response_model=Settings)
    def update_settings(body: Settings, user: User):
        return repo.put(user, "SETTINGS", serialize(body))

    @app.post("/api/import/text")
    def import_text(body: Paste, user: User):
        try:
            return mapped(body.text)
        except ValueError as error:
            raise HTTPException(422, str(error)) from error

    @app.post("/api/import/file")
    def import_file(user: User, document: Annotated[UploadFile, File()]):
        try:
            return file_review(document.file.read(MAX_IMPORT + 1))
        except ValueError as error:
            raise HTTPException(422, str(error)) from error

    @app.get("/api/backup/manifest")
    def manifest(user: User):
        return {"version": 1, "createdAt": now(), "settings": settings(user)}

    @app.get("/api/backup/{collection}")
    def backup_page(collection: Literal["resumes", "revisions", "exports", "originals", "assets", "presets"], user: User, cursor: str | None = None):
        prefix = {"resumes": "RESUME#", "revisions": "REVISION#", "exports": "EXPORT#", "originals": "ORIGINAL#",
                  "assets": "ASSET#", "presets": "PRESET#"}[collection]
        return listing(user, prefix, cursor)

    @app.post("/api/backup/stage")
    def stage_file(body: RestoreFile, user: User):
        data = body.model_dump(exclude_none=True)
        if body.kind == "original":
            valid = body.resumeId and body.mime not in {"image/png", "image/jpeg"} and body.size <= MAX_IMPORT
        elif body.resumeId:
            valid = body.mime == "application/pdf"
        else:
            valid = body.mime in {"image/png", "image/jpeg"} and body.size <= MAX_IMPORT
        if not valid:
            raise HTTPException(422, "Invalid backup file metadata.")
        key = file_record_key(data)
        existing = repo.get(user, key)
        if existing and (existing["checksum"], existing["size"], existing["mime"]) != (body.checksum, body.size, body.mime):
            raise Conflict("Backup file ID collides with a different stored file.")
        if existing and existing["status"] == "complete":
            if existing.get("_deleting"):
                raise Conflict("A matching file is being deleted. Finish deleting it before restoring.")
            return {"upload": None}
        stage_key = "RESTORE#" + key
        existing_stage = repo.get(user, stage_key)
        if existing_stage and any(existing_stage[name] != value for name, value in data.items()):
            raise Conflict("This restore file has already been staged with different metadata.")
        if not existing_stage:
            repo.put(user, stage_key, {**data, "createdAt": now()}, create=True)
        return {"upload": files.upload(file_key(user, data), data)}

    @app.post("/api/backup/restore")
    def restore_backup(body: RestorePlan, user: User):
        if not body.confirmed:
            raise HTTPException(422, "Review and confirm the restore first.")
        backup = body.backup
        lists = [
            ("RESUME#", backup.resumes), ("REVISION#", backup.revisions), ("EXPORT#", backup.exports),
            ("ORIGINAL#", backup.originals), ("ASSET#", backup.assets), ("PRESET#", backup.presets),
        ]
        if sum(len(rows) for _, rows in lists) > 85:
            raise HTTPException(413, "Restore supports up to 85 records per archive.")
        resume_ids = {record.id for record in backup.resumes}
        revision_ids = {(record.resumeId, record.id) for record in backup.revisions}
        asset_ids = {record.id for record in backup.assets}
        for record in [*backup.resumes, *backup.revisions]:
            if record.snapshot.content.photoId and record.snapshot.content.photoId not in asset_ids:
                raise HTTPException(422, "Archive contains a missing photo reference.")
        for record in backup.resumes:
            if record.masterId and (record.masterId == record.id or record.masterId not in resume_ids):
                raise HTTPException(422, "Archive contains a missing master resume reference.")
        if any(record.resumeId not in resume_ids for record in backup.revisions) or any(
            (record.resumeId, record.revisionId) not in revision_ids for record in backup.exports
        ):
            raise HTTPException(422, "Archive contains a missing resume or revision reference.")
        if any(record.resumeId not in resume_ids for record in backup.originals):
            raise HTTPException(422, "Archive contains an original without its resume.")
        seen = set()
        writes = []
        stages = []
        for prefix, rows in lists:
            for row in rows:
                data = serialize(row)
                is_file = prefix in {"EXPORT#", "ORIGINAL#", "ASSET#"}
                key = file_record_key(data) if is_file else prefix + (data["resumeId"] + "#" if prefix == "REVISION#" else "") + row.id
                if key in seen:
                    raise HTTPException(422, "Archive contains duplicate identifiers.")
                seen.add(key)
                current = repo.get(user, key)
                if is_file:
                    data["storageKey"] = relative_file_key(data)
                    if current and current.get("_deleting"):
                        raise Conflict("A matching file is being deleted. Finish deleting it before restoring.")
                    if data["status"] != "complete":
                        raise HTTPException(422, "Archive contains an incomplete file.")
                    if current and any(current[field] != data[field] for field in ("size", "checksum", "mime")):
                        raise Conflict("A backup file ID collides with a different stored file.")
                    files.verify(file_key(user, data), data)
                    stage_key = "RESTORE#" + key
                    stage = repo.get(user, stage_key)
                    if stage:
                        stages.append((stage_key, stage))
                if current and current != data and prefix == "REVISION#":
                    raise Conflict("A revision ID already exists with a different immutable snapshot.")
                if current and (current == data or body.mode == "merge"):
                    continue
                if current and prefix == "RESUME#":
                    data = {**data, "updatedAt": now(), "version": current["version"] + 1}
                writes.append((key, data, current))
        current_settings = repo.get(user, "SETTINGS")
        if body.mode == "replace" or current_settings is None:
            writes.append(("SETTINGS", serialize(backup.settings), current_settings))
        repo.restore(user, writes)
        for key, record in stages:
            try:
                repo.delete(user, key, record)
            except Conflict:
                pass
        return {"restored": len(writes)}

    @app.post("/api/maintenance/abandoned-uploads")
    def clean_pending(user: User):
        cutoff = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        removed = 0
        for prefix in ("ASSET#", "EXPORT#", "ORIGINAL#", "RESTORE#"):
            for record in iterate(repo, user, prefix):
                if record.get("_deleting") and prefix in {"EXPORT#", "ORIGINAL#"}:
                    remove_file(user, file_record_key(record), record)
                    removed += 1
                    continue
                if record.get("status") == "complete" or record["createdAt"] >= cutoff:
                    continue
                base = file_record_key(record)
                key = f"RESTORE#{base}" if prefix == "RESTORE#" else base
                try:
                    repo.delete(user, key, record)
                except Conflict:
                    continue
                if prefix != "RESTORE#" or not repo.get(user, base):
                    files.delete(file_key(user, record))
                removed += 1
        return {"removed": removed}

    if development:
        def development_record(path, user):
            if not path.startswith(f"users/{user}/"):
                raise HTTPException(404, "File not found.")
            parts = path.split("/")
            if len(parts) == 5 and parts[2] == "exports":
                key = f"EXPORT#{parts[3]}#{parts[4].removesuffix('.pdf')}"
            elif len(parts) == 5 and parts[2] == "originals":
                key = f"ORIGINAL#{parts[3]}#{parts[4].rsplit('.', 1)[0]}"
            elif len(parts) == 4 and parts[2] == "assets":
                key = "ASSET#" + parts[3].rsplit(".", 1)[0]
            else:
                raise HTTPException(404, "File not found.")
            record = repo.get(user, key) or get(user, "RESTORE#" + key)
            if path != file_key(user, record):
                raise HTTPException(404, "File not found.")
            return record

        @app.put("/api/development/files/{path:path}", status_code=204)
        async def local_upload(path: str, request: Request, user: User):
            record = development_record(path, user)
            if record.get("status", "pending") != "pending":
                raise Conflict("Completed files are immutable.")
            data = bytearray()
            async for chunk in request.stream():
                data.extend(chunk)
                if len(data) > record["size"]:
                    raise HTTPException(413, "Upload exceeds the expected size.")
            files.write(path, bytes(data), record)
            return Response(status_code=204)

        @app.get("/api/development/files/{path:path}")
        def local_download(path: str, user: User):
            record = development_record(path, user)
            if record.get("status") != "complete" or record.get("_deleting"):
                raise Conflict("Complete the upload before downloading it.")
            return Response(files.objects[path], media_type=record["mime"])

    return app


def development_app():
    return app_for(development=True)


def handler(event, context):
    return production_handler()(event, context)


@lru_cache(maxsize=1)
def production_handler():
    origins = [origin for origin in os.getenv("DDG_ORIGIN", "").split(",") if origin]
    return Mangum(app_for(origins=origins, auth_owner=os.getenv("DDG_AUTH_OWNER_SUB")), lifespan="off")
