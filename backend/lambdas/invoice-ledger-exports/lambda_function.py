from invoice_ledger_common import http_utils as http
from invoice_ledger_common.attachments import ExportRequest, download_attachment, invoice, remove_attachment
from invoice_ledger_common.models import Model, Short, serialize
from invoice_ledger_common.operations import complete, filename, pending, public_file, validate_assets
from invoice_ledger_common.models import InvoiceSnapshot
from invoice_ledger_common.storage import Conflict

RESOURCE = "/api/invoices/{invoice_id}/exports"
DETAIL = RESOURCE + "/{export_id}"


class Label(Model):
    label: Short


def prefix(request):
    return f"EXPORT#{request.path['invoice_id']}#"


def key(request):
    return prefix(request) + request.path["export_id"]


def list_exports(request):
    invoice(request)
    page = http.listing(http.repository(), request.owner, prefix(request), request.query.get("cursor"))
    return {**page, "items": [public_file(item) for item in page["items"]]}


def create_export(request):
    invoice(request)
    body = request.body(ExportRequest)
    invoice_id = request.path["invoice_id"]
    saved = http.get_record(http.repository(), request.owner, f"REVISION#{invoice_id}#{body.revisionId}")
    snapshot = InvoiceSnapshot.model_validate(saved["snapshot"])
    if (body.templateVersion, body.rendererVersion) != (snapshot.templateVersion, snapshot.rendererVersion):
        raise Conflict("Export versions must match the selected revision.")
    validate_assets(request.owner, snapshot)
    return pending(request.owner, {**serialize(body), "filename": filename(body.filename), "invoiceId": invoice_id})


def complete_export(request):
    invoice(request)
    return complete(request.owner, key(request))


def get_download(request):
    invoice(request)
    return download_attachment(request, key(request))


def label_export(request):
    invoice(request)
    body = request.body(Label)
    repo = http.repository()
    previous = http.get_record(repo, request.owner, key(request))
    return public_file(repo.put(request.owner, key(request), {**previous, "label": body.label}, prior=previous))


def delete_export(request):
    invoice(request)
    remove_attachment(request, key(request))


ROUTES = {
    f"GET {RESOURCE}": (list_exports, 200),
    f"POST {RESOURCE}": (create_export, 201),
    f"POST {DETAIL}/complete": (complete_export, 200),
    f"GET {DETAIL}/download": (get_download, 200),
    f"PATCH {DETAIL}": (label_export, 200),
    f"DELETE {DETAIL}": (delete_export, 204),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
