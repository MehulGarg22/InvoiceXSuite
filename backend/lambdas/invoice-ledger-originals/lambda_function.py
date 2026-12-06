from invoice_ledger_common import http_utils as http
from invoice_ledger_common.attachments import OriginalRequest, download_attachment, invoice, original_data, remove_attachment
from invoice_ledger_common.models import serialize
from invoice_ledger_common.operations import complete, pending, public_file

RESOURCE = "/api/invoices/{invoice_id}/originals"
DETAIL = RESOURCE + "/{original_id}"


def prefix(request):
    return f"ORIGINAL#{request.path['invoice_id']}#"


def key(request):
    return prefix(request) + request.path["original_id"]


def list_originals(request):
    invoice(request)
    page = http.listing(http.repository(), request.owner, prefix(request), request.query.get("cursor"))
    return {**page, "items": [public_file(item) for item in page["items"]]}


def create_original(request):
    invoice(request)
    body = request.body(OriginalRequest)
    return pending(request.owner, original_data(request.path["invoice_id"], serialize(body)))


def complete_original(request):
    invoice(request)
    return complete(request.owner, key(request))


def get_download(request):
    invoice(request)
    return download_attachment(request, key(request))


def delete_original(request):
    invoice(request)
    remove_attachment(request, key(request))


ROUTES = {
    f"GET {RESOURCE}": (list_originals, 200),
    f"POST {RESOURCE}": (create_original, 201),
    f"POST {DETAIL}/complete": (complete_original, 200),
    f"GET {DETAIL}/download": (get_download, 200),
    f"DELETE {DETAIL}": (delete_original, 204),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
