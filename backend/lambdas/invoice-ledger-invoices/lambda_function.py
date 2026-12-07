from pydantic import Field

from invoice_ledger_common import http_utils as http
from invoice_ledger_common.models import CopySection, Draft, Id, Invoice, Model, Name, Update, Version, serialize
from invoice_ledger_common.operations import validate_assets
from invoice_ledger_common.storage import Conflict, now

PREFIX = "INVOICE#"
RESOURCE = "/api/invoices/{invoice_id}"
SECTION_FIELDS = {
    "issuer": ("issuer",),
    "recipient": ("recipient",),
    "lineItems": ("lineItems", "total", "amountInWords", "customColumns"),
    "branding": ("logoAssetId", "signatureAssetId", "stampAssetId", "logoSize", "signatureSize", "stampSize"),
    "visibility": ("columns", "fields"),
    "notes": ("notes",),
    "terms": ("terms",),
}


class Create(Draft):
    id: Id


class Duplicate(Model):
    id: Id
    name: Name | None = None


class CopySections(Model):
    version: Version
    sourceId: Id
    sourceVersion: Version
    sections: set[CopySection] = Field(min_length=1, max_length=len(SECTION_FIELDS))


def add(owner, invoice_id, draft):
    repo, key = http.repository(), PREFIX + invoice_id
    data = serialize(draft)
    existing = repo.get(owner, key)
    if existing is not None:
        if not existing.get("_deleted") and serialize(Draft.model_validate({field: existing[field] for field in data if field in existing})) == data:
            return existing
        raise Conflict("Invoice ID is already in use.")
    validate_assets(owner, draft.snapshot)
    stamp = now()
    record = Invoice(**draft.model_dump(), id=invoice_id, createdAt=stamp, updatedAt=stamp, version=1)
    return repo.put(owner, key, serialize(record), create=True)


def list_invoices(request):
    return http.listing(http.repository(), request.owner, PREFIX, request.query.get("cursor"))


def create_invoice(request):
    body = request.body(Create)
    return add(request.owner, body.id, Draft.model_validate(body.model_dump(exclude={"id"})))


def get_invoice(request):
    return http.get_record(http.repository(), request.owner, PREFIX + request.path["invoice_id"])


def update_invoice(request):
    repo, owner = http.repository(), request.owner
    key = PREFIX + request.path["invoice_id"]
    body = request.body(Update)
    current = http.get_record(repo, owner, key)
    if current["version"] != body.version:
        raise Conflict("The invoice changed. Reload before saving.")
    validate_assets(owner, body.draft.snapshot)
    updated = Invoice.model_validate({
        **current, **serialize(body.draft), "updatedAt": now(), "version": body.version + 1,
    })
    return repo.put(owner, key, serialize(updated), version=body.version)


def delete_invoice(request):
    repo, owner = http.repository(), request.owner
    key = PREFIX + request.path["invoice_id"]
    current = repo.get(owner, key)
    if current is not None and not current.get("_deleted"):
        repo.put(owner, key, {"_deleted": True, "deletedAt": now()}, prior=current)


def duplicate(request):
    body = request.body(Duplicate)
    source = get_invoice(request)
    snapshot = source["snapshot"]
    snapshot["metadata"].update(number="", invoiceNumber="", status="draft")
    name = body.name or (source["name"][:145] + " copy")
    return add(request.owner, body.id, Draft(name=name, archived=False, snapshot=snapshot))


def copy_sections(request):
    body = request.body(CopySections)
    repo, owner = http.repository(), request.owner
    key = PREFIX + request.path["invoice_id"]
    source_key = PREFIX + body.sourceId
    target = http.get_record(repo, owner, key)
    source = http.get_record(repo, owner, source_key)
    if key == source_key:
        raise Conflict("Select a different invoice to copy sections from.")
    if target["version"] != body.version or source["version"] != body.sourceVersion:
        raise Conflict("An invoice changed. Reload before copying sections.")
    destination, origin = target["snapshot"], source["snapshot"]
    if "lineItems" in body.sections and destination["metadata"]["currency"] != origin["metadata"]["currency"]:
        raise Conflict("Both invoices must use the same currency to copy line items.")
    content = {field: (origin.get(field, []) if field == "customColumns" else origin[field]) for section in body.sections for field in SECTION_FIELDS[section]}
    combined = {**destination, **content}
    combined["metadata"] = dict(destination["metadata"])
    source_metadata = origin["metadata"]
    for section, field in (("notes", "notes"), ("terms", "terms"), ("lineItems", "amountInWords")):
        if section in body.sections:
            combined["metadata"][field] = source_metadata.get(field) or origin.get(field, "")
    combined["issuer"] = {
        **combined["issuer"],
        **{field: combined.get(field) for field in ("logoAssetId", "signatureAssetId", "stampAssetId")},
    }
    updated = Invoice.model_validate({
        **target, "snapshot": combined, "version": body.version + 1, "updatedAt": now(),
    })
    validate_assets(owner, updated.snapshot)
    result = serialize(updated)
    repo.restore(owner, [(key, result, target)], checks=[(source_key, source)])
    return result


ROUTES = {
    "GET /api/invoices": (list_invoices, 200),
    "POST /api/invoices": (create_invoice, 201),
    f"GET {RESOURCE}": (get_invoice, 200),
    f"PUT {RESOURCE}": (update_invoice, 200),
    f"DELETE {RESOURCE}": (delete_invoice, 204),
    f"POST {RESOURCE}/duplicate": (duplicate, 201),
    f"POST {RESOURCE}/copy-sections": (copy_sections, 200),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
