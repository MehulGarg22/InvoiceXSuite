import io
import json
import os
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath
from zipfile import BadZipFile, ZipFile

MAX_IMPORT = 2 * 1024 * 1024
MAX_TEXT = 70_000
MAX_PAGE = int(os.getenv("INVOICE_LEDGER_IMPORT_PAGES", "35"))
MAX_EXPANDED = int(os.getenv("INVOICE_LEDGER_IMPORT_EXPANDED", str(12 * 1024 * 1024)))
MAX_STREAM = int(os.getenv("INVOICE_LEDGER_IMPORT_STREAM", str(4 * 1024 * 1024)))
TIMEOUT = float(os.getenv("INVOICE_LEDGER_IMPORT_TIMEOUT", "8"))
DATE_VALUE = r"(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})"
DATE = re.compile(rf"\b(?:issue date|invoice date|bill date|date|dated)\s*[:.]?\s*({DATE_VALUE})\b", re.I)
TOTAL = re.compile(r"^((?:grand\s+)?total)\b(.*)$", re.I)
LABEL = re.compile(r"^(from|issuer|supplier|vendor|bill to|recipient|to|mobile|email|office|residence)\s*[:,]\s*(.*)$", re.I)
AMOUNT = re.compile(r"(?:(?:INR|USD|EUR|GBP|Rs\.?)\s*|[$€£₹]\s*)?(\d+(?:,\d{2,3})*(?:\.\d{1,2})?)\s*$", re.I)
ROW = re.compile(r"^\s*(\d{1,4})\s*[.)]?\s+(.*?)\s+((?:(?:INR|USD|EUR|GBP|Rs\.?)\s*|[$€£₹]\s*)?\d+(?:,\d{2,3})*(?:\.\d{1,2})?)\s*$", re.I)


def date_value(value):
    from datetime import date

    try:
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            return date.fromisoformat(value).isoformat()
        day, month, year = map(int, re.split(r"[./-]", value))
        # Numeric dates are ambiguous when both fields can be months.
        if day <= 12 and month <= 12 and day != month:
            return None
        return date(year, month, day).isoformat()
    except ValueError:
        return None


def amount(value):
    match = AMOUNT.fullmatch(value.strip())
    if match is None:
        return None
    number = match[1]
    if "," in number and not re.fullmatch(r"\d{1,3}(?:,\d{2})*,\d{3}(?:\.\d{1,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?", number):
        return None
    return number.replace(",", "")


def mapped(text):
    if len(text) > MAX_TEXT:
        raise ValueError("Extracted text exceeds the review limit. Import fewer pages or paste selected text.")
    result = {"issuer": {}, "recipient": {}, "metadata": {}, "lineItems": [], "unclassified": [],
              "warnings": ["Verify extracted fields and amounts against the original document."]}
    review = result["unclassified"]
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if len(lines) >= 3:
        name, designation, contact = lines[:3]
        role = re.fullmatch(r"\(([\w][\w .,&/-]{0,149})\)", designation)
        if (
            role and re.fullmatch(r"[\w][\w .,&'’/-]{0,149}", name)
            and re.match(r"(?:mobile|email)\s*:", contact, re.I)
        ):
            result["issuer"].update(name=name, designation=role[1])
            lines = lines[2:]
    waiting_for = None
    in_items = False
    for line in lines:
        label = LABEL.fullmatch(line)
        if label:
            tag, value = label[1].lower(), label[2].strip()
            side = "recipient" if tag in {"to", "bill to", "recipient"} else "issuer"
            field = {"office": "officeAddress", "residence": "residenceAddress", "mobile": "mobile",
                     "email": "email"}.get(tag, "name")
            if tag in {"mobile", "email"} and re.search(r"\b(?:email|mobile)\s*:", value, re.I):
                for piece in re.split(r"\s+(?=(?:email|mobile)\s*:)", line, flags=re.I):
                    contact = LABEL.fullmatch(piece)
                    if contact and contact[2]:
                        result["issuer"].setdefault(contact[1].lower(), contact[2])
            elif value and field not in result[side]:
                result[side][field] = value
            elif not value and field == "name":
                waiting_for = side
                continue
            else:
                review.append(line)
            waiting_for = None
            continue

        if match := DATE.search(line):
            if (parsed := date_value(match[1])) and "issueDate" not in result["metadata"]:
                result["metadata"]["issueDate"] = parsed
            # Preserve the enclosing sentence and any ambiguous date for review.
            review.append(line)
        elif re.search(r"\bparticulars?\b", line, re.I) and re.search(r"\bamount\b", line, re.I):
            in_items = True
        elif line.rstrip(":").casefold() in {"expenses", "line items", "items"}:
            in_items = True
        elif match := TOTAL.match(line):
            fields = [part.strip() for part in match[2].split("|") if part.strip()]
            tail = re.search(r"\s([0-9][0-9,.]*)\s*$", match[2])
            candidate = fields[-1] if len(fields) > 1 else match[2].strip(" :")
            parsed = amount(candidate) or (amount(tail[1]) if tail else None)
            if parsed is not None and "total" not in result:
                result["total"] = parsed
                if words := re.search(r"\(([^()]{1,300})\)", line):
                    result["amountInWords"] = words[1].strip()
            else:
                review.append(line)
            in_items = False
        elif in_items and (item := line_item(line, len(result["lineItems"]) + 1)):
            result["lineItems"].append(item)
        elif waiting_for and re.fullmatch(r"[\w][\w .,&'’()/\-]{0,149}", line):
            result[waiting_for].setdefault("name", line)
        else:
            review.append(line)
        waiting_for = None
    return result


