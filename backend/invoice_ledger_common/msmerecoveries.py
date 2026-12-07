"""Independent recovery contract, exact rupee math and tenant-scoped operations."""
import os
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache
from typing import Annotated, Literal
from pydantic import Field, StringConstraints, field_validator, model_validator
from .models import Model, Id, Name, Short, Text, Version, serialize
from .storage import Conflict, Dynamo, now, packed
from . import http_utils as http

Money = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$")]
TotalMoney = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$")]
SignedMoney = Annotated[str, StringConstraints(pattern=r"^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$")]
Percent = Annotated[str, StringConstraints(pattern=r"^(0|[1-9][0-9]?|100)(\.[0-9]{1,2})?$")]
Day = Annotated[str, StringConstraints(pattern=r'^\d{4}-\d{2}-\d{2}$')]
Mode = Literal['NEFT', 'Cheque', 'Transfer', 'Return', 'Cash', 'UPI', 'Other']
Status = Literal['pending', 'partial', 'recovered', 'bounced', 'settled']

class Installment(Model):
    id: Id
    recoveryDate: Day | None = None
    mode: Mode = 'NEFT'
    particulars: Short = ''
    amount: Money = '0'
    countsTowardRecovery: bool = Field(default=True, strict=True)

    @field_validator('recoveryDate')
    @classmethod
    def valid_day(cls, value):
        if value is not None:
            date.fromisoformat(value)
        return value

class RecoveryInput(Model):
    schemaVersion: Literal[1] = 1
    id: Id
    serialNo: int = Field(default=1, strict=True, ge=1, le=1_000_000)
    clientName: Name
    partyName: Name
    district: Short = ''
    petitionDate: Day | None = None
    dueAmount: Money = '0'
    linkedCaseId: Id | None = None
    recoveries: list[Installment] = Field(default_factory=list, max_length=1000)
    feePercent: Percent = '10'
    feeOverride: TotalMoney | None = None
    lessPartPayment: Money = '0'
    feeSettled: bool = Field(default=False, strict=True)
    status: Status = 'pending'
    highlighted: bool = Field(default=False, strict=True)
    notes: Text = ''

    @field_validator('schemaVersion', mode='before')
    @classmethod
    def strict_schema_version(cls, value):
        if type(value) is not int:
            raise ValueError('Unsupported record format.')
        return value

    @field_validator('id')
    @classmethod
    def record_id(cls, value):
        if value == 'backup':
            raise ValueError('Reserved record ID.')
        return value

    @field_validator('petitionDate')
    @classmethod
    def valid_day(cls, value):
        if value is not None:
            date.fromisoformat(value)
        return value

    @field_validator('feePercent')
    @classmethod
    def valid_percent(cls, value):
        if Decimal(value) > 100:
            raise ValueError('Fee percentage must be between 0 and 100.')
        return value

    @model_validator(mode='after')
    def unique_installments(self):
        if len({row.id for row in self.recoveries}) != len(self.recoveries):
            raise ValueError('Duplicate payment IDs.')
        return self

    def calculated(self):
        recovered = sum((Decimal(row.amount) for row in self.recoveries if row.countsTowardRecovery), Decimal(0))
        fee = Decimal(self.feeOverride) if self.feeOverride is not None else (recovered * Decimal(self.feePercent) / 100).quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
        balance = Decimal(0) if self.feeSettled else max(Decimal(0), fee - Decimal(self.lessPartPayment))
        return {key: format(value, '.2f') for key, value in dict(totalRecovered=recovered, remainingDue=Decimal(self.dueAmount)-recovered, feeAmount=fee, feeBalance=balance).items()}

class RecoveryUpdate(RecoveryInput):
    version: Version

class RecoveryRecord(RecoveryUpdate):
    totalRecovered: TotalMoney
    remainingDue: SignedMoney
    feeAmount: TotalMoney
    feeBalance: TotalMoney
    createdAt: str
    updatedAt: str

    @field_validator('createdAt', 'updatedAt')
    @classmethod
    def aware_timestamp(cls, value):
        if datetime.fromisoformat(value.replace('Z', '+00:00')).utcoffset() is None:
            raise ValueError('Timezone required.')
        return value

    @model_validator(mode='after')
    def consistent_totals(self):
        if any(Decimal(getattr(self, key)) != Decimal(value) for key, value in self.calculated().items()):
            raise ValueError('Recovery totals do not match payments and fees.')
        return self

