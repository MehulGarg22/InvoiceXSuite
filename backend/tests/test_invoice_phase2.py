import base64
import hashlib
import json
import re
import threading
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer
from pathlib import Path

import httpx
import pytest

from invoice_ledger_common import http_utils as http
from invoice_ledger_common.operations import file_key
from invoice_ledger_common.storage import Conflict, now
from local_server import ORIGIN, Workspace, handler_for
from test_invoice_phase1 import PNG, asset_request, event, invoice, services, token, upload_asset

CONTENT = b"Issuer: Example Office\r\nTo: Example Client\r\nTotal: 25.00\r\n"
PDF = b"%PDF-1.7\nexample bytes for upload"
BOUNDARY = "invoice-ledger-test-boundary"
STAMP = "2026-01-01T00:00:00Z"


@pytest.fixture
def workspace():
    return Workspace()


def call(workspace, method, path, expected, *, data=None, multipart=None, owner="owner-a", query=None):
    request = event(method, path, body=data, claims=token(owner), query=query)
    if multipart is not None:
        request["headers"]["Content-Type"] = f"multipart/form-data; boundary={BOUNDARY}"
        request["body"] = base64.b64encode(multipart).decode()
        request["isBase64Encoded"] = True
    response = http.dispatch(request, workspace.routes)
    assert response["statusCode"] == expected, response
    return json.loads(response["body"]) if response["body"] else None


def document(data=CONTENT, name="original.txt", field="document"):
    return (
        f'--{BOUNDARY}\r\nContent-Disposition: form-data; name="{field}"; filename="{name}"\r\n'
        f'Content-Type: application/octet-stream\r\n\r\n'.encode() + data + f"\r\n--{BOUNDARY}--\r\n".encode()
    )


def file_metadata(file_id, data, mime):
    return {"id": file_id, "size": len(data), "checksum": hashlib.sha256(data).hexdigest(), "mime": mime}


def restore_body(*, invoices=None, assets=None, mode="merge", **collections):
    return {"confirmed": True, "mode": mode, "backup": {
        "createdAt": STAMP, "invoices": invoices or [], "assets": assets or [], **collections,
    }}


def saved_invoice(invoice_id, **branding):
    return {**invoice(invoice_id, **branding), "createdAt": STAMP, "updatedAt": STAMP, "version": 1}


def test_multipart_import_preserves_original_and_is_idempotent(services, workspace):
    _, files = services
    call(workspace, "POST", "/api/invoices", 201, data=invoice("bill"))
    path = "/api/invoices/bill/import/original"
    call(workspace, "POST", path, 404, multipart=document(), owner="owner-b")
    imported = call(workspace, "POST", path, 201, multipart=document())
    assert imported["review"]["issuer"]["name"] == "Example Office"
    assert imported["review"]["total"] == "25.00"
    original = imported["original"]
    assert original["checksum"] == hashlib.sha256(CONTENT).hexdigest()
    assert files.objects[file_key("owner-a", original)] == CONTENT
    assert call(workspace, "POST", path, 201, multipart=document()) == imported
    call(workspace, "POST", path, 409, multipart=document(CONTENT + b"Changed"))
    call(workspace, "POST", "/api/import/file", 422, multipart=document(field="wrong"))
    call(workspace, "POST", "/api/import/file", 422, multipart=b"bad boundary")
    assert call(workspace, "POST", "/api/import/text", 200, data={"text": "Total: 2.00"})["total"] == "2.00"


def test_exports_and_originals_reject_other_tenants_and_keep_raw_bytes(services, workspace):
    repo, files = services
    upload_asset(files, "stamp", "stamp")
    snap = {"stampAssetId": "stamp"}
    call(workspace, "POST", "/api/invoices", 201, data=invoice("bill", **snap))
    call(workspace, "POST", "/api/invoices/bill/revisions", 201,
         data={"id": "rev", "name": "Saved", "snapshot": snap})
    exports = "/api/invoices/bill/exports"
    data = {**file_metadata("export", PDF, "application/pdf"), "filename": "Export", "pageCount": 1,
            "revisionId": "rev"}
    call(workspace, "POST", exports, 404, data=data, owner="owner-b")
    call(workspace, "POST", exports, 404, data={**data, "revisionId": "missing"})
    export = call(workspace, "POST", exports, 201, data=data)["record"]
    call(workspace, "POST", exports + "/export/complete", 422)
    files.write(file_key("owner-a", export), PDF, export)
    assert call(workspace, "POST", exports + "/export/complete", 200)["status"] == "complete"
    assert call(workspace, "GET", exports, 200)["items"][0]["filename"] == "Export.pdf"
    assert call(workspace, "PATCH", exports + "/export", 200, data={"label": "Archive"})["label"] == "Archive"
    assert "exports/bill/export.pdf" in call(workspace, "GET", exports + "/export/download", 200)["url"]
    assert "_uploadExpiresAt" not in call(workspace, "GET", exports, 200)["items"][0]

    originals = "/api/invoices/bill/originals"
    data = {**file_metadata("source", CONTENT, "text/plain"), "filename": "source"}
    original = call(workspace, "POST", originals, 201, data=data)["record"]
    assert original["storageKey"] == "originals/bill/source.txt"
    files.write(file_key("owner-a", original), CONTENT, original)
    call(workspace, "POST", originals + "/source/complete", 200)
    call(workspace, "GET", originals + "/source/download", 404, owner="owner-b")
    call(workspace, "GET", originals + "/source/download", 200)
    call(workspace, "DELETE", originals + "/source", 204)
    assert call(workspace, "GET", originals, 200)["items"] == []
    assert repo.get("owner-a", "ORIGINAL#bill#source")["_deleting"]
    call(workspace, "DELETE", exports + "/export", 204)
    call(workspace, "GET", exports + "/export/download", 404)


