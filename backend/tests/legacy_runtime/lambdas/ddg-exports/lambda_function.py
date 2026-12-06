from datetime import datetime, timedelta, timezone
from typing import Literal
from pydantic import BaseModel, Field, TypeAdapter
from ddg_common import http_utils as http
from ddg_common.models import *
from ddg_common.storage import Conflict, iterate, now
from ddg_common.importer import MAX_IMPORT, MAX_TEXT, file_review, mapped
from typing import Annotated
from ddg_common.operations import *


def exports(request):
    user = request.owner
    resume_id = request.path['resume_id']
    cursor = request.query.get('cursor')
    return listing(user, f'EXPORT#{resume_id}#', cursor)

def create_export(request):
    user = request.owner
    resume_id = request.path['resume_id']
    body = request.body(ExportRequest)
    get(user, f'REVISION#{resume_id}#{body.revisionId}')
    if body.mime != 'application/pdf':
        raise http.HttpError(422, 'Only PDF exports are supported.')
    return pending(user, f'EXPORT#{resume_id}#{body.id}', {**serialize(body), 'filename': filename(body.filename), 'resumeId': resume_id})

def complete_export(request):
    user = request.owner
    resume_id = request.path['resume_id']
    export_id = request.path['export_id']
    return complete(user, f'EXPORT#{resume_id}#{export_id}')

def export_download(request):
    user = request.owner
    resume_id = request.path['resume_id']
    export_id = request.path['export_id']
    key = f'EXPORT#{resume_id}#{export_id}'
    return download(user, key, get(user, key)['filename'])

def rename_export(request):
    user = request.owner
    resume_id = request.path['resume_id']
    export_id = request.path['export_id']
    body = request.body(Label)
    key = f'EXPORT#{resume_id}#{export_id}'
    existing = get(user, key)
    if existing.get('_deleting'):
        raise Conflict('The saved file is being deleted.')
    return http.repository().put(user, key, {**existing, 'label': body.label}, prior=existing)

def delete_export(request):
    user = request.owner
    resume_id = request.path['resume_id']
    export_id = request.path['export_id']
    key = f'EXPORT#{resume_id}#{export_id}'
    existing = http.repository().get(user, key)
    if existing:
        remove_file(user, key, existing)
    return None

ROUTES = {
    'GET /api/resumes/{resume_id}/exports': (exports, 200),
    'POST /api/resumes/{resume_id}/exports': (create_export, 200),
    'POST /api/resumes/{resume_id}/exports/{export_id}/complete': (complete_export, 200),
    'GET /api/resumes/{resume_id}/exports/{export_id}/download': (export_download, 200),
    'PATCH /api/resumes/{resume_id}/exports/{export_id}': (rename_export, 200),
    'DELETE /api/resumes/{resume_id}/exports/{export_id}': (delete_export, 204)
}

def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
