import base64
import hashlib
import io
import json
import time
from datetime import datetime, timezone
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

import pytest
from pydantic import ValidationError

from invoice_ledger_common import http_utils as http
from invoice_ledger_common.auth import require_owner
from invoice_ledger_common.importer import MAX_IMPORT, file_review, mapped
from invoice_ledger_common.models import Backup, InvoiceSnapshot, serialize
from invoice_ledger_common.operations import file_key, file_record_key, filename
from invoice_ledger_common.storage import Conflict, Memory, MemoryFiles, MissingFile, S3Files, TooLarge, key_for, packed

LAMBDA_DIR = Path(__file__).resolve().parents[1] / "lambdas"
PNG = b"\x89PNG\r\n\x1a\n" + b"generic test payload"
ORIGIN = "http://localhost:3000"
CLIENT = "test-client"


@pytest.fixture
def services(monkeypatch):
    repo, files = Memory(), MemoryFiles()
    monkeypatch.setenv("INVOICE_LEDGER_CLIENT_ID", CLIENT)
    monkeypatch.setenv("INVOICE_LEDGER_ORIGIN", ORIGIN)
    monkeypatch.setattr(http, "repository", lambda: repo)
    monkeypatch.setattr(http, "file_store", lambda: files)
    return repo, files


def token(sub="owner-a", **extra):
    return {"sub": sub, "token_use": "id", "aud": CLIENT, "exp": str(int(time.time()) + 300), **extra}


def event(method, path, *, body=None, query=None, claims=None, origin=ORIGIN, resource=None):
    return {
        "httpMethod": method, "path": path, "resource": resource, "pathParameters": None,
        "queryStringParameters": query, "headers": {"Origin": origin},
        "requestContext": {"authorizer": {"claims": token() if claims is None else claims}},
        "body": json.dumps(body) if body is not None else None, "isBase64Encoded": False,
    }


def invoke(domain, method, path, expected, **options):
    spec = spec_from_file_location(domain, LAMBDA_DIR / f"invoice-ledger-{domain}" / "lambda_function.py")
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    result = module.lambda_handler(event(method, path, **options), None)
    assert result["statusCode"] == expected, result
    assert result["headers"]["Cache-Control"] == "no-store"
    assert result["headers"]["X-Content-Type-Options"] == "nosniff"
    return json.loads(result["body"]) if result["body"] else None


def asset_request(asset_id, kind):
    return {"id": asset_id, "kind": kind, "size": len(PNG), "mime": "image/png",
            "checksum": hashlib.sha256(PNG).hexdigest()}


def upload_asset(files, asset_id, kind, *, owner="owner-a"):
    claims = token(owner)
    result = invoke("assets", "POST", "/api/assets", 201, body=asset_request(asset_id, kind), claims=claims)
    assert result["upload"]["headers"]["If-None-Match"] == "*"
    record = result["record"]
    assert "_uploadExpiresAt" not in record
    files.write(file_key(owner, record), PNG, record)
    return invoke("assets", "POST", f"/api/assets/{asset_id}/complete", 200, claims=claims)


def invoice(invoice_id, **snapshot):
    return {"id": invoice_id, "name": "Sample document", "snapshot": snapshot}


def test_versioned_models_and_file_keys():
    snapshot = InvoiceSnapshot(
        template="advocate-expense-bill", total="1234.56", lineItems=[{"id": "item", "amount": "1234.56"}],
        logoAssetId="logo", signatureAssetId="signature", stampAssetId="stamp", logoSize={"width": 60, "height": 40},
        columns={"unitPrice": False}, fields={"notes": False}, metadata={"status": "paid", "currency": "INR"},
    )
    data = serialize(snapshot)
    assert data["total"] == "1234.56" and data["schemaVersion"] == 1
    assert not data["columns"]["unitPrice"] and data["logoSize"]["width"] == 60
    assert serialize(Backup(createdAt="2026-01-01T00:00:00Z", invoices=[]))["presets"] == []
    for invalid in (
        {"schemaVersion": 2}, {"lineItems": [{"id": "x"}, {"id": "x"}]}, {"total": "1.001"},
        {"metadata": {"currency": "inr"}}, {"metadata": {"issueDate": "2026-02-30"}},
        {"logoSize": {"width": 601, "height": 100}}, {"owner": "untrusted-owner"},
    ):
        with pytest.raises(ValidationError):
            InvoiceSnapshot.model_validate(invalid)
    original = {"id": "source", "invoiceId": "invoice", "kind": "original", "mime": "text/plain"}
    assert file_record_key(original) == "ORIGINAL#invoice#source"
    assert file_key("owner-a", original) == "users/owner-a/originals/invoice/source.txt"
    assert filename("CON.pdf") == "_CON.pdf"
    assert "/" not in filename("../a.pdf")


