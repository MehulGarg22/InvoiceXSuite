import hashlib

from pydantic import Field

from invoice_ledger_common import http_utils as http
from invoice_ledger_common.attachments import OriginalRequest, invoice, original_data
from invoice_ledger_common.importer import MAX_TEXT, file_review, mapped
from invoice_ledger_common.models import Model, serialize
from invoice_ledger_common.multipart import multipart_document
from invoice_ledger_common.operations import complete, file_key, file_record_key, pending
from invoice_ledger_common.storage import Conflict


class Paste(Model):
    text: str = Field(min_length=1, max_length=MAX_TEXT)


def import_text(request):
    return mapped(request.body(Paste).text)


def read_document(request):
    data, name = multipart_document(request)
    if data.startswith(b"%PDF-"):
        mime = "application/pdf"
    elif data.startswith(b"PK\x03\x04"):
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    else:
        mime = "text/plain"
    try:
        review = file_review(data, mime)
    except ValueError as error:
        raise http.HttpError(422, str(error)) from error
    return data, name, mime, review


def import_file(request):
    _, _, _, review = read_document(request)
    return review


def import_original(request):
    invoice(request)
    data, name, mime, review = read_document(request)
    info = OriginalRequest(
        id=request.path["original_id"], filename=name[:150] or "original", mime=mime,
        size=len(data), checksum=hashlib.sha256(data).hexdigest(),
    )
    record = original_data(request.path["invoice_id"], serialize(info))
    reserved = pending(request.owner, record, issue_upload=False)["record"]
    if reserved["status"] == "pending":
        files = http.file_store()
        try:
            files.write(file_key(request.owner, record), data, record)
        except Conflict:
            files.verify(file_key(request.owner, record), record)
    original = complete(request.owner, file_record_key(record))
    return {"review": review, "original": original}


ROUTES = {
    "POST /api/import/text": (import_text, 200),
    "POST /api/import/file": (import_file, 200),
    "POST /api/invoices/{invoice_id}/import/{original_id}": (import_original, 201),
}


def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
