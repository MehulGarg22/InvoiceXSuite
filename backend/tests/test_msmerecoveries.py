import importlib.util
import json
import time
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer
import httpx
import pytest
from pydantic import ValidationError
from invoice_ledger_common import http_utils as http, msmerecoveries as recovery
from invoice_ledger_common.models import serialize
from invoice_ledger_common.storage import Memory

ROOT = Path(__file__).resolve().parents[2]
BASE = '/api/msmepetitions/recoveries'

@pytest.fixture
def repo(monkeypatch):
    value = Memory()
    monkeypatch.setenv('INVOICE_LEDGER_CLIENT_ID', 'synthetic-client')
    monkeypatch.setenv('INVOICE_LEDGER_ORIGIN', 'http://localhost:3000')
    monkeypatch.setattr(recovery, 'repository', lambda: value)
    return value

def payload(id='example-recovery'):
    return dict(id=id, clientName='Example Client Ltd', partyName='Fictional Supply House', dueAmount='80.00',
                recoveries=[dict(id='payment-a', recoveryDate=None, mode='NEFT', amount='100.05'),
                            dict(id='payment-b', mode='Cheque', particulars='SYNTHETIC-REF', amount='25.50', countsTowardRecovery=False)],
                lessPartPayment='2.00')

def event(method, path=BASE, body=None, owner='owner-a', origin='http://localhost:3000', query=None):
    return dict(httpMethod=method, path=path, body=json.dumps(body) if body is not None else None,
                headers={'Origin': origin}, queryStringParameters=query,
                requestContext={'authorizer': {'claims': {'sub': owner, 'aud': 'synthetic-client', 'token_use': 'id', 'exp': int(time.time()) + 300}}})

def call(method, path=BASE, **kwargs):
    result = recovery.dispatch(event(method, path, **kwargs))
    return result['statusCode'], json.loads(result['body']) if result.get('body') else None

def test_math_returns_fees_overpayments_and_parity(repo):
    status, row = call('POST', body=payload())
    assert status == 201
    assert {k: row[k] for k in ['totalRecovered', 'remainingDue', 'feeAmount', 'feeBalance']} == dict(totalRecovered='100.05', remainingDue='-20.05', feeAmount='10.01', feeBalance='8.01')
    assert serialize(recovery.RecoveryRecord.model_validate(row)) == row
    fixture = json.loads((ROOT / 'frontend/src/components/recoveries/recovery-parity.json').read_text())
    assert serialize(recovery.RecoveryRecord.model_validate(fixture)) == fixture
    assert recovery.RecoveryInput.model_validate({**payload(), 'feeOverride': '11', 'feeSettled': True}).calculated()['feeBalance'] == '0.00'
    assert recovery.RecoveryInput.model_validate({**payload(), 'lessPartPayment': '99'}).calculated()['feeBalance'] == '0.00'
    credited_return = {**payload(), 'recoveries': [{'id': 'credit', 'mode': 'Return', 'amount': '0.05'}]}
    assert recovery.RecoveryInput.model_validate(credited_return).calculated()['feeAmount'] == '0.01'
    credited_return['recoveries'][0]['countsTowardRecovery'] = False
    assert recovery.RecoveryInput.model_validate(credited_return).calculated()['totalRecovered'] == '0.00'

@pytest.mark.parametrize('bad', [dict(owner='intruder'), dict(id='backup'), dict(schemaVersion=True), dict(petitionDate='0000-01-01'), dict(dueAmount=7), dict(petitionDate='2026-02-30'), dict(feePercent='100.01'), dict(serialNo=True), dict(status='wrong'), dict(feeSettled=1), dict(recoveries=[dict(id='a', countsTowardRecovery='false')])])
def test_strict_contract(repo, bad):
    assert call('POST', body={**payload(), **bad})[0] == 422

def test_duplicate_rows_and_tampered_totals(repo):
    body = payload(); body['recoveries'] *= 2
    assert call('POST', body=body)[0] == 422
    _, row = call('POST', body=payload())
    for key in ['totalRecovered', 'remainingDue', 'feeAmount', 'feeBalance']:
        with pytest.raises(ValidationError):
            recovery.RecoveryRecord.model_validate({**row, key: '999'})

def test_crud_isolation_conflicts_delete_and_backup_path(repo):
    _, row = call('POST', body=payload())
    assert call('POST', body=payload())[0] == 409
    assert call('GET', BASE + '/' + row['id'], owner='owner-b')[0] == 404
    assert call('GET', owner='owner-b')[1]['items'] == []
    assert call('GET', BASE + '/backup')[1]['items'] == [row]
    body = {**payload(), 'version': row['version'], 'notes': 'Example updated note'}
    assert call('PUT', BASE + '/' + row['id'], body=body)[1]['version'] == 2
    assert call('PUT', BASE + '/' + row['id'], body=body)[0] == 409
    assert call('DELETE', BASE + '/' + row['id'])[0] == 422
    assert call('DELETE', BASE + '/' + row['id'], query={'version': '1'})[0] == 409
    assert call('DELETE', BASE + '/' + row['id'], query={'version': '2'})[0] == 204
    assert repo.get('owner-a', 'RECOVERY#' + row['id']) is None