def test_storage_versions_atomicity_and_checksums():
    repo = Memory()
    assert key_for("owner-a", "INVOICE#invoice")["PK"] == {"S": "USER#owner-a"}
    repo.put("owner-a", "INVOICE#a", {"version": 1}, create=True)
    repo.put("owner-b", "INVOICE#b", {"version": 3}, create=True)
    with pytest.raises(Conflict):
        repo.put("owner-a", "INVOICE#a", {"version": 3}, version=2)
    with pytest.raises(Conflict):
        repo.restore("owner-a", [("INVOICE#a", {"version": 2}, {"version": 1}),
                                 ("INVOICE#c", {"version": 1}, {"version": 7})])
    with pytest.raises(Conflict):
        repo.restore("owner-a", [("INVOICE#c", {"version": 1}, None)],
                     checks=[("INVOICE#b", {"version": 3})])
    assert repo.get("owner-a", "INVOICE#c") is None
    assert repo.page("owner-a", "INVOICE#")[0] == [{"version": 1}]
    repo.restore("owner-a", [("INVOICE#a", {"version": 2}, {"version": 1}), ("INVOICE#c", {"version": 1}, None)])
    first, cursor = repo.page("owner-a", "INVOICE#", size=1)
    assert first == [{"version": 2}] and cursor == "INVOICE#a"
    assert repo.page("owner-a", "INVOICE#", cursor) == ([{"version": 1}], None)
    with pytest.raises(TooLarge):
        packed({"data": "x" * 320 * 1024})
    with pytest.raises(TooLarge):
        repo.restore("owner-a", [(str(i), {}, None) for i in range(101)])

    files = MemoryFiles()
    record = asset_request("asset", "logo")
    key = file_key("owner-a", record)
    with pytest.raises(MissingFile):
        files.write(key, PNG + b"x", record)
    files.write(key, PNG, record)
    files.verify(key, record)
    with pytest.raises(Conflict):
        files.write(key, PNG, record)


def test_s3_signature_and_verification_without_aws():
    from unittest.mock import Mock

    files = S3Files.__new__(S3Files)
    files.bucket = "invoice-ledger-example"
    files.client = Mock()
    record = asset_request("asset", "stamp")
    key = file_key("owner-a", record)
    signed = files.upload(key, record)
    args = files.client.generate_presigned_url.call_args.kwargs["Params"]
    assert args["IfNoneMatch"] == "*"
    assert args["ChecksumSHA256"] == signed["headers"]["x-amz-checksum-sha256"]
    files.write(key, PNG, record)
    write = files.client.put_object.call_args.kwargs
    assert write["IfNoneMatch"] == "*" and write["ChecksumSHA256"] == args["ChecksumSHA256"]
    files.client.head_object.return_value = {
        "ContentLength": len(PNG), "ContentType": "image/png", "ChecksumSHA256": args["ChecksumSHA256"],
    }
    files.client.get_object.return_value = {"Body": io.BytesIO(PNG)}
    files.verify(key, record)
    files.client.head_object.return_value["ChecksumSHA256"] = "invalid"
    with pytest.raises(MissingFile):
        files.verify(key, record)


def test_import_preserves_unknowns_and_parses_text_and_docx():
    from docx import Document

    bill = (
        "Issuer: Example Office\nTo,\nExample Client\nBill date: 27.11.2026\n"
        "Expenses\nS.No | Party Name | Particular | Amount\n"
        "1 | Example Supplier | Publication expense | 4,500.00\n"
        "Total ( Four Thousand Five Hundred Only ) | 4,500.00\nThank you."
    )
    result = file_review(bill.encode(), "text/plain")
    assert result["issuer"]["name"] == "Example Office"
    assert result["recipient"]["name"] == "Example Client"
    assert result["metadata"]["issueDate"] == "2026-11-27"
    assert result["lineItems"][0]["amount"] == result["total"] == "4500.00"
    assert result["lineItems"][0]["partyName"] == "Example Supplier"
    assert result["amountInWords"] == "Four Thousand Five Hundred Only"
    assert "Thank you." in result["unclassified"]

    doc = Document()
    doc.add_paragraph("From: Example Office")
    table = doc.add_table(rows=2, cols=4)
    for row, values in zip(table.rows, [["S.No", "Party Name", "Particular", "Amount"],
                                       ["1", "Example Supplier", "Publication", "15.50"]]):
        for cell, value in zip(row.cells, values):
            cell.text = value
    buffer = io.BytesIO()
    doc.save(buffer)
    assert file_review(buffer.getvalue())["lineItems"][0]["particular"] == "Publication"
    heading = mapped("Example Issuer\n(Advocate)\nMobile: 00000000")
    assert heading["issuer"]["name"] == "Example Issuer" and heading["issuer"]["designation"] == "Advocate"
    ambiguous = mapped("Date: 04/05/2026\nUnknown account text")
    assert ambiguous["issuer"] == {} and "issueDate" not in ambiguous["metadata"]
    assert ambiguous["unclassified"] == ["Date: 04/05/2026", "Unknown account text"]
    with pytest.raises(ValueError, match="2 MiB"):
        file_review(b"x" * (MAX_IMPORT + 1))
    with pytest.raises(ValueError):
        file_review(b"%PDF-invalid")


