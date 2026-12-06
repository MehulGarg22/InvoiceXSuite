import importlib.util
from pathlib import Path

import pytest
from pydantic import ValidationError

from legacy_ddg import models as legacy_models
from ddg_common import models
from test_ddg import draft

BACKEND = Path(__file__).resolve().parent / "legacy_runtime"


def test_model_contract_matches_the_live_portal():
    for name, legacy in vars(legacy_models).items():
        if isinstance(legacy, type) and issubclass(legacy, legacy_models.Model):
            assert getattr(models, name).model_json_schema() == legacy.model_json_schema()
    assert models.serialize(models.Draft.model_validate(draft())) == draft()
    with pytest.raises(ValidationError):
        models.Draft.model_validate({**draft(), "notes": "x" * 4001})


def test_storage_conditions_atomic_restore_and_size_limit():
    from ddg_common.storage import Conflict, MAX_ITEM, Memory, TooLarge

    repo = Memory()
    original = {"version": 1}
    repo.put("workspace", "RESUME#r", original, create=True)
    with pytest.raises(Conflict):
        repo.put("workspace", "RESUME#r", {"version": 9}, version=8)
    with pytest.raises(Conflict):
        repo.restore("workspace", [("SETTINGS", {}, None), ("RESUME#r", {}, None)])
    assert repo.get("workspace", "SETTINGS") is None
    assert repo.get("workspace", "RESUME#r") == original
    assert repo.get("another", "RESUME#r") is None
    with pytest.raises(TooLarge):
        repo.put("workspace", "RESUME#large", {"text": "x" * MAX_ITEM})


def test_storage_signs_create_only_writes_and_checks_sha256(monkeypatch):
    import hashlib
    from unittest.mock import Mock
    from ddg_common import storage

    client = Mock()
    monkeypatch.setattr(storage.boto3, "client", lambda *args, **kwargs: client)
    key = "users/workspace/exports/r/e.pdf"
    data = b"%PDF-example"
    record = {"size": len(data), "checksum": hashlib.sha256(data).hexdigest(), "mime": "application/pdf"}
    files = storage.S3Files("test-bucket")
    signed = files.upload(key, record)
    params = client.generate_presigned_url.call_args.kwargs["Params"]
    assert params["IfNoneMatch"] == signed["headers"]["If-None-Match"] == "*"
    assert params["ChecksumSHA256"] == signed["headers"]["x-amz-checksum-sha256"] == storage.checksum64(record["checksum"])
    assert (params["ContentLength"], params["Key"]) == (len(data), key)
    client.head_object.return_value = {"ContentLength": len(data), "ContentType": record["mime"], "ChecksumSHA256": "wrong"}
    with pytest.raises(storage.MissingFile):
        files.verify(key, record)
    memory = storage.MemoryFiles()
    memory.write(key, data, record)
    memory.verify(key, record)
    with pytest.raises(storage.Conflict):
        memory.write(key, data, record)


def test_shared_importer_runs_its_own_bounded_worker(monkeypatch):
    from io import BytesIO
    import subprocess
    from docx import Document
    from ddg_common import importer

    buf = BytesIO()
    doc = Document()
    doc.add_paragraph("Contact: example@example.test")
    doc.save(buf)
    assert importer.file_review(buf.getvalue())["personal"]["email"] == "example@example.test"
    with pytest.raises(ValueError, match="2 MiB"):
        importer.file_review(b"x" * (importer.MAX_IMPORT + 1))

    def timeout(args, **kwargs):
        assert args[-1] == "ddg_common.importer" and kwargs["timeout"] == importer.TIMEOUT
        raise subprocess.TimeoutExpired(args, importer.TIMEOUT)

    monkeypatch.setattr(importer.subprocess, "run", timeout)
    with pytest.raises(ValueError, match="timed out"):
        importer.file_review(b"%PDF-test")


