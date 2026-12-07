import importlib.util
import json
import time
from pathlib import Path
from threading import Thread
from http.server import ThreadingHTTPServer
import httpx
import pytest
from pydantic import ValidationError
from invoice_ledger_common import http_utils as http
from invoice_ledger_common.models import serialize
from invoice_ledger_common.msmepetitions import CaseInput, CaseRecord, ROUTES, dispatch
from invoice_ledger_common.storage import Memory, MemoryFiles

ROOT = Path(__file__).resolve().parents[2]

@pytest.fixture
def repo(monkeypatch):
    value = Memory()
    monkeypatch.setenv('INVOICE_LEDGER_CLIENT_ID', 'synthetic-client')
    monkeypatch.setenv('INVOICE_LEDGER_ORIGIN', 'http://localhost:3000')
    monkeypatch.setattr(http, 'repository', lambda: value)
    return value

def event(method, path='/api/msmepetitions/cases', body=None, owner='owner-a', origin='http://localhost:3000', query=None):
    return {'httpMethod': method, 'path': path, 'body': json.dumps(body) if body is not None else None,
            'headers': {'Origin': origin}, 'queryStringParameters': query,
            'requestContext': {'authorizer': {'claims': {'sub': owner, 'aud': 'synthetic-client', 'token_use': 'id', 'exp': int(time.time()) + 300}}}}

def payload(id='example'):
    return {'id': id, 'clientName': 'Example Publishing Ltd', 'oppositeParty': 'Example Trading Ltd', 'principal': '1234.50', 'interest': '65.25'}

def call(method, path='/api/msmepetitions/cases', **kwargs):
    response = dispatch(event(method, path, **kwargs))
    return response['statusCode'], json.loads(response['body']) if response.get('body') else None

def test_contract_and_decimal_parity(repo):
    status, row = call('POST', body=payload())
    assert status == 201 and row['total'] == '1299.75'
    assert serialize(CaseRecord.model_validate(row)) == row
    fixture = json.loads((ROOT / 'frontend/src/components/cases/case-parity.json').read_text())
    assert serialize(CaseRecord.model_validate(fixture)) == fixture
    for bad in ({'principal': 123}, {'principal': '1.001'}, {'filingDate': '2026-02-30'}, {'serialNo': True}, {'owner': 'intruder'}, {'stage': 'invalid'}):
        with pytest.raises(ValidationError):
            CaseInput.model_validate({**payload(), **bad})
    assert call('POST', body={**payload('override'), 'totalOverride': '1500.00'})[1]['total'] == '1500.00'

def test_tenant_crud_conflicts_and_versioned_delete(repo):
    _, row = call('POST', body=payload())
    assert call('GET', '/api/msmepetitions/cases/example', owner='owner-b')[0] == 404
    assert call('GET', owner='owner-b')[1]['items'] == []
    update = {**payload(), 'version': row['version'], 'stage': 'hearing'}
    assert call('PUT', '/api/msmepetitions/cases/example', body=update)[1]['version'] == 2
    assert call('PUT', '/api/msmepetitions/cases/example', body=update)[0] == 409
    assert call('DELETE', '/api/msmepetitions/cases/example', query={'version': '1'})[0] == 409
    assert call('DELETE', '/api/msmepetitions/cases/example', query={'version': '2'})[0] == 204
    assert repo.get('owner-a', 'CASE#example') is None

def test_authentication_and_exact_cors(repo):
    request = event('GET'); request['requestContext'] = {}
    assert dispatch(request)['statusCode'] == 401
    request = event('GET'); request['requestContext']['authorizer']['claims']['token_use'] = 'access'
    assert dispatch(request)['statusCode'] == 401
    for origin in ('*', 'http://localhost:3000.evil.test', 'https://other.example.test'):
        assert call('POST', body=payload(), origin=origin)[0] == 403
    response = dispatch(event('OPTIONS'))
    assert response['statusCode'] == 204 and response['headers']['Access-Control-Allow-Origin'] == 'http://localhost:3000'