def test_pdf_worker_extracts_labeled_fields():
    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    writer = PdfWriter()
    page = writer.add_blank_page(width=300, height=400)
    name = NameObject
    font = DictionaryObject({name("/Type"): name("/Font"), name("/Subtype"): name("/Type1"),
                             name("/BaseFont"): name("/Helvetica")})
    page[name("/Resources")] = DictionaryObject({name("/Font"): DictionaryObject({name("/F1"): font})})
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 20 360 Td (Issuer: Example Office) Tj 0 -20 Td (Total: 42.00) Tj ET")
    page[name("/Contents")] = writer._add_object(stream)
    output = io.BytesIO()
    writer.write(output)
    result = file_review(output.getvalue())
    assert result["issuer"]["name"] == "Example Office"
    assert result["total"] == "42.00"


def test_session_rest_auth_and_tenant_identity(services):
    assert require_owner(event("GET", "/api/session", claims=token("owner-b"))) == "owner-b"
    for expiry in (datetime.fromtimestamp(time.time() + 300, timezone.utc).strftime("%a %b %d %H:%M:%S UTC %Y"), time.time() + 300, str(time.time() + 300), format(time.time() + 300, '.12e')):
        assert require_owner(event('GET', '/api/session', claims=token('owner-b', exp=expiry))) == 'owner-b'
    assert invoke("session", "GET", "/api/session", 200, query={"userId": "owner-b"}) == {"owner": "owner-a"}
    for bad in ({}, token(token_use="access", client_id=CLIENT), token(aud="other"), token(exp=True),
                token(exp="1"), token(exp="Mon Dec 07 07:15:35 UTC 2020"), token(exp="NaN"), token(exp="Infinity"), token(exp="invalid"), token(sub=""), token(sub="a/b")):
        invoke("session", "GET", "/api/session", 401, claims=bad)


def test_rest_proxy_routes_errors_and_preflight(services):
    routes = {"POST /api/things/{thing_id}": (lambda request: {
        "id": request.path["thing_id"], "query": request.query["sort"], "data": request.content.decode(),
    }, 201)}
    req = event("POST", "/api/things/item", query={"sort": "asc"}, resource="/api/things/{thing_id}")
    req.update(body=base64.b64encode(b"payload").decode(), isBase64Encoded=True, pathParameters={"thing_id": "item"})
    response = http.dispatch(req, routes)
    assert response["statusCode"] == 201 and response["headers"]["Access-Control-Allow-Origin"] == ORIGIN
    assert json.loads(response["body"]) == {"id": "item", "query": "asc", "data": "payload"}
    assert http.dispatch({**req, "version": "2.0"}, routes)["statusCode"] == 400
    assert http.dispatch({**req, "body": "*"}, routes)["statusCode"] == 422
    assert http.dispatch({**req, "pathParameters": {"thing_id": "other"}}, routes)["statusCode"] == 400
    preflight = event("OPTIONS", "/api/things/item", claims={})
    assert http.dispatch(preflight, routes)["headers"]["Access-Control-Allow-Methods"] == "POST, OPTIONS"
    denied = http.dispatch(event("OPTIONS", "/api/things/item", origin="https://example.test"), routes)
    assert denied["statusCode"] == 403 and "Access-Control-Allow-Origin" not in denied["headers"]