@pytest.fixture
def owner_environment(monkeypatch):
    for key, value in {"DDG_OWNER_SUB": "workspace", "DDG_AUTH_OWNER_SUB": "sign-in-owner",
                       "DDG_CLIENT_ID": "test-client", "DDG_ORIGIN": "https://app.example.test"}.items():
        monkeypatch.setenv(key, value)


def event(method="GET", path="/api/session", body=None):
    import json
    import time
    return {
        "version": "2.0", "rawPath": path,
        "requestContext": {"http": {"method": method}, "authorizer": {"jwt": {"claims": {
            "sub": "sign-in-owner", "token_use": "access", "client_id": "test-client",
            "exp": str(int(time.time()) + 300), "scope": "aws.cognito.signin.user.admin",
        }}}},
        "headers": {"origin": "https://app.example.test"},
        "body": None if body is None else json.dumps(body), "isBase64Encoded": False,
    }


def test_authorizer_maps_srp_access_token_to_original_workspace(owner_environment):
    from ddg_common.auth import require_owner
    assert require_owner(event()) == "workspace"


@pytest.mark.parametrize(("claim", "value", "status"), [
    ("exp", "invalid", 401), ("exp", 0, 401), ("token_use", "id", 401),
    ("client_id", "wrong", 401), ("sub", "other", 403), ("sub", None, 403),
])
def test_authorizer_rejects_invalid_claims(owner_environment, claim, value, status):
    from ddg_common.auth import AuthError, require_owner
    request = event()
    request["requestContext"]["authorizer"]["jwt"]["claims"][claim] = value
    with pytest.raises(AuthError) as exc:
        require_owner(request)
    assert exc.value.status == status


def test_authorizer_fails_closed_without_workspace_binding(owner_environment, monkeypatch):
    from ddg_common.auth import AuthError, require_owner
    monkeypatch.delenv("DDG_AUTH_OWNER_SUB")
    with pytest.raises(AuthError) as exc:
        require_owner(event())
    assert exc.value.status == 403


def test_http_event_decodes_bodies_routes_and_scopes_cors(owner_environment):
    import base64
    import json
    from ddg_common.http_utils import dispatch

    def update(request):
        settings = request.body(models.Settings)
        return [request.owner, request.path["id"], request.flag("cascade"), settings.theme]

    routes = {"PUT /api/test/{id}": (update, 200)}
    request = event("PUT", "/api/test/r")
    request.update(body=base64.b64encode(b'{"theme":"light"}').decode(), isBase64Encoded=True,
                   rawQueryString="cascade=false&cascade=true")
    result = dispatch(request, routes)
    assert result["statusCode"] == 200
    assert json.loads(result["body"]) == ["workspace", "r", True, "light"]
    assert result["headers"]["Access-Control-Allow-Origin"] == "https://app.example.test"
    request.update(rawPath="/stage/api/test/r", routeKey="PUT /api/test/{id}", pathParameters={"id": "r"})
    request["headers"] = {"Origin": "https://other.example.test"}
    result = dispatch(request, routes)
    assert result["statusCode"] == 200 and "Access-Control-Allow-Origin" not in result["headers"]
    request["body"] = "!"
    result = dispatch(request, routes)
    assert result["statusCode"] == 422 and json.loads(result["body"])["fields"][0]["path"] == ["body"]


def test_http_errors_protect_all_responses(owner_environment):
    import json
    from ddg_common.http_utils import MAX_BODY, dispatch
    from ddg_common.storage import MissingFile

    def missing(request):
        raise MissingFile("Incomplete upload.")

    routes = {"GET /api/session": (missing, 200)}
    for request, status in [(event(), 422), ({**event(), "requestContext": {}}, 401),
                            (event("GET", "/absent"), 404), ({**event(), "body": "x" * (MAX_BODY + 1)}, 413)]:
        result = dispatch(request, routes)
        assert result["statusCode"] == status and json.loads(result["body"])["detail"]
        assert result["headers"]["Cache-Control"] == "no-store"
        assert result["headers"]["X-Content-Type-Options"] == "nosniff"