def test_auth_cors_and_pagination(repo):
    request = event('GET'); request['requestContext'] = {}
    assert recovery.dispatch(request)['statusCode'] == 401
    request = event('GET'); request['requestContext']['authorizer']['claims']['token_use'] = 'access'
    assert recovery.dispatch(request)['statusCode'] == 401
    assert call('GET', origin='http://localhost:3000.evil.test')[0] == 403
    assert call('OPTIONS')[0] == 204
    for i in range(26):
        assert call('POST', body=payload('row-' + str(i)))[0] == 201
    first = call('GET')[1]
    assert len(first['items']) == 25
    assert len(call('GET', query={'cursor': first['cursor']})[1]['items']) == 1
    assert call('GET', query={'cursor': 'CASE#unrelated'})[0] == 422

def test_backup_restore_merge_replace_and_rebind(repo):
    _, row = call('POST', body=payload())
    body = dict(schemaVersion=1, records=[row], mode='merge')
    assert call('POST', BASE + '/backup/restore', body=body, owner='target')[1] == dict(restored=1, skipped=0)
    assert call('POST', BASE + '/backup/restore', body=body, owner='target')[1] == dict(restored=0, skipped=1)
    body['mode'] = 'replace'; body['records'][0]['notes'] = 'Synthetic replacement'
    assert call('POST', BASE + '/backup/restore', body=body, owner='target')[0] == 200
    assert repo.get('target', 'RECOVERY#' + row['id'])['version'] == 2
    assert repo.get('owner-a', 'RECOVERY#' + row['id'])['notes'] == ''
    assert call('POST', BASE + '/backup/restore', body={**body, 'records': [row] * 101})[0] == 422
    assert call('POST', BASE + '/backup/restore', body={**body, 'schemaVersion': True})[0] == 422

def test_restore_transaction_race_leaves_no_partial_batch(repo, monkeypatch):
    _, row = call('POST', body=payload())
    _, other = call('POST', body=payload('other'), owner='source')
    restore = repo.restore
    def racing(owner, records, **kwargs):
        current = repo.get(owner, 'RECOVERY#' + row['id'])
        repo.put(owner, 'RECOVERY#' + row['id'], {**current, 'version': 2}, version=1)
        return restore(owner, records, **kwargs)
    monkeypatch.setattr(repo, 'restore', racing)
    assert call('POST', BASE + '/backup/restore', body=dict(mode='replace', records=[row, other]))[0] == 409
    assert repo.get('owner-a', 'RECOVERY#other') is None

def test_size_limits_and_ten_plus_payments(repo):
    body = {**payload(), 'recoveries': [dict(id='payment-' + str(i), amount='1.05') for i in range(12)]}
    assert call('POST', body=body)[1]['totalRecovered'] == '12.60'
    huge = {**payload('huge'), 'recoveries': [dict(id='payment-' + str(i), particulars='x' * 300) for i in range(1000)]}
    assert call('POST', body=huge)[0] == 413

def test_local_composition_keeps_independent_tables_and_original_routes(monkeypatch):
    spec = importlib.util.spec_from_file_location('recovery_local_test', ROOT / 'backend/local_server.py')
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    workspace = module.Workspace()
    assert (len(workspace.routes), len(workspace.case_routes), len(workspace.recovery_routes)) == (42, 7, 7)
    server = ThreadingHTTPServer(('127.0.0.1', 0), module.handler_for(workspace))
    thread = Thread(target=server.serve_forever, daemon=True); thread.start()
    try:
        with httpx.Client(base_url=f'http://127.0.0.1:{server.server_port}', headers={'Origin': module.ORIGIN}) as client:
            assert client.post(BASE, json=payload()).status_code == 201
            assert len(client.get(BASE + '/backup').json()['items']) == 1
            assert client.get('/api/msmepetitions/cases').json()['items'] == []
            assert client.get('/api/invoices').status_code == 200
            assert workspace.repo.get(module.DEFAULT_SUBJECT, 'RECOVERY#example-recovery') is None
    finally:
        server.shutdown(); server.server_close(); thread.join()

def test_dedicated_template_permissions():
    template = (ROOT / 'infrastructure/msmepetitions-template.yaml').read_text()
    assert "msmepetitions-recovery-table-" in template and 'MSME_RECOVERY_TABLE:' in template
    assert "msmepetitions-recovery-role-" in template
    assert 'dynamodb:Scan' not in template
    assert template.count('BillingMode: PAY_PER_REQUEST') == 2
    assert template.count('          Type: Api') == 14