def test_invoices_crud_duplicate_copy_and_isolation(services):
    path = "/api/invoices/source"
    snapshot = {"issuer": {"name": "Example Vendor"}, "metadata": {"status": "paid", "number": "EX-1"}}
    record = invoke("invoices", "POST", "/api/invoices", 201, body=invoice("source", **snapshot))
    assert record["version"] == 1
    assert invoke("invoices", "POST", "/api/invoices", 201, body=invoice("source", **snapshot)) == record
    other = token("owner-b")
    invoke("invoices", "GET", path, 404, claims=other)
    assert invoke("invoices", "GET", "/api/invoices", 200, claims=other)["items"] == []
    invoke("invoices", "GET", "/api/invoices", 422, query={"cursor": "ASSET#wrong"})
    payload = {"version": 1, "draft": {"name": "Renamed", "snapshot": snapshot}}
    assert invoke("invoices", "PUT", path, 200, body=payload)["version"] == 2
    invoke("invoices", "PUT", path, 409, body=payload)
    duplicate = invoke("invoices", "POST", path + "/duplicate", 201, body={"id": "copy"})
    assert duplicate["snapshot"]["metadata"]["status"] == "draft"
    assert duplicate["snapshot"]["metadata"]["number"] == ""
    fields = invoke("invoices", "POST", "/api/invoices/copy/copy-sections", 200,
                    body={"version": 1, "sourceVersion": 2, "sourceId": "source", "sections": ["issuer"]})
    assert fields["snapshot"]["issuer"]["name"] == "Example Vendor"
    assert fields["version"] == 2
    invoke("invoices", "DELETE", path, 204)
    invoke("invoices", "GET", path, 404)
    assert [item["id"] for item in invoke("invoices", "GET", "/api/invoices", 200)["items"]] == ["copy"]


def test_all_branding_slots_revisions_and_asset_retirement(services):
    _, files = services
    branding = {"logoAssetId": "logo", "signatureAssetId": "signature", "stampAssetId": "stamp"}
    upload_asset(files, "logo", "logo")
    upload_asset(files, "signature", "signature")
    upload_asset(files, "stamp", "stamp", owner="owner-b")
    invoice_body = invoice("branded", **branding)
    invoke("invoices", "POST", "/api/invoices", 404, body=invoice_body)
    invoke("assets", "POST", "/api/assets", 201, body=asset_request("stamp", "stamp"))
    invoke("invoices", "POST", "/api/invoices", 409, body=invoice_body)
    upload_asset(files, "stamp", "stamp")
    invoke("invoices", "POST", "/api/invoices", 409, body=invoice("wrong-kind", logoAssetId="signature"))
    invoke("invoices", "POST", "/api/invoices", 201, body=invoice_body)
    prefix = "/api/invoices/branded/revisions"
    body = {"id": "saved", "name": "Snapshot", "snapshot": {**branding, "notes": "Saved notes"}}
    revision = invoke("revisions", "POST", prefix, 201, body=body)
    assert invoke("revisions", "POST", prefix, 201, body=body) == revision
    invoke("revisions", "POST", prefix, 409, body={**body, "name": "Changed"})
    assert invoke("revisions", "GET", prefix, 200)["items"] == [revision]
    invoke("revisions", "GET", prefix + "/saved", 404, claims=token("owner-b"))
    invoke("assets", "DELETE", "/api/assets/stamp", 204)
    assert "stamp" not in [item["id"] for item in invoke("assets", "GET", "/api/assets", 200)["items"]]
    invoke("assets", "GET", "/api/assets/stamp/download", 200)
    updated = invoke("revisions", "POST", prefix + "/saved/restore", 200, body={"version": 1})
    assert updated["snapshot"]["notes"] == "Saved notes"
    invoke("revisions", "POST", prefix + "/saved/restore", 409, body={"version": 1})
    invoke("invoices", "DELETE", "/api/invoices/branded", 204)
    invoke("revisions", "GET", prefix + "/saved", 404)


def test_pending_assets_and_validation_responses(services):
    invoke("assets", "POST", "/api/assets", 201, body=asset_request("pending", "logo"))
    invoke("assets", "POST", "/api/assets/pending/complete", 422)
    invoke("assets", "GET", "/api/assets/pending/download", 409)
    invoke("assets", "GET", "/api/assets/pending/download", 404, claims=token("owner-b"))
    invoke("assets", "DELETE", "/api/assets/pending", 204)
    invoke("assets", "POST", "/api/assets", 409, body=asset_request("pending", "logo"))
    error = invoke("assets", "POST", "/api/assets", 422, body={**asset_request("x", "logo"), "size": 0})
    assert any(item["path"] == ["body", "size"] for item in error["fields"])


