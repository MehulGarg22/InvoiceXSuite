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
MAX_PAGE = int(os.getenv("DDG_IMPORT_PAGES", "35"))
MAX_EXPANDED = int(os.getenv("DDG_IMPORT_EXPANDED", str(12 * 1024 * 1024)))
MAX_STREAM = int(os.getenv("DDG_IMPORT_STREAM", str(4 * 1024 * 1024)))
TIMEOUT = float(os.getenv("DDG_IMPORT_TIMEOUT", "8"))
HEADINGS = {
    "summary": "summary", "profile": "summary", "professional summary": "summary", "objective": "summary",
    "experience": "experience", "work experience": "experience", "employment": "experience", "professional experience": "experience",
    "education": "education", "academic background": "education", "skills": "skills", "technical skills": "skills",
    "projects": "projects", "certifications": "certifications", "awards": "awards", "publications": "publications",
    "languages": "languages", "volunteer experience": "volunteering", "volunteering": "volunteering",
    "interests": "interests", "achievements": "achievements", "courses": "courses", "references": "references",
    "internships": "internships", "memberships": "memberships",
}
EMAIL = re.compile(r"(?<![\w.])[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}", re.ASCII)
PHONE = re.compile(r"(?<!\w)(?:\+\d{1,3}[ .-]?)?(?:\(?\d{2,4}\)?[ .-]?){2,4}\d{3,4}(?!\d)")
URL = re.compile(r"https?://[^\s<>]+", re.I)
ISO_MONTH = re.compile(r"\b((?:19|20)\d{2}-(?:0[1-9]|1[0-2]))\b")


def mapped(text):
    if len(text) > MAX_TEXT:
        raise ValueError("Extracted text exceeds the review limit. Import fewer pages or paste selected text.")
    profile = {}
    sections = []
    unclassified = []
    active = None
    for line in (line.strip() for line in text.splitlines()):
        if not line:
            continue
        heading = HEADINGS.get(line.rstrip(":").casefold())
        if heading:
            active = {"kind": heading, "title": line.rstrip(":"), "lines": [], "dates": []}
            sections.append(active)
        elif active is not None:
            active["lines"].append(line)
            active["dates"].extend(ISO_MONTH.findall(line))
        else:
            unclassified.append(line)
    top = "\n".join(unclassified)
    for key, pattern in (("email", EMAIL), ("phone", PHONE)):
        match = pattern.search(top)
        if match:
            profile[key] = match.group(0)
    for match in URL.finditer(top):
        url = match.group(0).rstrip(".,;)")
        key = "linkedin" if "linkedin.com/" in url.lower() else "github" if "github.com/" in url.lower() else "portfolio"
        profile.setdefault(key, url)
    return {"personal": profile, "sections": sections, "unclassified": unclassified,
            "warnings": ["Review contact details, dates and section assignments against the original document."]}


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
        text = page.extract_text() or ""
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
            raise ValueError("The ZIP file is not a DOCX resume.")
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


def file_review(data):
    if len(data) > MAX_IMPORT:
        raise ValueError("Imports are limited to 2 MiB.")
    if not data.startswith((b"%PDF-", b"PK\x03\x04")):
        raise ValueError("Select a text-based PDF or DOCX document.")
    try:
        result = subprocess.run(
            [sys.executable, "-m", "ddg_common.importer"], input=data, capture_output=True,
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

        limit = int(os.getenv("DDG_IMPORT_MEMORY", str(256 * 1024 * 1024)))
        resource.setrlimit(resource.RLIMIT_AS, (limit, limit))
        resource.setrlimit(resource.RLIMIT_CPU, (int(TIMEOUT) + 1, int(TIMEOUT) + 2))
    data = sys.stdin.buffer.read(MAX_IMPORT + 1)
    try:
        if len(data) > MAX_IMPORT:
            raise ValueError("Imports are limited to 2 MiB.")
        text = pdf_text(data) if data.startswith(b"%PDF-") else docx_text(data)
        result = mapped(text)
    except (ValueError, BadZipFile) as error:
        result = {"error": str(error) if type(error) is ValueError else "The DOCX archive is malformed."}
    sys.stdout.write(json.dumps(result, ensure_ascii=True))


if __name__ == "__main__":
    worker()
