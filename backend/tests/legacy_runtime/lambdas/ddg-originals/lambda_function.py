from datetime import datetime, timedelta, timezone
from typing import Literal
from pydantic import BaseModel, Field, TypeAdapter
from ddg_common import http_utils as http
from ddg_common.models import *
from ddg_common.storage import Conflict, iterate, now
from ddg_common.importer import MAX_IMPORT, MAX_TEXT, file_review, mapped
from typing import Annotated
from ddg_common.operations import *


def originals(request):
    user = request.owner
    resume_id = request.path['resume_id']
    cursor = request.query.get('cursor')
    get(user, f'RESUME#{resume_id}')
    return listing(user, f'ORIGINAL#{resume_id}#', cursor)

def create_original(request):
    user = request.owner
    resume_id = request.path['resume_id']
    body = request.body(OriginalRequest)
    get(user, f'RESUME#{resume_id}')
    extension = '.pdf' if body.mime == 'application/pdf' else '.docx'
    return pending(user, f'ORIGINAL#{resume_id}#{body.id}', {**serialize(body), 'kind': 'original', 'resumeId': resume_id, 'filename': filename(body.filename, extension)})

def complete_original(request):
    user = request.owner
    resume_id = request.path['resume_id']
    original_id = request.path['original_id']
    get(user, f'RESUME#{resume_id}')
    return complete(user, f'ORIGINAL#{resume_id}#{original_id}')

def original_download(request):
    user = request.owner
    resume_id = request.path['resume_id']
    original_id = request.path['original_id']
    get(user, f'RESUME#{resume_id}')
    key = f'ORIGINAL#{resume_id}#{original_id}'
    return download(user, key, get(user, key)['filename'])

def delete_original(request):
    user = request.owner
    resume_id = request.path['resume_id']
    original_id = request.path['original_id']
    key = f'ORIGINAL#{resume_id}#{original_id}'
    existing = http.repository().get(user, key)
    if existing:
        if existing['status'] != 'complete':
            raise Conflict('Finish uploading the original before deleting it.')
        remove_file(user, key, existing)
    return None

ROUTES = {
    'GET /api/resumes/{resume_id}/originals': (originals, 200),
    'POST /api/resumes/{resume_id}/originals': (create_original, 200),
    'POST /api/resumes/{resume_id}/originals/{original_id}/complete': (complete_original, 200),
    'GET /api/resumes/{resume_id}/originals/{original_id}/download': (original_download, 200),
    'DELETE /api/resumes/{resume_id}/originals/{original_id}': (delete_original, 204)
}

def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