def load_domain(name):
    path = BACKEND / "lambdas" / ("ddg-" + name) / "lambda_function.py"
    spec = importlib.util.spec_from_file_location("ddg_test_" + name.replace("-", "_"), path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def invoke(domain, method, path, body=None, query=""):
    import json
    raw = event(method, path, body)
    raw["rawQueryString"] = query
    result = domain.lambda_handler(raw, None)
    return result["statusCode"], json.loads(result["body"]) if result["body"] else None


def test_session_handler_uses_only_gateway_claims(owner_environment):
    domain = load_domain("session")
    assert invoke(domain, "GET", "/api/session") == (200, {"owner": "workspace"})
    request = event()
    request.update(headers={"authorization": "Bearer unverified"}, queryStringParameters={"email": "owner"})
    del request["requestContext"]["authorizer"]
    assert domain.lambda_handler(request, None)["statusCode"] == 401


@pytest.fixture
def stores(owner_environment, monkeypatch):
    from ddg_common import http_utils as http
    from ddg_common.storage import Memory, MemoryFiles
    repo, files = Memory(), MemoryFiles()
    monkeypatch.setattr(http, "repository", lambda: repo)
    monkeypatch.setattr(http, "file_store", lambda: files)
    return repo, files


def test_resume_crud_and_master_variant_isolation(stores):
    domain = load_domain("resumes")
    root = "/api/resumes"
    request = {"id": "master", **draft()}
    status, saved = invoke(domain, "POST", root, request)
    assert status == 201 and saved["version"] == 1
    assert invoke(domain, "POST", root, request) == (201, saved)
    assert invoke(domain, "POST", root, {**request, "name": "different"})[0] == 409
    assert invoke(domain, "GET", root + "/master") == (200, saved)
    status, variant = invoke(domain, "POST", root + "/master/duplicate", {"id": "v", "name": "Variant", "variant": True})
    assert status == 201 and variant["masterId"] == "master"
    patch = {"version": 1, "draft": {**draft(), "notes": "update"}}
    assert invoke(domain, "PUT", root + "/master", patch)[1]["version"] == 2
    assert invoke(domain, "PUT", root + "/master", patch)[0] == 409
    assert invoke(domain, "PUT", root + "/v", patch)[0] == 409
    assert invoke(domain, "GET", root + "/v")[1]["notes"] == ""
    assert invoke(domain, "DELETE", root + "/master", query="cascade=true")[0] == 409
    assert invoke(domain, "DELETE", root + "/v") == (204, None)
    assert invoke(domain, "DELETE", root + "/master") == (204, None)
    assert invoke(domain, "DELETE", root + "/master") == (204, None)
    assert invoke(domain, "GET", root + "/master")[0] == 404


def test_resume_copy_sections_checks_both_versions_and_preserves_order(stores):
    domain = load_domain("resumes")
    root = "/api/resumes"
    for name, titles in [("source", ["same", "added"]), ("target", ["keep", "same"])]:
        doc = draft()
        doc["snapshot"]["content"]["sections"] = [
            dict(id=title, title=name + title, kind="summary", hidden=False, column="main",
                 breakBefore=False, mode="inline", design={}, entries=[]) for title in titles
        ]
        assert invoke(domain, "POST", root, {"id": name, **doc})[0] == 201
    path = root + "/target/copy-sections"
    body = {"version": 1, "sourceId": "source", "sourceVersion": 1, "sectionIds": ["same", "added"]}
    assert invoke(domain, "POST", path, {**body, "sourceVersion": 2})[0] == 409
    status, result = invoke(domain, "POST", path, body)
    assert status == 200 and result["version"] == 2
    assert [s["title"] for s in result["snapshot"]["content"]["sections"]] == ["targetkeep", "sourcesame", "sourceadded"]
    assert invoke(domain, "POST", path, body)[0] == 409


def test_resume_validation_photo_and_owner_pagination(stores):
    domain = load_domain("resumes")
    repo, _ = stores
    path = "/api/resumes"
    data = {"id": "sample", **draft()}
    data["snapshot"]["content"]["photoId"] = "photo"
    assert invoke(domain, "POST", path, data)[0] == 404
    repo.put("workspace", "ASSET#photo", {"status": "pending"})
    assert invoke(domain, "POST", path, data)[0] == 409
    repo.put("workspace", "ASSET#photo", {"status": "complete"})
    code, sample = invoke(domain, "POST", path, data)
    assert code == 201
    for i in range(25):
        repo.put("workspace", f"RESUME#{i:02}", {**sample, "id": str(i)})
    repo.put("another", "RESUME#private", {**sample, "id": "private"})
    code, first = invoke(domain, "GET", path)
    assert code == 200 and len(first["items"]) == 25 and first["cursor"] == "RESUME#24"
    assert invoke(domain, "GET", path, query="cursor=RESUME%2324") == (200, {"items": [sample], "cursor": None})
    assert invoke(domain, "GET", path, query="cursor=ASSET%23x")[0] == 422
    assert invoke(domain, "GET", path + "/%23x")[0] == 422
    code, error = invoke(domain, "PUT", path + "/sample", {"version": 0, "draft": draft()})
    assert code == 422 and error["detail"] == "Invalid request."
    assert error["fields"][0] == {"path": ["body", "version"], "message": "greater_than_equal"}


def test_resume_cascade_retries_incomplete_file_deletion(stores, monkeypatch):
    domain = load_domain("resumes")
    repo, files = stores
    path = "/api/resumes/r"
    assert invoke(domain, "POST", "/api/resumes", {"id": "r", **draft()})[0] == 201
    original = {"id": "o", "resumeId": "r", "kind": "original",
                "mime": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}
    repo.put("workspace", "ORIGINAL#r#o", original)
    repo.put("workspace", "EXPORT#r#e", {"id": "e", "resumeId": "r"})
    repo.put("workspace", "REVISION#r#v", {"id": "v"})
    pdf, doc = "users/workspace/exports/r/e.pdf", "users/workspace/originals/r/o.docx"
    files.objects.update({pdf: b"pdf", doc: b"docx", "users/another/exports/r/e.pdf": b"other"})
    assert invoke(domain, "DELETE", path)[0] == 409
    assert invoke(domain, "DELETE", path, query="cascade=maybe")[0] == 422
    original_delete = files.delete
    def interrupt(key):
        raise RuntimeError("simulated temporary storage outage")
    monkeypatch.setattr(files, "delete", interrupt)
    assert invoke(domain, "DELETE", path, query="cascade=1")[0] == 500
    assert repo.get("workspace", "EXPORT#r#e")["_deleting"] and repo.get("workspace", "RESUME#r")
    monkeypatch.setattr(files, "delete", original_delete)
    assert invoke(domain, "DELETE", path, query="cascade=1") == (204, None)
    assert not repo.data and files.objects == {"users/another/exports/r/e.pdf": b"other"}


def test_presets_and_settings_are_scoped_to_workspace(stores):
    domain = load_domain("presets-settings")
    repo, _ = stores
    repo.put("another", "SETTINGS", {"theme": "light", "layout": "list"})
    assert invoke(domain, "GET", "/api/settings") == (200, {"theme": "system", "layout": "grid"})
    settings = {"theme": "dark", "layout": "list"}
    assert invoke(domain, "PUT", "/api/settings", settings) == (200, settings)
    assert invoke(domain, "GET", "/api/settings") == (200, settings)
    assert invoke(domain, "PUT", "/api/settings", {"theme": "invalid"})[0] == 422
    assert repo.get("another", "SETTINGS")["theme"] == "light"
    design = draft()["snapshot"]["design"]
    code, preset = invoke(domain, "POST", "/api/presets", {"name": "Design A", "template": "classic", "design": design})
    assert code == 201 and preset["sectionRules"] == [] and preset["design"] == design
    repo.put("another", "PRESET#other", {**preset, "id": "other"})
    assert invoke(domain, "GET", "/api/presets") == (200, {"items": [preset], "cursor": None})
    path = "/api/presets/" + preset["id"]
    assert invoke(domain, "DELETE", path) == (204, None)
    assert invoke(domain, "DELETE", path)[0] == 404
    assert repo.get("another", "PRESET#other")


def test_named_route_tables_match_the_live_api():
    from legacy_ddg.main import app_for
    routes = {}
    for name in ("session", "resumes", "presets-settings"):
        routes.update(load_domain(name).ROUTES)
    app = app_for(development=True)
    covered = {f"{method} {route.path}": route.status_code or 200 for route in app.routes
               if route.path in {key.split(" ", 1)[1] for key in routes}
               for method in route.methods}
    assert {key: status for key, (_, status) in routes.items()} == covered
    assert len(covered) == 13


def test_dynamo_uses_workspace_query_conditions_and_one_restore_transaction(monkeypatch):
    from unittest.mock import Mock
    from ddg_common import storage

    client = Mock()
    monkeypatch.setattr(storage.boto3, "client", lambda service: client)
    repo = storage.Dynamo("test-table")
    client.query.return_value = {"Items": [], "LastEvaluatedKey": {"SK": {"S": "RESUME#2"}}}
    assert repo.page("workspace", "RESUME#", "RESUME#1") == ([], "RESUME#2")
    params = client.query.call_args.kwargs
    assert params["KeyConditionExpression"] == "PK = :owner AND begins_with(SK, :prefix)"
    assert params["ExpressionAttributeValues"] == {":owner": {"S": "USER#workspace"}, ":prefix": {"S": "RESUME#"}}
    assert params["ExclusiveStartKey"] == storage.key_for("workspace", "RESUME#1")
    repo.put("workspace", "RESUME#r", {"version": 2}, version=1)
    assert client.put_item.call_args.kwargs["ExpressionAttributeValues"] == {":version": {"N": "1"}}
    repo.restore("workspace", [("RESUME#r", {"version": 3}, {"version": 2}), ("SETTINGS", {}, None)])
    entries = client.transact_write_items.call_args.kwargs["TransactItems"]
    assert len(entries) == 2
    assert [entry["Put"]["ConditionExpression"] for entry in entries] == ["#data = :prior", "attribute_not_exists(SK)"]
    assert all(entry["Put"]["Item"]["PK"] == {"S": "USER#workspace"} for entry in entries)
    client.scan.assert_not_called()


def test_new_handlers_import_independently_of_the_live_web_framework():
    import subprocess
    import sys

    check = """
import runpy, sys
from pathlib import Path
for folder in ('ddg-session', 'ddg-resumes', 'ddg-presets-settings', 'ddg-revisions', 'ddg-exports', 'ddg-originals', 'ddg-assets', 'ddg-import', 'ddg-backup-maintenance'):
    entry = runpy.run_path(str(Path('lambdas') / folder / 'lambda_function.py'))
    assert callable(entry['lambda_handler'])
assert {'legacy_ddg', 'ddg', 'fastapi', 'mangum', 'starlette', 'uvicorn'}.isdisjoint(sys.modules)
"""
    subprocess.run([sys.executable, "-c", check], cwd=BACKEND, check=True, timeout=30)


def test_localhost_cors_is_only_a_development_default():
    from fastapi.testclient import TestClient
    from legacy_ddg.main import app_for
    from legacy_ddg.storage import Memory, MemoryFiles

    headers = {"Origin": "http://localhost:3000", "Access-Control-Request-Method": "PUT"}
    dev = TestClient(app_for(development=True)).options("/api/settings", headers=headers)
    assert dev.status_code == 200 and dev.headers["Access-Control-Allow-Origin"] == headers["Origin"]
    prod = TestClient(app_for(repo=Memory(), files=MemoryFiles())).options("/api/settings", headers=headers)
    assert "Access-Control-Allow-Origin" not in prod.headers
