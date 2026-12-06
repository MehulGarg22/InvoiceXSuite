import base64
import json
from urllib.parse import urlsplit

import httpx
import pytest

import test_ddg as original
from test_lambdas_batch1 import event, load_domain, owner_environment, stores
from ddg_common import http_utils as http
from ddg_common.operations import file_key, file_record_key
from ddg_common.storage import Conflict, MissingFile


class DomainClient:
    def __init__(self, repo, files):
        self.repo, self.files = repo, files
        self.domains = [load_domain(name) for name in (
            "session", "resumes", "presets-settings", "revisions", "exports",
            "originals", "assets", "import", "backup-maintenance",
        )]
        self.visited = set()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def request(self, method, url, json=None, content=None, files=None):
        path = urlsplit(url).path
        if path.startswith("/api/development/files/"):
            key = path.removeprefix("/api/development/files/")
            record = next((r for (owner, _), value in self.repo.data.items()
                           if owner == "workspace" for r in [__import__("json").loads(value)]
                           if r.get("mime") and key == file_key(owner, r)), None)
            try:
                if record is None:
                    return httpx.Response(404)
                if method == "PUT":
                    if record.get("status") == "complete":
                        raise Conflict("Completed files are immutable.")
                    self.files.write(key, content, record)
                    return httpx.Response(204)
                return httpx.Response(200, content=self.files.objects[key])
            except Conflict:
                return httpx.Response(409)
            except MissingFile:
                return httpx.Response(422)
        raw = event(method, path, json)
        raw["rawQueryString"] = urlsplit(url).query
        if files:
            name, data = files["document"][:2]
            boundary = "ddg-test-boundary"
            raw["headers"]["content-type"] = "multipart/form-data; boundary=" + boundary
            body = (f'--{boundary}\r\nContent-Disposition: form-data; name="document"; filename="{name}"\r\n'
                    'Content-Type: application/octet-stream\r\n\r\n').encode() + data + f"\r\n--{boundary}--\r\n".encode()
            raw.update(body=base64.b64encode(body).decode(), isBase64Encoded=True)
        for domain in self.domains:
            try:
                matched, _, _ = http.match_route(raw, domain.ROUTES)
            except http.HttpError:
                continue
            result = domain.lambda_handler(raw, None)
            self.visited.add(next(k for k, (handler, _) in domain.ROUTES.items() if handler is matched))
            return httpx.Response(result["statusCode"], content=result["body"], headers=result["headers"])
        return httpx.Response(404)

    def get(self, url, **kwargs):
        return self.request("GET", url, **kwargs)

    def post(self, url, **kwargs):
        return self.request("POST", url, **kwargs)

    def put(self, url, **kwargs):
        return self.request("PUT", url, **kwargs)

    def delete(self, url, **kwargs):
        return self.request("DELETE", url, **kwargs)


@pytest.mark.parametrize("scenario", [
    original.test_draft_conflict_variant_and_revision,
    original.test_export_uses_exact_bytes_and_rejects_replay,
    original.test_import_review_keeps_unknown_text_and_rejects_bad_format,
    original.test_originals_preserve_pdf_and_docx_bytes_through_backup_restore,
    original.test_backup_merges_or_replaces_using_target_identity,
])
def test_existing_workflows_against_python_domain_handlers(stores, monkeypatch, scenario):
    from ddg_common.storage import Memory, MemoryFiles
    def client(_app):
        repo, files = Memory(), MemoryFiles()
        delegate = DomainClient(repo, files)
        class ScopedClient:
            def __enter__(self):
                return self
            def __exit__(self, *args):
                pass
            def __getattr__(self, method):
                def call(*args, **kwargs):
                    monkeypatch.setattr(http, "repository", lambda: repo)
                    monkeypatch.setattr(http, "file_store", lambda: files)
                    return getattr(delegate, method)(*args, **kwargs)
                return call
        return ScopedClient()
    monkeypatch.setattr(original, "TestClient", client)
    scenario()