class Restore(Model):
    schemaVersion: Literal[1] = 1

    @field_validator('schemaVersion', mode='before')
    @classmethod
    def strict_schema_version(cls, value):
        if type(value) is not int:
            raise ValueError('Unsupported backup format.')
        return value

    mode: Literal['merge', 'replace']
    records: list[RecoveryRecord] = Field(min_length=1, max_length=100)

    @model_validator(mode='after')
    def unique_records(self):
        if len({row.id for row in self.records}) != len(self.records):
            raise ValueError('Duplicate recovery IDs.')
        return self

@lru_cache(maxsize=1)
def recovery_repository():
    return Dynamo(os.environ['MSME_RECOVERY_TABLE'])

def repository():
    local = http.stores.get()
    return local[0] if local else recovery_repository()

PREFIX = 'RECOVERY#'
RESOURCE = '/api/msmepetitions/recoveries/{recovery_id}'

def list_recoveries(request):
    return http.listing(repository(), request.owner, PREFIX, request.query.get('cursor'))

def get_recovery(request):
    return http.get_record(repository(), request.owner, PREFIX + request.path['recovery_id'])

def create_recovery(request):
    body = request.body(RecoveryInput)
    stamp = now()
    record = RecoveryRecord(**serialize(body), **body.calculated(), version=1, createdAt=stamp, updatedAt=stamp)
    return repository().put(request.owner, PREFIX + body.id, serialize(record), create=True)

def update_recovery(request):
    body = request.body(RecoveryUpdate)
    if body.id != request.path['recovery_id']:
        raise http.HttpError(422, 'Recovery ID does not match the URL.')
    current = get_recovery(request)
    if body.version != current['version']:
        raise Conflict('The recovery changed. Reload before saving.')
    data = {**serialize(body), 'version': body.version + 1, **body.calculated(),
            'createdAt': current['createdAt'], 'updatedAt': now()}
    return repository().put(request.owner, PREFIX + body.id, serialize(RecoveryRecord(**data)), version=body.version)

def delete_recovery(request):
    current = get_recovery(request)
    raw = request.query.get('version', '')
    if not isinstance(raw, str) or not raw.isascii() or not raw.isdecimal() or len(raw) > 16:
        raise http.HttpError(422, 'Supply the recovery version before deleting.')
    version = int(raw)
    if current['version'] != version:
        raise Conflict('The recovery changed. Reload before deleting.')
    repository().delete(request.owner, PREFIX + current['id'], current)

def restore_recoveries(request):
    body = request.body(Restore)
    repo = repository()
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
    'GET /api/msmepetitions/recoveries': (list_recoveries, 200),
    'POST /api/msmepetitions/recoveries': (create_recovery, 201),
    'GET /api/msmepetitions/recoveries/backup': (list_recoveries, 200),
    'POST /api/msmepetitions/recoveries/backup/restore': (restore_recoveries, 200),
    f'GET {RESOURCE}': (get_recovery, 200),
    f'PUT {RESOURCE}': (update_recovery, 200),
    f'DELETE {RESOURCE}': (delete_recovery, 204),
}


def dispatch(event):
    import json, os
    incoming = event.get('headers') or {}
    origin = next((v for k, v in incoming.items() if k.lower() == 'origin'), None) if isinstance(incoming, dict) else None
    allowed = {x.strip() for x in os.getenv('INVOICE_LEDGER_ORIGIN', '').split(',')}
    if origin is not None and (not isinstance(origin, str) or origin == '*' or origin not in allowed):
        return {'statusCode': 403, 'headers': {'Content-Type': 'application/json', 'Vary': 'Origin', 'Cache-Control': 'no-store'},
                'body': json.dumps({'detail': 'Origin is not allowed.'})}
    return http.dispatch(event, ROUTES)
