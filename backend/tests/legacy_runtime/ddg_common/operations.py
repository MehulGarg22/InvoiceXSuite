from datetime import datetime, timedelta, timezone
from typing import Literal
from pydantic import BaseModel, Field, TypeAdapter
from ddg_common import http_utils as http
from ddg_common.models import *
from ddg_common.storage import Conflict, iterate, now
from ddg_common.importer import MAX_IMPORT, MAX_TEXT, file_review, mapped

import re

class Label(BaseModel):
    label: Short

class Paste(BaseModel):
    text: str = Field(max_length=MAX_TEXT)

class RestoreFile(FileInfo):
    resumeId: Id | None = None
    kind: Literal['original'] | None = None

class RestorePlan(BaseModel):
    mode: Literal['merge', 'replace']
    backup: Backup
    confirmed: bool

def file_record_key(record):
    if record.get('kind') == 'original':
        return f"ORIGINAL#{record['resumeId']}#{record['id']}"
    if record.get('resumeId'):
        return f"EXPORT#{record['resumeId']}#{record['id']}"
    return f"ASSET#{record['id']}"

def relative_file_key(record):
    if record.get('kind') == 'original':
        extension = 'pdf' if record['mime'] == 'application/pdf' else 'docx'
        return f"originals/{record['resumeId']}/{record['id']}.{extension}"
    if record.get('resumeId'):
        return f"exports/{record['resumeId']}/{record['id']}.pdf"
    extension = 'png' if record['mime'] == 'image/png' else 'jpg'
    return f"assets/{record['id']}.{extension}"

def file_key(owner, record):
    return f'users/{owner}/{relative_file_key(record)}'

def filename(value, extension='.pdf'):
    value = re.sub('[<>:"/\\\\|?*\\x00-\\x1f\\x7f]', '-', value).strip(' .')
    value = re.sub(re.escape(extension) + '$', '', value, flags=re.IGNORECASE).strip(' .')[:120]
    if re.fullmatch('(?i)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])', value):
        value = '_' + value
    return (value or 'resume') + extension

def get(user, key):
    record = http.repository().get(user, key)
    if record is None:
        raise http.HttpError(404, 'Record not found.')
    return record

def listing(user, prefix, cursor):
    if cursor and (not cursor.startswith(prefix) or len(cursor) > 260):
        raise http.HttpError(422, 'Invalid pagination cursor.')
    items, next_cursor = http.repository().page(user, prefix, cursor)
    return {'items': [item for item in items if not item.get('_deleting')], 'cursor': next_cursor}

def validate_photo(user, snapshot):
    if snapshot.content.photoId:
        asset = get(user, f'ASSET#{snapshot.content.photoId}')
        if asset['status'] != 'complete':
            raise Conflict('Complete the photo upload before saving it.')

def pending(user, key, data):
    current = http.repository().get(user, key)
    if current is None:
        try:
            current = http.repository().put(user, key, {**data, 'storageKey': relative_file_key(data), 'status': 'pending', 'createdAt': now()}, create=True)
        except Conflict:
            current = get(user, key)
    if current.get('_deleting'):
        raise Conflict('The saved file is being deleted.')
    if any((current[field] != val for field, val in data.items())):
        raise Conflict('An upload with different metadata already uses this ID.')
    upload = http.file_store().upload(file_key(user, current), current) if current['status'] == 'pending' else None
    return {'record': current, 'upload': upload}

def complete(user, key):
    current = get(user, key)
    if current.get('_deleting'):
        raise Conflict('The saved file is being deleted.')
    if current['status'] == 'complete':
        return current
    http.file_store().verify(file_key(user, current), current)
    try:
        return http.repository().put(user, key, {**current, 'status': 'complete'}, prior=current)
    except Conflict:
        updated = get(user, key)
        if updated['status'] == 'complete' and (not updated.get('_deleting')):
            return updated
        raise

def download(user, key, name=None):
    current = get(user, key)
    if current['status'] != 'complete' or current.get('_deleting'):
        raise Conflict('Complete the upload before downloading it.')
    return {'url': http.file_store().download(file_key(user, current), current, name)}

def remove_file(user, key, existing):
    if not existing.get('_deleting'):
        existing = http.repository().put(user, key, {**existing, '_deleting': True}, prior=existing)
    http.file_store().delete(file_key(user, existing))
    try:
        http.repository().delete(user, key, existing)
    except Conflict:
        if http.repository().get(user, key) is not None:
            raise

def settings(user):
    return http.repository().get(user, 'SETTINGS') or serialize(Settings())
