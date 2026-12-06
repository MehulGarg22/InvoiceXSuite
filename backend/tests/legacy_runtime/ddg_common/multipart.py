"""Bounded MIME parsing for the resume document upload."""

from email.parser import BytesParser
from email.policy import default
from io import BytesIO
from types import SimpleNamespace

from .http_utils import HttpError
from .importer import MAX_IMPORT


def multipart_document(request):
    content_type = (request.headers or {}).get("content-type", "")
    if not content_type.lower().startswith("multipart/form-data;"):
        raise HttpError(422, "Select a PDF or DOCX document.")
    if len(content_type) > 1024 or "\r" in content_type or "\n" in content_type:
        raise HttpError(422, "Invalid multipart content type.")
    message = BytesParser(policy=default).parsebytes(
        ("Content-Type: " + content_type + "\r\nMIME-Version: 1.0\r\n\r\n").encode() + request.content
    )
    if not message.is_multipart() or message.defects:
        raise HttpError(422, "Invalid multipart upload.")
    parts = list(message.iter_parts())
    if len(parts) != 1 or parts[0].get_param("name", header="content-disposition") != "document":
        raise HttpError(422, "Supply one document file.")
    part = parts[0]
    data = part.get_payload(decode=True)
    if part.is_multipart() or part.defects or data is None or len(data) > MAX_IMPORT:
        raise HttpError(422, "Imports are limited to 2 MiB.")
    return SimpleNamespace(file=BytesIO(data))
