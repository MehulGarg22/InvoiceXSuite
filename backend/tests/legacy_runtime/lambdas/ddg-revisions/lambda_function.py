from datetime import datetime, timedelta, timezone
from typing import Literal
from pydantic import BaseModel, Field, TypeAdapter
from ddg_common import http_utils as http
from ddg_common.models import *
from ddg_common.storage import Conflict, iterate, now
from ddg_common.importer import MAX_IMPORT, MAX_TEXT, file_review, mapped
from typing import Annotated
from ddg_common.operations import *


def revisions(request):
    user = request.owner
    resume_id = request.path['resume_id']
    cursor = request.query.get('cursor')
    get(user, f'RESUME#{resume_id}')
    return listing(user, f'REVISION#{resume_id}#', cursor)

def create_revision(request):
    user = request.owner
    resume_id = request.path['resume_id']
    body = request.body(RevisionRequest)
    get(user, f'RESUME#{resume_id}')
    validate_photo(user, body.snapshot)
    key = f'REVISION#{resume_id}#{body.id}'
    data = serialize(body)
    previous = http.repository().get(user, key)
    if previous:
        if all((previous[field] == value for field, value in data.items())):
            return previous
        raise Conflict('Revision ID is already in use.')
    return http.repository().put(user, key, {**data, 'resumeId': resume_id, 'createdAt': now()}, create=True)

def revision(request):
    user = request.owner
    resume_id = request.path['resume_id']
    revision_id = request.path['revision_id']
    return get(user, f'REVISION#{resume_id}#{revision_id}')

def restore_revision(request):
    user = request.owner
    resume_id = request.path['resume_id']
    revision_id = request.path['revision_id']
    version = TypeAdapter(Annotated[int, Field(ge=1)]).validate_python(request.query.get('version'))
    key = f'RESUME#{resume_id}'
    current = get(user, key)
    saved = get(user, f'REVISION#{resume_id}#{revision_id}')
    return http.repository().put(user, key, {**current, 'snapshot': saved['snapshot'], 'updatedAt': now(), 'version': version + 1}, version=version)

ROUTES = {
    'GET /api/resumes/{resume_id}/revisions': (revisions, 200),
    'POST /api/resumes/{resume_id}/revisions': (create_revision, 201),
    'GET /api/resumes/{resume_id}/revisions/{revision_id}': (revision, 200),
    'POST /api/resumes/{resume_id}/revisions/{revision_id}/restore': (restore_revision, 200)
}

def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
