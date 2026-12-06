import threading
from http.server import ThreadingHTTPServer

import httpx
import pytest

from legacy_runtime.local_server import Workspace, handler_for
from ddg_common import http_utils as http
from test_ddg import draft


@pytest.fixture
def client(monkeypatch):
    workspace = Workspace()
    monkeypatch.setattr(http, "repository", lambda: workspace.repo)
    monkeypatch.setattr(http, "file_store", lambda: workspace.files)
    for key, value in {"DDG_OWNER_SUB": "ddg-development", "DDG_AUTH_OWNER_SUB": "ddg-development",
                       "DDG_CLIENT_ID": "ddg-local", "DDG_ORIGIN": "http://localhost:3000"}.items():
        monkeypatch.setenv(key, value)
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler_for(workspace))
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    with httpx.Client(base_url=f"http://127.0.0.1:{server.server_port}") as client:
        yield client
    server.shutdown()
    server.server_close()
    thread.join()


def test_local_router_validation_cors_and_revision_roundtrip(client):
    assert client.get("/api/session").json() == {"owner": "ddg-development"}
    saved = client.post("/api/resumes", json={"id": "r", **draft()})
    assert saved.status_code == 201
    assert client.get("/api/resumes/r").json() == saved.json()
    assert client.put("/api/resumes/r", json={"version": 0, "draft": draft()}).status_code == 422
    assert client.post("/api/resumes", content=b"{").status_code == 422
    assert client.get("/api/absent").status_code == 404
    assert client.get("/api/session", headers={"Origin": "https://evil.example"}).status_code == 403
    response = client.options("/api/settings", headers={"Origin": "http://localhost:3000"})
    assert response.status_code == 204
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert "access-control-allow-origin" not in client.options("/api/settings", headers={"Origin": "https://evil.example"}).headers


def test_local_router_original_upload_and_exact_download(client):
    import hashlib
    client.post("/api/resumes", json={"id": "r", **draft()})
    data = b"%PDF-1.7 test exact bytes"
    base = "/api/resumes/r/originals"
    pending = client.post(base, json={"id": "f", "filename": "source.pdf", "mime": "application/pdf",
                                     "size": len(data), "checksum": hashlib.sha256(data).hexdigest()})
    assert pending.status_code == 200
    upload = pending.json()["upload"]
    assert client.put(upload["url"], content=data).status_code == 204
    assert client.post(base + "/f/complete").status_code == 200
    assert client.put(upload["url"], content=data).status_code == 409
    url = client.get(base + "/f/download").json()["url"]
    assert client.get(url).content == data
    assert client.get(url.replace("ddg-development", "other-owner")).status_code == 404
