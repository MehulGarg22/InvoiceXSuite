import hashlib
from datetime import datetime, timedelta, timezone
from io import BytesIO
from zipfile import ZipFile

from docx import Document
from fastapi.testclient import TestClient

from legacy_ddg.importer import docx_text, mapped
from legacy_ddg.main import SCOPE, app_for
from legacy_ddg.storage import Memory, MemoryFiles


def sample_snapshot():
    styles = dict(family="Inter", size=10, weight=400, italic=False, line=1.3, tracking=0, align="left", caps=False)
    return {
        "schemaVersion": 1, "templateVersion": 1, "rendererVersion": 1, "template": "classic",
        "content": {"personal": {"name": "Test Resume"}, "hiddenFields": [], "photoId": None, "links": [], "sections": []},
        "design": {
            "size": "A4", "unit": "pt", "margins": dict(top=40, left=40, bottom=40, right=40),
            "columns": 1, "sidebar": "left", "ratio": 0.3, "pageNumbers": False, "repeatingHeader": False,
            "type": {role: styles for role in ("name", "headline", "heading", "title", "body", "secondary")},
            "colors": {color: "#222222" for color in ("name", "headline", "heading", "body", "secondary", "link", "divider", "accent", "background")},
            "spacing": {name: 3 for name in ("header", "section", "heading", "entry", "paragraph", "bullet", "line", "column")},
            "header": {"align": "left", "contact": "single", "icons": False, "photo": "none"},
            "dateFormat": "short", "divider": True, "bullets": "dot", "datePosition": "below", "entryLayout": "stacked",
        },
    }


def draft():
    return {
        "name": "Test resume", "snapshot": sample_snapshot(), "archived": False, "masterId": None,
        "targetRole": "", "targetCompany": "", "jobDescription": "", "notes": "", "filename": "",
    }


def test_draft_conflict_variant_and_revision():
    with TestClient(app_for(development=True)) as client:
        assert client.post("/api/resumes", json={"id": "master", **draft()}).status_code == 201
        revision = {"id": "initial", "name": "Initial", "notes": "", "snapshot": sample_snapshot()}
        assert client.post("/api/resumes/master/revisions", json=revision).status_code == 201
        assert client.post("/api/resumes/master/revisions", json={**revision, "name": "Different"}).status_code == 409
        created = client.post("/api/resumes/master/duplicate", json={"id": "variant", "name": "Variant", "variant": True})
        assert created.json()["masterId"] == "master"
        changed = {**draft(), "targetRole": "Different"}
        assert client.put("/api/resumes/master", json={"version": 1, "draft": changed}).json()["version"] == 2
        assert client.put("/api/resumes/master", json={"version": 1, "draft": draft()}).status_code == 409
        assert client.get("/api/resumes/variant").json()["targetRole"] == ""
        assert client.delete("/api/resumes/master?cascade=true").status_code == 409


def test_export_uses_exact_bytes_and_rejects_replay():
    with TestClient(app_for(development=True)) as client:
        client.post("/api/resumes", json={"id": "master", **draft()})
        revision = {"id": "initial", "name": "Initial", "notes": "", "snapshot": sample_snapshot()}
        client.post("/api/resumes/master/revisions", json=revision)
        data = b"%PDF-1.7\nexact bytes"
        record = dict(id="pdf", revisionId="initial", filename="../resume.pdf", label="Test", pageCount=1, templateVersion=1,
                      rendererVersion=1, mime="application/pdf", size=len(data), checksum=hashlib.sha256(data).hexdigest())
        base = "/api/resumes/master/exports"
        pending = client.post(base, json=record).json()
        assert pending["record"]["storageKey"] == "exports/master/pdf.pdf"
        url = pending["upload"]["url"]
        assert client.get(base + "/pdf/download").status_code == 409
        assert client.post(base + "/pdf/complete").status_code == 422
        assert client.put(url, content=data[:-1]).status_code == 422
        assert client.put(url, content=data).status_code == 204
        assert client.put(url, content=data).status_code == 409
        assert client.post(base + "/pdf/complete").json()["status"] == "complete"
        assert client.post(base + "/pdf/complete").json()["checksum"] == record["checksum"]
        assert client.post(base, json=record).json()["upload"] is None
        assert client.put(url, content=data).status_code == 409
        assert client.get(client.get(base + "/pdf/download").json()["url"]).content == data
        assert "/" not in client.get(base).json()["items"][0]["filename"]


