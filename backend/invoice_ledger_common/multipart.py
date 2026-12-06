"""Parse a bounded browser multipart upload without third-party routing dependencies."""

from email.parser import BytesParser
from email.policy import default

from .http_utils import HttpError
from .importer import MAX_IMPORT


def multipart_document(request):
    header = request.headers.get("content-type", "")
    if (
        not isinstance(header, str) or len(header) > 1024
        or not header.lower().startswith("multipart/form-data;")
        or not header.isascii() or any(ord(char) < 32 for char in header)
    ):
        raise HttpError(422, "Supply one multipart document file.")
    message = BytesParser(policy=default).parsebytes(
        f"Content-Type: {header}\r\nMIME-Version: 1.0\r\n\r\n".encode("ascii") + request.content
    )
    if not message.is_multipart() or message.defects:
        raise HttpError(422, "Invalid multipart upload.")
    parts = list(message.iter_parts())
    if len(parts) != 1:
        raise HttpError(422, "Supply one multipart document file.")
    part = parts[0]
    if (
        part.is_multipart() or part.defects or part.get_content_disposition() != "form-data"
        or part.get_param("name", header="content-disposition") != "document"
        or part.get("Content-Transfer-Encoding")
    ):
        raise HttpError(422, "Invalid multipart document part.")
    data = part.get_payload(decode=True)
    if not data:
        raise HttpError(422, "The document is empty.")
    if len(data) > MAX_IMPORT:
        raise HttpError(413, "Imports are limited to 2 MiB.")
    return data, part.get_filename() or "original"