def test_backup_restore_is_atomic_and_checks_all_branding_kinds(services, workspace, monkeypatch):
    repo, files = services
    stage_path = "/api/backup/stage"
    restored_assets = []
    for kind in ("logo", "signature", "stamp"):
        info = asset_request(kind, kind)
        data = {
            "schemaVersion": 1, "name": "", **info, "status": "complete",
            "createdAt": STAMP, "storageKey": f"assets/{kind}.png",
        }
        result = call(workspace, "POST", stage_path, 200, data={"asset": info})
        assert result["upload"]["headers"]["If-None-Match"] == "*"
        assert repo.get("owner-a", f"ASSET#{kind}")["_restore"]
        files.write(file_key("owner-a", data), PNG, data)
        restored_assets.append(data)
    call(workspace, "POST", "/api/assets", 409, data=asset_request("logo", "logo"))
    assert call(workspace, "GET", "/api/assets", 200)["items"] == []
    snapshot = {"logoAssetId": "logo", "signatureAssetId": "signature", "stampAssetId": "stamp"}
    target = restore_body(invoices=[saved_invoice("restored", **snapshot)], assets=restored_assets)
    call(workspace, "POST", "/api/backup/restore", 409, data=target, owner="owner-b")
    bad = restore_body(invoices=[saved_invoice("bad", **{**snapshot, "stampAssetId": "signature"})],
                       assets=restored_assets)
    call(workspace, "POST", "/api/backup/restore", 409, data=bad)
    assert repo.get("owner-a", "INVOICE#bad") is None
    assert repo.get("owner-a", "ASSET#logo")["_restore"]

    real_restore = repo.restore
    def fail_transaction(*args, **kwargs):
        raise Conflict("Simulated concurrent write.")
    with monkeypatch.context() as patch:
        patch.setattr(repo, "restore", fail_transaction)
        call(workspace, "POST", "/api/backup/restore", 409, data=target)
    assert repo.restore == real_restore
    assert repo.get("owner-a", "INVOICE#restored") is None
    assert repo.get("owner-a", "ASSET#stamp")["_restore"]

    assert call(workspace, "POST", "/api/backup/restore", 200, data=target)["restored"] == 5
    saved = call(workspace, "GET", "/api/invoices/restored", 200)
    assert all(saved["snapshot"][label] == value for label, value in snapshot.items())
    assert len(call(workspace, "GET", "/api/backup/assets", 200)["items"]) == 3
    assert call(workspace, "POST", "/api/backup/restore", 200, data=target) == {"restored": 0}
    manifest = call(workspace, "GET", "/api/backup/manifest", 200)
    assert manifest["settings"]["version"] == 1
    replacement = restore_body(invoices=[{**saved_invoice("restored", **snapshot), "name": "Restored name"}], mode="replace")
    call(workspace, "POST", "/api/backup/restore", 200, data=replacement)
    assert call(workspace, "GET", "/api/invoices/restored", 200)["version"] == 2


def test_abandoned_upload_cleanup_respects_reservation_and_is_idempotent(services, workspace):
    repo, files = services
    stage = asset_request("abandoned", "logo")
    owner = "owner-a"
    call(workspace, "POST", "/api/backup/stage", 200, data={"asset": stage})
    key = "ASSET#abandoned"
    current = repo.get(owner, key)
    old = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
    repo.put(owner, key, {**current, "createdAt": old}, prior=current)
    files.write(file_key(owner, stage), PNG, stage)
    maintenance = "/api/maintenance/abandoned-uploads"
    assert call(workspace, "POST", maintenance, 200)["removed"] == 0
    repo.put(owner, key, {**repo.get(owner, key), "_uploadExpiresAt": old})
    assert call(workspace, "POST", maintenance, 200, owner="owner-b")["removed"] == 0
    assert call(workspace, "POST", maintenance, 200)["removed"] == 1
    assert call(workspace, "POST", maintenance, 200)["removed"] == 0
    assert file_key(owner, stage) not in files.objects
    assert repo.get(owner, key)["_cleaned"]
    call(workspace, "POST", "/api/backup/stage", 409, data={"asset": stage})