def test_production_authorizer_rejects_missing_wrong_owner_and_id_token():
    app = app_for(repo=Memory(), files=MemoryFiles(), owner="owner", origins=["https://example.test"])
    valid = {
        "sub": "owner", "scope": SCOPE, "token_use": "access",
        "exp": str(int((datetime.now(timezone.utc) + timedelta(minutes=5)).timestamp())),
    }

    def claims_asgi(claims, application=app):
        async def authorize(scope, receive, send):
            if scope["type"] == "http":
                scope["aws.event"] = {"requestContext": {"authorizer": {"jwt": {"claims": claims}}}}
            await application(scope, receive, send)
        return authorize

    assert TestClient(app).get("/api/resumes").status_code == 401
    assert TestClient(app).get("/api/resumes/master/originals").status_code == 401
    assert TestClient(claims_asgi({**valid, "sub": "other"})).get("/api/resumes/master/originals/source/download").status_code == 403
    assert TestClient(claims_asgi({**valid, "sub": "other"})).get("/api/resumes").status_code == 403
    assert TestClient(claims_asgi({**valid, "scope": "openid"})).get("/api/resumes").status_code == 403
    assert TestClient(claims_asgi({**valid, "token_use": "id"})).get("/api/resumes").status_code == 401
    assert TestClient(claims_asgi({**valid, "exp": "1"})).get("/api/resumes").status_code == 401
    assert TestClient(claims_asgi(valid)).get("/api/resumes").status_code == 200
    repo = Memory()
    files = MemoryFiles()
    workspace = TestClient(app_for(development=True, repo=repo, files=files, owner="owner"))
    assert workspace.post("/api/resumes", json={"id": "saved", **draft()}).status_code == 201
    external_app = app_for(repo=repo, files=files, owner="owner", auth_owner="existing-cognito-sub")
    assert TestClient(claims_asgi(valid, external_app)).get("/api/resumes/saved").status_code == 403
    external = TestClient(claims_asgi({**valid, "sub": "existing-cognito-sub"}, external_app))
    assert external.get("/api/session").json() == {"owner": "owner"}
    assert external.get("/api/resumes/saved").status_code == 200
    assert TestClient(app).get("/docs").status_code == 404
    preflight = TestClient(app).options("/api/resumes", headers={"Origin": "https://example.test", "Access-Control-Request-Method": "PUT"})
    assert preflight.status_code == 200 and preflight.headers["access-control-allow-origin"] == "https://example.test"
    assert TestClient(app).options("/api/resumes", headers={"Origin": "https://wrong.test", "Access-Control-Request-Method": "PUT"}).status_code == 400


def test_import_review_keeps_unknown_text_and_rejects_bad_format():
    document = Document()
    document.add_paragraph("Test Person")
    document.add_paragraph("test@example.org")
    document.add_heading("Experience", level=1)
    document.add_paragraph("Supported operation")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Task"
    table.cell(0, 1).text = "Details"
    buffer = BytesIO()
    document.save(buffer)
    review = mapped(docx_text(buffer.getvalue()))
    assert review["personal"]["email"] == "test@example.org"
    assert "Test Person" in review["unclassified"]
    assert review["sections"][0]["lines"] == ["Supported operation", "Task | Details"]
    client = TestClient(app_for(development=True))
    response = client.post("/api/import/file", files={"document": ("resume.docx", buffer.getvalue())})
    assert response.status_code == 200, response.text
    assert client.post("/api/import/file", files={"document": ("resume.pdf", b"Not a PDF")}).status_code == 422
    assert client.post("/api/import/file", files={"document": ("resume.pdf", b"x" * (2 * 1024 * 1024 + 1))}).status_code == 422
    fake = BytesIO()
    with ZipFile(fake, "w") as archive:
        archive.writestr("word/document.xml", "<!DOCTYPE malicious>")
        archive.writestr("[Content_Types].xml", "")
    assert client.post("/api/import/file", files={"document": ("unsafe.docx", fake.getvalue())}).status_code == 422


