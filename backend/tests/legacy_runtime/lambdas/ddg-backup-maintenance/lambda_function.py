from datetime import datetime, timedelta, timezone
from typing import Literal
from pydantic import BaseModel, Field, TypeAdapter
from ddg_common import http_utils as http
from ddg_common.models import *
from ddg_common.storage import Conflict, iterate, now
from ddg_common.importer import MAX_IMPORT, MAX_TEXT, file_review, mapped
from typing import Annotated
from ddg_common.operations import *


def manifest(request):
    user = request.owner
    return {'version': 1, 'createdAt': now(), 'settings': settings(user)}

def backup_page(request):
    user = request.owner
    collection = request.path['collection']
    cursor = request.query.get('cursor')
    collection = TypeAdapter(Literal['resumes', 'revisions', 'exports', 'originals', 'assets', 'presets']).validate_python(collection)
    prefix = {'resumes': 'RESUME#', 'revisions': 'REVISION#', 'exports': 'EXPORT#', 'originals': 'ORIGINAL#', 'assets': 'ASSET#', 'presets': 'PRESET#'}[collection]
    return listing(user, prefix, cursor)

def stage_file(request):
    user = request.owner
    body = request.body(RestoreFile)
    data = body.model_dump(exclude_none=True)
    if body.kind == 'original':
        valid = body.resumeId and body.mime not in {'image/png', 'image/jpeg'} and (body.size <= MAX_IMPORT)
    elif body.resumeId:
        valid = body.mime == 'application/pdf'
    else:
        valid = body.mime in {'image/png', 'image/jpeg'} and body.size <= MAX_IMPORT
    if not valid:
        raise http.HttpError(422, 'Invalid backup file metadata.')
    key = file_record_key(data)
    existing = http.repository().get(user, key)
    if existing and (existing['checksum'], existing['size'], existing['mime']) != (body.checksum, body.size, body.mime):
        raise Conflict('Backup file ID collides with a different stored file.')
    if existing and existing['status'] == 'complete':
        if existing.get('_deleting'):
            raise Conflict('A matching file is being deleted. Finish deleting it before restoring.')
        return {'upload': None}
    stage_key = 'RESTORE#' + key
    existing_stage = http.repository().get(user, stage_key)
    if existing_stage and any((existing_stage[name] != value for name, value in data.items())):
        raise Conflict('This restore file has already been staged with different metadata.')
    if not existing_stage:
        http.repository().put(user, stage_key, {**data, 'createdAt': now()}, create=True)
    return {'upload': http.file_store().upload(file_key(user, data), data)}

def restore_backup(request):
    user = request.owner
    body = request.body(RestorePlan)
    if not body.confirmed:
        raise http.HttpError(422, 'Review and confirm the restore first.')
    backup = body.backup
    lists = [('RESUME#', backup.resumes), ('REVISION#', backup.revisions), ('EXPORT#', backup.exports), ('ORIGINAL#', backup.originals), ('ASSET#', backup.assets), ('PRESET#', backup.presets)]
    if sum((len(rows) for _, rows in lists)) > 85:
        raise http.HttpError(413, 'Restore supports up to 85 records per archive.')
    resume_ids = {record.id for record in backup.resumes}
    revision_ids = {(record.resumeId, record.id) for record in backup.revisions}
    asset_ids = {record.id for record in backup.assets}
    for record in [*backup.resumes, *backup.revisions]:
        if record.snapshot.content.photoId and record.snapshot.content.photoId not in asset_ids:
            raise http.HttpError(422, 'Archive contains a missing photo reference.')
    for record in backup.resumes:
        if record.masterId and (record.masterId == record.id or record.masterId not in resume_ids):
            raise http.HttpError(422, 'Archive contains a missing master resume reference.')
    if any((record.resumeId not in resume_ids for record in backup.revisions)) or any(((record.resumeId, record.revisionId) not in revision_ids for record in backup.exports)):
        raise http.HttpError(422, 'Archive contains a missing resume or revision reference.')
    if any((record.resumeId not in resume_ids for record in backup.originals)):
        raise http.HttpError(422, 'Archive contains an original without its resume.')
    seen = set()
    writes = []
    stages = []
    for prefix, rows in lists:
        for row in rows:
            data = serialize(row)
            is_file = prefix in {'EXPORT#', 'ORIGINAL#', 'ASSET#'}
            key = file_record_key(data) if is_file else prefix + (data['resumeId'] + '#' if prefix == 'REVISION#' else '') + row.id
            if key in seen:
                raise http.HttpError(422, 'Archive contains duplicate identifiers.')
            seen.add(key)
            current = http.repository().get(user, key)
            if is_file:
                data['storageKey'] = relative_file_key(data)
                if current and current.get('_deleting'):
                    raise Conflict('A matching file is being deleted. Finish deleting it before restoring.')
                if data['status'] != 'complete':
                    raise http.HttpError(422, 'Archive contains an incomplete file.')
                if current and any((current[field] != data[field] for field in ('size', 'checksum', 'mime'))):
                    raise Conflict('A backup file ID collides with a different stored file.')
                http.file_store().verify(file_key(user, data), data)
                stage_key = 'RESTORE#' + key
                stage = http.repository().get(user, stage_key)
                if stage:
                    stages.append((stage_key, stage))
            if current and current != data and (prefix == 'REVISION#'):
                raise Conflict('A revision ID already exists with a different immutable snapshot.')
            if current and (current == data or body.mode == 'merge'):
                continue
            if current and prefix == 'RESUME#':
                data = {**data, 'updatedAt': now(), 'version': current['version'] + 1}
            writes.append((key, data, current))
    current_settings = http.repository().get(user, 'SETTINGS')
    if body.mode == 'replace' or current_settings is None:
        writes.append(('SETTINGS', serialize(backup.settings), current_settings))
    http.repository().restore(user, writes)
    for key, record in stages:
        try:
            http.repository().delete(user, key, record)
        except Conflict:
            pass
    return {'restored': len(writes)}

def clean_pending(request):
    user = request.owner
    cutoff = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    removed = 0
    for prefix in ('ASSET#', 'EXPORT#', 'ORIGINAL#', 'RESTORE#'):
        for record in iterate(http.repository(), user, prefix):
            if record.get('_deleting') and prefix in {'EXPORT#', 'ORIGINAL#'}:
                remove_file(user, file_record_key(record), record)
                removed += 1
                continue
            if record.get('status') == 'complete' or record['createdAt'] >= cutoff:
                continue
            base = file_record_key(record)
            key = f'RESTORE#{base}' if prefix == 'RESTORE#' else base
            try:
                http.repository().delete(user, key, record)
            except Conflict:
                continue
            if prefix != 'RESTORE#' or not http.repository().get(user, base):
                http.file_store().delete(file_key(user, record))
            removed += 1
    return {'removed': removed}

ROUTES = {
    'GET /api/backup/manifest': (manifest, 200),
    'GET /api/backup/{collection}': (backup_page, 200),
    'POST /api/backup/stage': (stage_file, 200),
    'POST /api/backup/restore': (restore_backup, 200),
    'POST /api/maintenance/abandoned-uploads': (clean_pending, 200)
}

def lambda_handler(event, context):
    return http.dispatch(event, ROUTES)