def test_presets_and_versioned_settings_are_isolated(services):
    _, files = services
    upload_asset(files, "logo", "logo")
    body = {"name": "Example defaults", "logoAssetId": "logo", "signatureAssetId": "missing"}
    invoke("presets-settings", "POST", "/api/presets", 404, body=body)
    upload_asset(files, "signature", "signature")
    preset = invoke("presets-settings", "POST", "/api/presets", 201, body={**body, "signatureAssetId": "signature"})
    assert invoke("presets-settings", "GET", "/api/presets", 200)["items"] == [preset]
    assert invoke("presets-settings", "GET", "/api/presets", 200, claims=token("owner-b"))["items"] == []
    invoke("presets-settings", "DELETE", f"/api/presets/{preset['id']}", 204)
    defaults = invoke("presets-settings", "GET", "/api/settings", 200)
    assert defaults["version"] == 0
    settings = invoke("presets-settings", "PUT", "/api/settings", 200, body={**defaults, "theme": "dark"})
    assert settings["version"] == 1 and settings["theme"] == "dark"
    invoke("presets-settings", "PUT", "/api/settings", 409, body=defaults)
    assert invoke("presets-settings", "GET", "/api/settings", 200, claims=token("owner-b")) == defaults


def test_layout_rows_keep_party_particular_and_wrapped_cells():
    from invoice_ledger_common.importer import table_text

    def row(cells):
        return "".join(f"{cell:<{width}}" for cell, width in zip(cells, (8, 41, 75, 10))).rstrip()

    source = "\n".join([
        "Expenses",
        row(["S.No", "      Party Name", "                          Particular", "Amount"]),
        row(["1.", "Vendor One", "Publication charge", "42.00"]),
        row(["", "Department A", "for the November edition", ""]),
        row(["2.", "Vendor Two", "Design fee", "8.00"]),
        row(["", "", "Total ( Fifty Only )", "50.00"]),
        "Thank you.",
    ])
    result = mapped(table_text(source))
    assert result["lineItems"] == [
        {"id": "import-1", "partyName": "Vendor One Department A", "particular": "Publication charge for the November edition", "amount": "42.00"},
        {"id": "import-2", "partyName": "Vendor Two", "particular": "Design fee", "amount": "8.00"},
    ]
    assert result["total"] == "50.00"


def test_rest_cors_allows_each_configured_origin_and_rejects_others(services, monkeypatch):
    origins = ["https://mybillers.netlify.app", "https://example.cloudfront.net"]
    monkeypatch.setenv("INVOICE_LEDGER_ORIGIN", ",".join(origins))
    routes = {"GET /api/session": (lambda request: {"owner": request.owner}, 200)}
    for origin in origins:
        for method, status in (("OPTIONS", 204), ("GET", 200)):
            response = http.dispatch(event(method, "/api/session", origin=origin), routes)
            assert response["statusCode"] == status
            assert response["headers"]["Access-Control-Allow-Origin"] == origin
    response = http.dispatch(event("OPTIONS", "/api/session", origin="https://untrusted.test"), routes)
    assert response["statusCode"] == 403
    assert "Access-Control-Allow-Origin" not in response["headers"]


def test_custom_columns_round_trip_and_copy_with_line_items(services):
    columns = [{"id": "reference", "label": "Reference", "visible": True}]
    snapshot = {"customColumns": columns, "lineItems": [{"id": "item", "particular": "Service", "customValues": {"reference": "CASE-42"}}]}
    created = invoke("invoices", "POST", "/api/invoices", 201, body=invoice("custom-source", **snapshot))
    assert created["snapshot"]["customColumns"] == columns
    assert created["snapshot"]["lineItems"][0]["customValues"] == {"reference": "CASE-42"}
    invoke("invoices", "POST", "/api/invoices", 201, body=invoice("custom-target"))
    copied = invoke("invoices", "POST", "/api/invoices/custom-target/copy-sections", 200,
                    body={"version": 1, "sourceId": "custom-source", "sourceVersion": 1, "sections": ["lineItems"]})
    assert copied["snapshot"]["customColumns"] == columns
    assert copied["snapshot"]["lineItems"][0]["customValues"] == {"reference": "CASE-42"}


def test_custom_columns_validate_limits_and_preserve_legacy_wire_shape():
    legacy = serialize(InvoiceSnapshot(lineItems=[{"id": "item"}]))
    assert "customColumns" not in legacy
    assert "customValues" not in legacy["lineItems"][0]
    with pytest.raises(ValidationError):
        InvoiceSnapshot(customColumns=[{"id": "same", "label": "A"}, {"id": "same", "label": "B"}])
    with pytest.raises(ValidationError):
        InvoiceSnapshot(customColumns=[{"id": str(index), "label": "Column"} for index in range(7)])