def line_item(line, sequence):
    cells = [cell.strip() for cell in line.split("|")]
    if len(cells) in {3, 4} and cells[0].rstrip(".").isdigit():
        label, raw_amount = cells[-2:]
        party = cells[1] if len(cells) == 4 else ""
    elif match := ROW.fullmatch(line):
        label, raw_amount = match[2], match[3]
        party = ""
    else:
        return None
    value = amount(raw_amount)
    if not label or value is None:
        return None
    item = {"id": f"import-{sequence}", "particular": label, "amount": value}
    if party:
        item["partyName"] = party
    return item


def table_text(text):
    """Recover explicit columns from a PDF table with a recognizable header."""
    header = re.compile(r"\bparty\s+name\b.*\bparticulars?\b.*\bamount\b", re.I)
    spans = re.compile(r"\S(?:.*?\S)?(?=\s{2,}|$)")
    output = []
    columns = None
    pending = None

    def flush():
        if pending:
            output.append(" | ".join(pending))

    for line in text.splitlines():
        if match := header.search(line):
            flush()
            pending = None
            party = match.start()
            particular = re.search(r"\bparticulars?\b", line, re.I).start()
            columns = (party + (particular - party) * 2 // 5, party)
        elif columns and (TOTAL.match(line.strip()) or re.match(r"\s*thank you\b", line, re.I)):
            flush()
            pending = columns = None
        if columns is None or match:
            output.append(line)
            continue
        if not line.strip():
            continue
        cells = list(spans.finditer(line))
        first, last = cells[0], cells[-1]
        serial = first[0].rstrip(".)")
        if serial.isdigit() and first.start() < columns[1] and len(cells) >= 3 and amount(last[0]) is not None:
            flush()
            party_text, particular_text = table_columns(cells[1:-1], columns[0])
            pending = [serial, party_text, particular_text, last[0]]
        elif pending and first.start() >= columns[1] - 12:
            party_text, particular_text = table_columns(cells, columns[0])
            if party_text:
                pending[1] = " ".join(filter(None, (pending[1], party_text)))
            if particular_text:
                pending[2] = " ".join(filter(None, (pending[2], particular_text)))
        else:
            flush()
            pending = None
            output.append(line)
    flush()
    return "\n".join(output)


def table_columns(cells, boundary):
    party = " ".join(cell[0] for cell in cells if cell.start() < boundary)
    particular = " ".join(cell[0] for cell in cells if cell.start() >= boundary)
    return party, particular


def pdf_text(data):
    from pypdf import apply_configuration

    with apply_configuration(
        maximum_declared_stream_length=MAX_STREAM,
        array_based_stream_maximum_output_length=MAX_STREAM,
        zlib_maximum_output_length=MAX_STREAM,
        lzw_maximum_output_length=MAX_STREAM,
        brotli_maximum_output_length=MAX_STREAM,
        run_length_maximum_output_length=MAX_STREAM,
        stream_decoding_work_maximum_length=MAX_EXPANDED,
        image_maximum_buffer_size=MAX_EXPANDED,
    ):
        return extract_pdf(data)


def extract_pdf(data):
    from pypdf import PdfReader
    from pypdf.generic import ArrayObject, DictionaryObject

    reader = PdfReader(io.BytesIO(data), strict=True)
    if reader.is_encrypted:
        raise ValueError("Password-protected PDFs are unsupported.")
    if len(reader.pages) > MAX_PAGE:
        raise ValueError("PDF has too many pages.")
    chunks = []
    count = 0
    for page in reader.pages:
        stream = page.get_contents()
        if stream is not None and len(stream.get_data()) > MAX_STREAM:
            raise ValueError("PDF page content exceeds the expanded stream limit.")
        text = page.extract_text(extraction_mode="layout") or ""
        text = table_text(text)
        annotations = page.get("/Annots")
        if annotations is not None and isinstance(annotations.get_object(), ArrayObject):
            for annotation in annotations.get_object():
                entry = annotation.get_object()
                action = entry.get("/A") if isinstance(entry, DictionaryObject) else None
                if action is not None and isinstance(action.get_object(), DictionaryObject):
                    uri = str(action.get_object().get("/URI", ""))
                    if uri.startswith(("https://", "http://")) and uri not in text:
                        text += "\n" + uri
        count += len(text)
        if count > MAX_TEXT:
            raise ValueError("Extracted text exceeds the review limit.")
        chunks.append(text)
    text = "\n".join(chunks)
    if not text.strip():
        raise ValueError("This PDF contains no readable text. Paste text from another source or enter it manually.")
    return text


def docx_text(data):
    from docx import Document
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    with ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        names = {entry.filename for entry in entries}
        if len(entries) > 250 or len(names) != len(entries) or sum(entry.file_size for entry in entries) > MAX_EXPANDED:
            raise ValueError("DOCX archive exceeds the expansion limit.")
        if not {"[Content_Types].xml", "word/document.xml"} <= names:
            raise ValueError("The ZIP file is not a DOCX document.")
        for entry in entries:
            name = entry.filename.lower()
            if (PurePosixPath(name).is_absolute() or ".." in PurePosixPath(name).parts or "\\" in name or
                    entry.flag_bits & 1 or "vbaproject" in name or name.startswith("word/embeddings/")):
                raise ValueError("DOCX contains unsafe archive entries.")
            if name.endswith((".xml", ".rels")):
                xml = archive.read(entry)
                if re.search(rb"<!\s*(?:DOCTYPE|ENTITY)", xml, re.I) or b"macroEnabled" in xml:
                    raise ValueError("DOCX contains unsupported XML declarations or macros.")
    document = Document(io.BytesIO(data))
    chunks = []
    for item in document.iter_inner_content():
        if isinstance(item, Paragraph):
            chunks.append(paragraph_text(item))
        elif isinstance(item, Table):
            chunks.extend(" | ".join(cell.text for cell in row.cells) for row in item.rows)
    for section in document.sections:
        for area in (section.header, section.footer):
            if area.is_linked_to_previous:
                continue
            for paragraph in area.paragraphs:
                text = paragraph_text(paragraph)
                if text and text not in chunks:
                    chunks.append(text)
    return "\n".join(chunks)


def paragraph_text(paragraph):
    bullet = paragraph._p.xpath("./w:pPr/w:numPr") or paragraph.style.name.startswith("List")
    links = [link.url for link in paragraph.hyperlinks if link.url.startswith(("https://", "http://")) and link.url not in paragraph.text]
    return " ".join([("• " if bullet else "") + paragraph.text, *links]).strip()


def file_review(data, mime=None):
    if len(data) > MAX_IMPORT:
        raise ValueError("Imports are limited to 2 MiB.")
    if mime not in {None, "application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "text/plain"}:
        raise ValueError("Select a text-based PDF, DOCX, or UTF-8 text document.")
    try:
        result = subprocess.run(
            [sys.executable, "-m", "invoice_ledger_common.importer", mime or "auto"], input=data, capture_output=True,
            env={**os.environ, "PYTHONPATH": str(Path(__file__).resolve().parent.parent) + os.pathsep + os.environ.get("PYTHONPATH", "")},
            timeout=TIMEOUT, check=False,
        )
    except subprocess.TimeoutExpired as error:
        raise ValueError("Document parsing timed out. Try a smaller file or paste the text.") from error
    if result.returncode != 0:
        raise ValueError("The file is malformed, unsafe, or too complex to import.")
    response = json.loads(result.stdout)
    if "error" in response:
        raise ValueError(response["error"])
    return response


def worker():
    if os.name != "nt":
        import resource

        limit = int(os.getenv("INVOICE_LEDGER_IMPORT_MEMORY", str(256 * 1024 * 1024)))
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
        resource.setrlimit(resource.RLIMIT_CPU, (int(TIMEOUT) + 1, int(TIMEOUT) + 2))
    data = sys.stdin.buffer.read(MAX_IMPORT + 1)
    try:
        if len(data) > MAX_IMPORT:
            raise ValueError("Imports are limited to 2 MiB.")
        mode = sys.argv[1] if len(sys.argv) > 1 else "auto"
        if mode == "application/pdf" or (mode == "auto" and data.startswith(b"%PDF-")):
            text = pdf_text(data)
        elif mode.endswith("wordprocessingml.document") or (mode == "auto" and data.startswith(b"PK\x03\x04")):
            text = docx_text(data)
        else:
            text = data.decode("utf-8-sig")
            if not text.strip() or any(ord(char) < 32 and char not in "\r\n\t" for char in text):
                raise ValueError("Plain text must contain readable UTF-8 text.")
        result = mapped(text)
    except (ValueError, BadZipFile) as error:
        result = {"error": str(error) if type(error) is ValueError else "The DOCX archive is malformed."}
    sys.stdout.write(json.dumps(result, ensure_ascii=True))


if __name__ == "__main__":
    worker()
