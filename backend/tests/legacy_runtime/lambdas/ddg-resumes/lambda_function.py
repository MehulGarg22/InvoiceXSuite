from pydantic import BaseModel

from ddg_common import http_utils as http
from ddg_common.models import Draft, Id, Resume, Short, Update, serialize
from ddg_common.storage import Conflict, iterate, now


class ResumeCreate(Draft):
    id: Id


class Duplicate(BaseModel):
    id: Id
    name: Short
    variant: bool = False


class CopySections(BaseModel):
    version: int
    sourceId: Id
    sourceVersion: int
    sectionIds: list[Id]


def validate_photo(repo, owner, snapshot):
    if snapshot.content.photoId:
        asset = http.get_record(repo, owner, f"ASSET#{snapshot.content.photoId}")
        if asset["status"] != "complete":
            raise Conflict("Complete the photo upload before saving it.")


def add_resume(repo, owner, resume_id, draft):
    validate_photo(repo, owner, draft.snapshot)
    if draft.masterId:
        http.get_record(repo, owner, f"RESUME#{draft.masterId}")
    stamp = now()
    return repo.put(owner, f"RESUME#{resume_id}", {
        **serialize(draft), "id": resume_id, "createdAt": stamp, "updatedAt": stamp, "version": 1,
    }, create=True)


def list_resumes(request):
    return http.listing(http.repository(), request.owner, "RESUME#", request.query.get("cursor"))


def create_resume(request):
    body = request.body(ResumeCreate)
    repo = http.repository()
    existing = repo.get(request.owner, f"RESUME#{body.id}")
    draft = Draft.model_validate(body.model_dump(exclude={"id"}))
    if existing is not None:
        if all(existing[key] == value for key, value in serialize(draft).items()):
            return existing
        raise Conflict("Resume ID is already in use.")
    return add_resume(repo, request.owner, body.id, draft)


def get_resume(request):
    return http.get_record(http.repository(), request.owner, "RESUME#" + request.path["resume_id"])


def update_resume(request):
    body = request.body(Update)
    repo = http.repository()
    key = "RESUME#" + request.path["resume_id"]
    current = http.get_record(repo, request.owner, key)
    validate_photo(repo, request.owner, body.draft.snapshot)
    if current["masterId"] != body.draft.masterId:
        raise Conflict("A resume's master association is immutable.")
    return repo.put(request.owner, key, {
        **current, **serialize(body.draft), "updatedAt": now(), "version": body.version + 1,
    }, version=body.version)


def duplicate(request):
    body = request.body(Duplicate)
    repo = http.repository()
    resume_id = request.path["resume_id"]
    source = http.get_record(repo, request.owner, f"RESUME#{resume_id}")
    draft = {key: source[key] for key in Draft.model_fields}
    draft.update(name=body.name or source["name"] + " copy", archived=False,
                 masterId=(source["masterId"] or resume_id) if body.variant else None)
    return add_resume(repo, request.owner, body.id, Draft.model_validate(draft))


def copy_sections(request):
    body = request.body(CopySections)
    repo = http.repository()
    key = "RESUME#" + request.path["resume_id"]
    target = http.get_record(repo, request.owner, key)
    source = http.get_record(repo, request.owner, f"RESUME#{body.sourceId}")
    if target["version"] != body.version or source["version"] != body.sourceVersion:
        raise Conflict("A resume changed. Review the current sections before copying.")
    sections = target["snapshot"]["content"]["sections"]
    selected = [s for s in source["snapshot"]["content"]["sections"] if s["id"] in body.sectionIds]
    by_id = {s["id"]: s for s in selected}
    previous = {s["id"] for s in sections}
    target["snapshot"]["content"]["sections"] = (
        [by_id.get(s["id"], s) for s in sections] + [s for s in selected if s["id"] not in previous]
    )
    updated = Resume.model_validate({**target, "version": body.version + 1, "updatedAt": now()})
    return repo.put(request.owner, key, serialize(updated), version=body.version)


def remove_attachment(repo, owner, resume_id, record, original):
    file_id = record["id"]
    if original:
        key = f"ORIGINAL#{resume_id}#{file_id}"
        ext = "pdf" if record["mime"] == "application/pdf" else "docx"
        relative = f"originals/{resume_id}/{file_id}.{ext}"
    else:
        key = f"EXPORT#{resume_id}#{file_id}"
        relative = f"exports/{resume_id}/{file_id}.pdf"
    if not record.get("_deleting"):
        record = repo.put(owner, key, {**record, "_deleting": True}, prior=record)
    http.file_store().delete(f"users/{owner}/{relative}")
    try:
        repo.delete(owner, key, record)
    except Conflict:
        if repo.get(owner, key) is not None:
            raise


def delete_resume(request):
    cascade = request.flag("cascade")
    repo, owner = http.repository(), request.owner
    resume_id = request.path["resume_id"]
    key = f"RESUME#{resume_id}"
    record = repo.get(owner, key)
    if record is None:
        return
    if any(item["masterId"] == resume_id for item in iterate(repo, owner, "RESUME#")):
        raise Conflict("Delete associated variants before deleting their master resume.")
    exports = list(iterate(repo, owner, f"EXPORT#{resume_id}#"))
    originals = list(iterate(repo, owner, f"ORIGINAL#{resume_id}#"))
    revisions = list(iterate(repo, owner, f"REVISION#{resume_id}#"))
    if (exports or originals or revisions) and not cascade:
        raise Conflict("Confirm deletion of this resume's saved revisions, PDFs, and original files.")
    for item in exports:
        remove_attachment(repo, owner, resume_id, item, original=False)
    for item in originals:
        remove_attachment(repo, owner, resume_id, item, original=True)
    for item in revisions:
        repo.delete(owner, f"REVISION#{resume_id}#{item['id']}", item)
    repo.delete(owner, key, record)


ROUTES = {
    "GET /api/resumes": (list_resumes, 200),
    "POST /api/resumes": (create_resume, 201),
    "GET /api/resumes/{resume_id}": (get_resume, 200),
    "PUT /api/resumes/{resume_id}": (update_resume, 200),
    "DELETE /api/resumes/{resume_id}": (delete_resume, 204),
    "POST /api/resumes/{resume_id}/duplicate": (duplicate, 201),
    "POST /api/resumes/{resume_id}/copy-sections": (copy_sections, 200),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
