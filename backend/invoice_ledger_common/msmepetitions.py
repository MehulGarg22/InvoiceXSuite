"""Independent case-register contract and tenant-scoped operations."""
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from pydantic import Field, StringConstraints, field_validator, model_validator
from .models import Model, Id, Name, Short, Text, Version, serialize
from .storage import Conflict, iterate, now, packed
from . import http_utils as http

Money = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$")]
TotalMoney = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,12})(\.[0-9]{1,2})?$")]
Stage = Literal['filing', 'notice', 'hearing', 'publication', 'arbitration', 'settled', 'closed']
Day = Annotated[str, StringConstraints(pattern=r'^\d{4}-\d{2}-\d{2}$')]

class Hearing(Model):
    id: Id
    date: Day
    note: Text = ''

    @field_validator('date')
    @classmethod
    def valid_day(cls, value):
        date.fromisoformat(value)
        return value

class CaseInput(Model):
    schemaVersion: Literal[1] = 1
    id: Id
    serialNo: int = Field(default=1, strict=True, ge=1, le=1_000_000)
    courtName: Name = 'MSME'
    clientName: Name
    oppositeParty: Name
    district: Short = ''
    filingDate: Day | None = None
    noticeNumber: Short = ''
    noticeDate: Day | None = None
    hearings: list[Hearing] = Field(default_factory=list, max_length=100)
    arbitrationNotes: Text = ''
    principal: Money = '0'
    interest: Money = '0'
    totalOverride: Money | None = None
    recoveredAmount: Money = '0'
    stage: Stage = 'filing'
    highlighted: bool = Field(default=False, strict=True)
    notes: Text = ''

    @field_validator('filingDate', 'noticeDate')
    @classmethod
    def valid_day(cls, value):
        if value is not None:
            date.fromisoformat(value)
        return value

    @model_validator(mode='after')
    def unique_hearings(self):
        if len({row.id for row in self.hearings}) != len(self.hearings):
            raise ValueError('Duplicate hearing IDs.')
        return self

    def computed_total(self):
        value = Decimal(self.totalOverride) if self.totalOverride is not None else Decimal(self.principal) + Decimal(self.interest)
        return format(value, '.2f')

class CaseUpdate(CaseInput):
    version: Version

class CaseRecord(CaseUpdate):
    total: TotalMoney
    createdAt: str
    updatedAt: str

    @field_validator('createdAt', 'updatedAt')
    @classmethod
    def aware_timestamp(cls, value):
        from datetime import datetime
        if datetime.fromisoformat(value.replace('Z', '+00:00')).utcoffset() is None:
            raise ValueError('Timezone required.')
        return value

    @model_validator(mode='after')
    def consistent_total(self):
        if Decimal(self.total) != Decimal(self.computed_total()):
            raise ValueError('Total does not match amounts.')
        return self

class Restore(Model):
    schemaVersion: Literal[1] = 1
    mode: Literal['merge', 'replace']
    records: list[CaseRecord] = Field(min_length=1, max_length=100)

    @model_validator(mode='after')
    def unique_records(self):
        if len({row.id for row in self.records}) != len(self.records):
            raise ValueError('Duplicate case IDs.')
        return self

PREFIX = 'CASE#'
RESOURCE = '/api/msmepetitions/cases/{case_id}'

def list_cases(request):
    return http.listing(http.repository(), request.owner, PREFIX, request.query.get('cursor'))

def get_case(request):
    return http.get_record(http.repository(), request.owner, PREFIX + request.path['case_id'])

def create_case(request):
    body = request.body(CaseInput)
    stamp = now()
    record = CaseRecord(**serialize(body), total=body.computed_total(), version=1, createdAt=stamp, updatedAt=stamp)
    return http.repository().put(request.owner, PREFIX + body.id, serialize(record), create=True)

def update_case(request):
    body = request.body(CaseUpdate)
    if body.id != request.path['case_id']:
        raise http.HttpError(422, 'Case ID does not match the URL.')
    current = get_case(request)
    if body.version != current['version']:
        raise Conflict('The case changed. Reload before saving.')
    data = {**serialize(body), 'version': body.version + 1, 'total': body.computed_total(),
            'createdAt': current['createdAt'], 'updatedAt': now()}
    return http.repository().put(request.owner, PREFIX + body.id, serialize(CaseRecord(**data)), version=body.version)

def delete_case(request):
    current = get_case(request)
    raw = request.query.get('version', '')
    if not isinstance(raw, str) or not raw.isascii() or not raw.isdecimal() or len(raw) > 16:
        raise http.HttpError(422, 'Supply the case version before deleting.')
    version = int(raw)
    if current['version'] != version:
        raise Conflict('The case changed. Reload before deleting.')
    http.repository().delete(request.owner, PREFIX + current['id'], current)

def restore_cases(request):
    body = request.body(Restore)
    repo = http.repository()
    writes, checks = [], []
    for row in body.records:
        key = PREFIX + row.id
        current = repo.get(request.owner, key)
        if body.mode == 'merge' and current is not None:
            checks.append((key, current))
            continue
        data = serialize(row)
        data.update(version=current['version'] + 1 if current else 1, updatedAt=now())
        packed(data)
        writes.append((key, data, current))
    # One transaction per explicit batch: max 100 distinct keys, <= 4 MiB and <= 320 KiB/item.
    if writes or checks:
        repo.restore(request.owner, writes, checks=checks)
    return {'restored': len(writes), 'skipped': len(checks)}

ROUTES = {
    'GET /api/msmepetitions/cases': (list_cases, 200),
    'POST /api/msmepetitions/cases': (create_case, 201),
    f'GET {RESOURCE}': (get_case, 200),
    f'PUT {RESOURCE}': (update_case, 200),
    f'DELETE {RESOURCE}': (delete_case, 204),
    'GET /api/msmepetitions/backup': (list_cases, 200),
    'POST /api/msmepetitions/backup/restore': (restore_cases, 200),
}

def dispatch(event):
    import json, os
    incoming = event.get('headers') or {}
    origin = next((v for k, v in incoming.items() if k.lower() == 'origin'), None) if isinstance(incoming, dict) else None
    allowed = {x.strip() for x in os.getenv('INVOICE_LEDGER_ORIGIN', '').split(',')}
    if origin is not None and (origin == '*' or origin not in allowed):
        return {'statusCode': 403, 'headers': {'Content-Type': 'application/json', 'Vary': 'Origin', 'Cache-Control': 'no-store'},
                'body': json.dumps({'detail': 'Origin is not allowed.'})}
    return http.dispatch(event, ROUTES)
