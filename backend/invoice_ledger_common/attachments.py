"""Shared attachment routes and metadata contracts."""

from typing import Literal

from pydantic import Field

from . import http_utils as http
from .models import FileInfo, Id, Name, OriginalMime, Short
from .operations import EXTENSIONS, download, filename, remove_file


class ExportRequest(FileInfo):
    mime: Literal["application/pdf"]
    revisionId: Id
    filename: Name
    pageCount: int = Field(ge=1, le=1000)
    templateVersion: Literal[1] = 1
    rendererVersion: Literal[1] = 1
    label: Short = ""


class OriginalRequest(FileInfo):
    mime: OriginalMime
    size: int = Field(strict=True, gt=0, le=2 * 1024 * 1024)
    filename: Name


def invoice(request):
    return http.get_record(http.repository(), request.owner, "INVOICE#" + request.path["invoice_id"])


def download_attachment(request, key):
    current = http.get_record(http.repository(), request.owner, key)
    return download(request.owner, key, current["filename"])


def remove_attachment(request, key):
    current = http.repository().get(request.owner, key)
    if current and not current.get("_cleaned"):
        remove_file(request.owner, key, current)


def original_data(invoice_id, data):
    return {**data, "kind": "original", "invoiceId": invoice_id,
            "filename": filename(data["filename"], "." + EXTENSIONS[data["mime"]])}