def test_originals_preserve_pdf_and_docx_bytes_through_backup_restore():
    client = TestClient(app_for(development=True))
    resume = client.post("/api/resumes", json={"id": "master", **draft()}).json()
    base = "/api/resumes/master/originals"
    doc = Document()
    doc.add_paragraph("Example resume")
    buffer = BytesIO()
    doc.save(buffer)
    originals = []
    files = {}
    for ext, mime, data in (
        ("pdf", "application/pdf", b"%PDF-1.7\noriginal bytes"),
        ("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer.getvalue()),
    ):
        request = dict(id=ext, filename=f"../Source.{ext}", mime=mime, size=len(data), checksum=hashlib.sha256(data).hexdigest())
        pending = client.post(base, json=request).json()
        assert pending["record"]["storageKey"] == f"originals/master/{ext}.{ext}"
        assert client.post("/api/resumes/missing/originals", json=request).status_code == 404
        assert client.post(base, json={**request, "checksum": "0" * 64}).status_code == 409
        url = pending["upload"]["url"]
        route = base + "/" + ext
        assert client.get(route + "/download").status_code == 409
        assert client.put(url, content=data[:-1]).status_code == 422
        assert client.put(url, content=data).status_code == 204
        response = client.post(route + "/complete")
        assert response.status_code == 200, response.text
        originals.append(response.json())
        files[ext] = data
        assert "/" not in response.json()["filename"]
        assert client.post(base, json=request).json()["upload"] is None
        assert client.get(client.get(route + "/download").json()["url"]).content == data

    target = TestClient(app_for(development=True))
    for record in originals:
        upload = target.post("/api/backup/stage", json={
            key: record[key] for key in ("id", "size", "mime", "checksum", "resumeId", "kind")
        }).json()["upload"]
        assert target.put(upload["url"], content=files[record["id"]]).status_code == 204
    backup = {**client.get("/api/backup/manifest").json(), "resumes": [resume], "originals": originals,
              "revisions": [], "exports": [], "assets": [], "presets": []}
    assert len(client.get("/api/backup/originals").json()["items"]) == 2
    response = target.post("/api/backup/restore", json={"mode": "merge", "backup": backup, "confirmed": True})
    assert response.status_code == 200, response.text
    assert len(target.get(base).json()["items"]) == 2
    assert target.get(target.get(base + "/docx/download").json()["url"]).content == files["docx"]
    assert target.delete(base + "/pdf").status_code == 204
    assert target.get(base + "/pdf/download").status_code == 404
    assert target.delete("/api/resumes/master").status_code == 409
    assert target.delete("/api/resumes/master?cascade=true").status_code == 204
    assert target.get(base + "/docx/download").status_code == 404


def test_backup_merges_or_replaces_using_target_identity():
    client = TestClient(app_for(development=True))
    first = client.post("/api/resumes", json={"id": "master", **draft()}).json()
    changed = {**first, "name": "Imported name"}
    backup = {"version": 1, "createdAt": first["createdAt"], "resumes": [changed], "revisions": [],
              "assets": [], "exports": [], "presets": [], "settings": {"theme": "light", "layout": "list"}}
    assert client.post("/api/backup/restore", json={"mode": "merge", "backup": backup, "confirmed": False}).status_code == 422
    assert client.post("/api/backup/restore", json={"mode": "merge", "backup": backup, "confirmed": True}).status_code == 200
    assert client.get("/api/resumes/master").json()["name"] == first["name"]
    assert client.post("/api/backup/restore", json={"mode": "replace", "backup": backup, "confirmed": True}).status_code == 200
    restored = client.get("/api/resumes/master").json()
    assert restored["name"] == "Imported name" and restored["version"] == 2


def test_dynamo_memory_prefix_pagination_and_ownership():
    repo = Memory()
    for index in range(30):
        repo.put("owner", f"RESUME#{index:02}", {"index": index}, create=True)
    repo.put("owner2", "RESUME#00", {"index": 99}, create=True)
    first, cursor = repo.page("owner", "RESUME#", size=25)
    second, end = repo.page("owner", "RESUME#", cursor)
    assert first + second == [{"index": index} for index in range(30)]
    assert end is None and repo.get("owner2", "RESUME#00") == {"index": 99}
