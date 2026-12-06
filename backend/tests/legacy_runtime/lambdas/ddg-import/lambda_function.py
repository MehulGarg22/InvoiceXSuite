from datetime import datetime, timedelta, timezone
from typing import Literal
from pydantic import BaseModel, Field, TypeAdapter
from ddg_common import http_utils as http
from ddg_common.models import *
from ddg_common.storage import Conflict, iterate, now
from ddg_common.importer import MAX_IMPORT, MAX_TEXT, file_review, mapped
from typing import Annotated
from ddg_common.operations import *
from ddg_common.multipart import multipart_document


def import_text(request):
    user = request.owner
    body = request.body(Paste)
    try:
        return mapped(body.text)
    except ValueError as error:
        raise http.HttpError(422, str(error)) from error

def import_file(request):
    user = request.owner
    document = multipart_document(request)
    try:
        return file_review(document.file.read(MAX_IMPORT + 1))
    except ValueError as error:
        raise http.HttpError(422, str(error)) from error

ROUTES = {
    'POST /api/import/text': (import_text, 200),
    'POST /api/import/file': (import_file, 200)
}

def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
