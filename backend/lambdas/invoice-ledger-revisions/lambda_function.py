from invoice_ledger_common import http_utils as http
from invoice_ledger_common.models import Invoice, Model, Revision, RevisionRequest, Version, serialize
from invoice_ledger_common.operations import validate_assets
from invoice_ledger_common.storage import Conflict, now

RESOURCE = "/api/invoices/{invoice_id}/revisions"
DETAIL = RESOURCE + "/{revision_id}"


class Restore(Model):
    version: Version


def invoice_key(request):
    return "INVOICE#" + request.path["invoice_id"]


def revision_prefix(request):
    return f"REVISION#{request.path['invoice_id']}#"


def list_revisions(request):
    repo, owner = http.repository(), request.owner
    http.get_record(repo, owner, invoice_key(request))
    return http.listing(repo, owner, revision_prefix(request), request.query.get("cursor"))


def create_revision(request):
    body = request.body(RevisionRequest)
    repo, owner = http.repository(), request.owner
    parent_key = invoice_key(request)
    parent = http.get_record(repo, owner, parent_key)
    key = revision_prefix(request) + body.id
    data = serialize(body)
    previous = repo.get(owner, key)
    if previous is not None:
        if all(serialize(Revision.model_validate(previous)).get(field) == value for field, value in data.items()):
            return previous
        raise Conflict("Revision ID is already in use.")
    validate_assets(owner, body.snapshot)
    record = serialize(Revision(**body.model_dump(), invoiceId=request.path["invoice_id"], createdAt=now()))
    repo.restore(owner, [(key, record, None)], checks=[(parent_key, parent)])
    return record


def get_revision(request):
    repo, owner = http.repository(), request.owner
    http.get_record(repo, owner, invoice_key(request))
    return http.get_record(repo, owner, revision_prefix(request) + request.path["revision_id"])


def restore_revision(request):
    repo, owner = http.repository(), request.owner
    body = request.body(Restore)
    key = invoice_key(request)
    current = http.get_record(repo, owner, key)
    saved = get_revision(request)
    if current["version"] != body.version:
        raise Conflict("The invoice changed. Reload before restoring the revision.")
    updated = Invoice.model_validate({
        **current, "snapshot": saved["snapshot"], "updatedAt": now(), "version": body.version + 1,
    })
    validate_assets(owner, updated.snapshot)
    return repo.put(owner, key, serialize(updated), version=body.version)


ROUTES = {
    f"GET {RESOURCE}": (list_revisions, 200),
    f"POST {RESOURCE}": (create_revision, 201),
    f"GET {DETAIL}": (get_revision, 200),
    f"POST {DETAIL}/restore": (restore_revision, 200),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