def test_remaining_route_operations_and_immutable_files(stores):
    import hashlib
    client = DomainClient(*stores)
    root = "/api/resumes/r"
    assert client.post("/api/resumes", json={"id": "r", **original.draft()}).status_code == 201
    revision = {"id": "v", "name": "Saved", "notes": "", "snapshot": original.sample_snapshot()}
    assert client.post(root + "/revisions", json=revision).status_code == 201
    assert client.get(root + "/revisions").json()["items"][0]["id"] == "v"
    assert client.get(root + "/revisions/v").json()["name"] == "Saved"
    assert client.post(root + "/revisions/v/restore?version=1").json()["version"] == 2
    assert client.post(root + "/revisions/v/restore?version=1").status_code == 409
    assert client.post(root + "/revisions/v/restore?version=0").status_code == 422
    data = b"%PDF-1.7 exact"
    metadata = dict(id="e", revisionId="v", filename="resume.pdf", label="", pageCount=1,
                    templateVersion=1, rendererVersion=1, mime="application/pdf", size=len(data),
                    checksum=hashlib.sha256(data).hexdigest())
    exports = root + "/exports"
    upload = client.post(exports, json=metadata).json()["upload"]
    assert client.put(upload["url"], content=data).status_code == 204
    assert client.post(exports + "/e/complete").status_code == 200
    result = client.request("PATCH", exports + "/e", json={"label": "Renamed"})
    assert result.status_code == 200 and result.json()["label"] == "Renamed"
    assert client.delete(exports + "/e").status_code == 204
    assert client.delete(exports + "/e").status_code == 204
    photo = b"\x89PNG\r\n\x1a\nimage"
    info = dict(id="photo", size=len(photo), mime="image/png", checksum=hashlib.sha256(photo).hexdigest())
    upload = client.post("/api/assets", json=info).json()["upload"]
    assert client.post("/api/assets/photo/complete").status_code == 422
    assert client.put(upload["url"], content=photo).status_code == 204
    assert client.post("/api/assets/photo/complete").status_code == 200
    assert client.get("/api/assets").json()["items"][0]["status"] == "complete"
    download = client.get("/api/assets/photo/download").json()["url"]
    assert client.get(download).content == photo
    assert client.delete("/api/assets/photo").status_code == 409
    assert client.post("/api/assets", json={**info, "id": "pending"}).status_code == 200
    assert client.delete("/api/assets/pending").status_code == 204
    assert client.post("/api/import/text", json={"text": "example@example.test"}).status_code == 200
    assert client.post("/api/maintenance/abandoned-uploads").json() == {"removed": 0}
    assert client.get("/api/backup/unknown").status_code == 422


@pytest.mark.parametrize("name", ["revisions", "exports", "originals", "assets", "import", "backup-maintenance"])
def test_all_new_route_boundaries_reject_missing_authorization(stores, name):
    domain = load_domain(name)
    for route in domain.ROUTES:
        method, path = route.split(" ", 1)
        raw = event(method, path)
        raw["requestContext"].pop("authorizer")
        response = domain.lambda_handler(raw, None)
        assert response["statusCode"] == 401
        assert response["headers"]["Cache-Control"] == "no-store"


def test_shared_restore_is_atomic_when_an_immutable_revision_collides(stores):
    client = DomainClient(*stores)
    resume = client.post("/api/resumes", json={"id": "r", **original.draft()}).json()
    revision = {"id": "v", "name": "Saved", "notes": "", "snapshot": original.sample_snapshot()}
    saved = client.post("/api/resumes/r/revisions", json=revision).json()
    backup = {**client.get("/api/backup/manifest").json(), "resumes": [{**resume, "name": "Changed"}],
              "revisions": [{**saved, "name": "Collision"}], "exports": [], "originals": [],
              "assets": [], "presets": []}
    assert client.post("/api/backup/restore", json={"mode": "replace", "confirmed": True, "backup": backup}).status_code == 409
    assert client.get("/api/resumes/r").json() == resume
