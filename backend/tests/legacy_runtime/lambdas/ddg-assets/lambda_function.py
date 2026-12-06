from datetime import datetime, timedelta, timezone
from typing import Literal
from pydantic import BaseModel, Field, TypeAdapter
from ddg_common import http_utils as http
from ddg_common.models import *
from ddg_common.storage import Conflict, iterate, now
from ddg_common.importer import MAX_IMPORT, MAX_TEXT, file_review, mapped
from typing import Annotated
from ddg_common.operations import *


def assets(request):
    user = request.owner
    cursor = request.query.get('cursor')
    return listing(user, 'ASSET#', cursor)

def create_asset(request):
    user = request.owner
    body = request.body(FileInfo)
    if body.mime not in {'image/jpeg', 'image/png'} or body.size > MAX_IMPORT:
        raise http.HttpError(422, 'Photos must be PNG or JPEG up to 2 MiB.')
    return pending(user, f'ASSET#{body.id}', serialize(body))

def complete_asset(request):
    user = request.owner
    asset_id = request.path['asset_id']
    return complete(user, f'ASSET#{asset_id}')

def asset_download(request):
    user = request.owner
    asset_id = request.path['asset_id']
    return download(user, f'ASSET#{asset_id}')

def delete_pending_asset(request):
    user = request.owner
    asset_id = request.path['asset_id']
    key = f'ASSET#{asset_id}'
    record = get(user, key)
    if record['status'] != 'pending':
        raise Conflict('Completed photos are retained with their drafts and revisions.')
    http.file_store().delete(file_key(user, record))
    http.repository().delete(user, key, record)
    return None

ROUTES = {
    'GET /api/assets': (assets, 200),
    'POST /api/assets': (create_asset, 200),
    'POST /api/assets/{asset_id}/complete': (complete_asset, 200),
    'GET /api/assets/{asset_id}/download': (asset_download, 200),
    'DELETE /api/assets/{asset_id}': (delete_pending_asset, 204)
}

def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