def test_deleted_invoice_is_absent_from_backup_and_can_be_cleaned(services, workspace):
    repo, _ = services
    call(workspace, "POST", "/api/invoices", 201, data=invoice("deleted"))
    call(workspace, "POST", "/api/invoices/deleted/revisions", 201,
         data={"id": "rev", "name": "Snapshot", "snapshot": {}})
    call(workspace, "POST", "/api/maintenance/invoices/deleted", 404)
    call(workspace, "DELETE", "/api/invoices/deleted", 204)
    assert call(workspace, "GET", "/api/backup/revisions", 200)["items"] == []
    call(workspace, "POST", "/api/maintenance/invoices/deleted", 404, owner="owner-b")
    assert call(workspace, "POST", "/api/maintenance/invoices/deleted", 200)["removed"] == 1
    assert repo.get("owner-a", "REVISION#deleted#rev") is None
    assert repo.get("owner-a", "INVOICE#deleted")["_deleted"]


def test_restore_rejects_oversized_transaction_before_writes(services, workspace):
    repo, _ = services
    target = restore_body(invoices=[saved_invoice(f"record-{index}") for index in range(100)])
    call(workspace, "POST", "/api/backup/restore", 413, data=target)
    assert repo.page("owner-a", "INVOICE#")[0] == []
    assert repo.get("owner-a", "SETTINGS") is None


def test_local_loopback_signed_upload_cors_and_rest_v1_isolation(workspace, monkeypatch):
    monkeypatch.setenv("INVOICE_LEDGER_CLIENT_ID", "unused")
    monkeypatch.setenv("INVOICE_LEDGER_ORIGIN", ORIGIN)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler_for(workspace)) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            with httpx.Client(base_url=f"http://127.0.0.1:{server.server_port}", trust_env=False) as client:
                headers = {"Origin": ORIGIN, "X-Invoice-Ledger-Dev-User": "local-a"}
                assert client.get("/api/session", headers=headers).json() == {"owner": "local-a"}
                result = client.post("/api/assets", json=asset_request("logo", "logo"), headers=headers)
                assert result.status_code == 201, result.text
                upload = result.json()["upload"]
                assert client.put(upload["url"], content=PNG, headers=upload["headers"]).status_code == 204
                assert client.put(upload["url"], content=PNG, headers=upload["headers"]).status_code == 409
                assert client.post("/api/assets/logo/complete", headers=headers).status_code == 200
                other = {**headers, "X-Invoice-Ledger-Dev-User": "local-b"}
                assert client.get("/api/assets/logo/download", headers=other).status_code == 404
                download = client.get("/api/assets/logo/download", headers=headers).json()["url"]
                assert client.get(download, headers={"Origin": ORIGIN}).content == PNG
                assert client.get(download.replace("local-a", "local-b")).status_code == 403
                assert client.options("/api/assets", headers=headers).status_code == 204
                assert client.get("/api/session", headers={"Origin": "https://example.test"}).status_code == 403
        finally:
            server.shutdown()
            thread.join(timeout=5)


def test_all_runtime_routes_are_registered_in_the_sam_rest_api(workspace):
    root = Path(__file__).resolve().parents[2]
    template = (root / "infrastructure/template.yaml").read_text(encoding="utf-8")
    events = re.findall(r"      Method: (GET|POST|PUT|PATCH|DELETE)\n\s+Path: '([^']+)'", template)
    assert {f"{verb} {path}" for verb, path in events} == set(workspace.routes)
    assert len(events) == len(workspace.routes) == 42
    assert "AWS::Serverless::HttpApi" not in template and template.count("Type: AWS::Serverless::Api") == 1
    assert "StageName: prod" in template and "CognitoUserPools:" in template
    assert "AWS::Cognito::UserPool" not in template and "dynamodb:Scan" not in template
    assert "DEFAULT_4XX:" in template and "DEFAULT_5XX:" in template
    assert "us-east-1" in template



def test_s3_presigned_urls_use_the_us_east_1_regional_endpoint(monkeypatch):
    from urllib.parse import urlsplit

    from boto3.session import Session

    from invoice_ledger_common import storage

    session = Session(aws_access_key_id="offline-test", aws_secret_access_key="offline-test")
    monkeypatch.setattr(storage.boto3, "client", session.client)
    files = storage.S3Files("invoice-ledger-example")
    url = files.download("users/example/assets/item.png", {"mime": "image/png"})
    assert urlsplit(url).hostname == "invoice-ledger-example.s3.us-east-1.amazonaws.com"
