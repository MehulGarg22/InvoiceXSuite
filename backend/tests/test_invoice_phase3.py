import json
from pathlib import Path

from invoice_ledger_common.models import Backup, serialize

from test_invoice_phase1 import invoke, invoice, services


def test_frontend_parity_fixture_matches_current_pydantic_serialization():
    root = Path(__file__).resolve().parents[2]
    fixture = json.loads((root / "frontend/src/models/backend-parity.json").read_text(encoding="utf-8"))
    actual = Backup.model_validate(fixture)
    assert serialize(actual) == fixture
    from invoice_ledger_common.models import InvoiceSnapshot, PresetRequest

    assert serialize(InvoiceSnapshot()) == fixture["invoices"][0]["snapshot"]
    assert PresetRequest(name="Example").template == "advocate-expense-bill"


def test_copy_sections_replaces_active_metadata_and_equal_amount_word_aliases(services):
    source = invoice("source", metadata={"notes": "Source note", "terms": "Source terms", "amountInWords": "Four Only"},
                     lineItems=[{"id": "source-item", "amount": "4.00"}])
    target = invoice("target", metadata={"notes": "Target note", "terms": "Keep terms", "amountInWords": "Old total"})
    invoke("invoices", "POST", "/api/invoices", 201, body=source)
    invoke("invoices", "POST", "/api/invoices", 201, body=target)
    copied = invoke("invoices", "POST", "/api/invoices/target/copy-sections", 200,
                    body={"version": 1, "sourceVersion": 1, "sourceId": "source", "sections": ["notes", "lineItems"]})
    assert copied["snapshot"]["metadata"]["notes"] == "Source note"
    assert copied["snapshot"]["metadata"]["terms"] == "Keep terms"
    assert copied["snapshot"]["metadata"]["amountInWords"] == "Four Only"
    assert copied["snapshot"]["lineItems"][0]["id"] == "source-item"