def test_backup_merge_replace_rebind_to_new_owner(repo):
    call('POST', body=payload(), owner='old-sub')
    source = call('GET', '/api/msmepetitions/backup', owner='old-sub')[1]['items']
    restore = {'schemaVersion': 1, 'records': source, 'mode': 'merge'}
    assert call('POST', '/api/msmepetitions/backup/restore', body=restore, owner='new-sub')[1] == {'restored': 1, 'skipped': 0}
    assert call('POST', '/api/msmepetitions/backup/restore', body=restore, owner='new-sub')[1]['skipped'] == 1
    source[0]['notes'] = 'Synthetic replacement'
    restore['mode'] = 'replace'
    assert call('POST', '/api/msmepetitions/backup/restore', body=restore, owner='new-sub')[0] == 200
    assert repo.get('new-sub', 'CASE#example')['version'] == 2
    assert repo.get('new-sub', 'CASE#example')['notes'] == 'Synthetic replacement'
    assert repo.get('old-sub', 'CASE#example')['notes'] == ''
    assert call('GET', owner='third-sub')[1]['items'] == []

def test_restore_is_atomic_when_target_changes(repo, monkeypatch):
    _, row = call('POST', body=payload())
    restore = repo.restore
    def racing(owner, records, **kwargs):
        current = repo.get(owner, 'CASE#example')
        repo.put(owner, 'CASE#example', {**current, 'version': current['version'] + 1}, version=current['version'])
        return restore(owner, records, **kwargs)
    monkeypatch.setattr(repo, 'restore', racing)
    _, second = call('POST', body=payload('second'), owner='source')
    assert call('POST', '/api/msmepetitions/backup/restore', body={'mode': 'replace', 'records': [row, second]})[0] == 409
    assert repo.get('owner-a', 'CASE#second') is None

def test_bounds_and_pagination(repo):
    for index in range(27):
        assert call('POST', body=payload('case-' + str(index)))[0] == 201
    page = call('GET')[1]
    assert len(page['items']) == 25 and page['cursor'].startswith('CASE#')
    assert len(call('GET', query={'cursor': page['cursor']})[1]['items']) == 2
    row = page['items'][0]
    assert call('POST', '/api/msmepetitions/backup/restore', body={'mode': 'merge', 'records': [row] * 101})[0] == 422
    huge = {**payload('huge'), 'hearings': [{'id': 'h' + str(i), 'date': '2026-01-01', 'note': 'x' * 4000} for i in range(100)]}
    assert call('POST', body=huge)[0] == 413

def test_template_route_and_iam_parity():
    # SAM lint provides full YAML validation separately; route inventory needs no extra runtime dependency.
    template = (ROOT / 'infrastructure/msmepetitions-template.yaml').read_text()
    routes = set()
    for line in template.splitlines():
        if 'Properties: {RestApiId:' in line:
            path = line.split('Path: ', 1)[1].split(', Method:', 1)[0].strip("'\"")
            method = line.split('Method: ', 1)[1].rstrip('}').strip()
            routes.add(method + ' ' + path)
    from invoice_ledger_common.msmerecoveries import ROUTES as recovery_routes
    assert routes == set(ROUTES) | set(recovery_routes)
    assert 'dynamodb:Scan' not in template
    assert 'dynamodb:ConditionCheckItem' in template
    assert 'dynamodb:TransactWriteItems' not in template
    assert 'USER#*' in template

def test_loopback_composition_preserves_42_invoice_routes(monkeypatch):
    spec = importlib.util.spec_from_file_location('msme_local_test', ROOT / 'backend/local_server.py')
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    workspace = module.Workspace()
    assert len(workspace.routes) == 42 and len(workspace.case_routes) == 7
    # use_stores supplies the independent in-memory workspace during real local requests.
    monkeypatch.setattr(http, 'repository', lambda: workspace.repo)
    server = ThreadingHTTPServer(('127.0.0.1', 0), module.handler_for(workspace))
    thread = Thread(target=server.serve_forever, daemon=True); thread.start()
    try:
        with httpx.Client(base_url=f'http://127.0.0.1:{server.server_port}', headers={'Origin': module.ORIGIN}) as client:
            assert client.post('/api/msmepetitions/cases', json=payload()).status_code == 201
            assert len(client.get('/api/msmepetitions/cases').json()['items']) == 1
            assert client.get('/api/invoices').status_code == 200
    finally:
        server.shutdown(); server.server_close(); thread.join()
