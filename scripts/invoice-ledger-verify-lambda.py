"""Verify immutable ZIP content, the Linux ABI and all nine handler entry points."""

import argparse
import ast
import hashlib
import struct
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DOMAINS = (
    "session", "invoices", "revisions", "exports", "originals", "assets",
    "presets-settings", "import", "backup-maintenance",
)
FORBIDDEN = {"fastapi", "starlette", "mangum", "uvicorn", "multipart", "python_multipart"}


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def verify_archive(archive):
    members = archive.namelist()
    require(len(members) == len(set(members)) and archive.testzip() is None, "Invalid ZIP inventory.")
    require(not any(name.startswith("/") or ".." in Path(name).parts or "\\" in name for name in members),
            "Unexpected ZIP path.")
    return members


def verify_layer(path):
    with ZipFile(path) as layer:
        members = verify_archive(layer)
        require(not any(n.endswith((".pyd", ".dll")) for n in members), "Windows binaries in Lambda layer.")
        require(not any(n.split("/")[1].split("-")[0].lower() in FORBIDDEN
                        for n in members if n.startswith("python/")), "Legacy dependency in Lambda layer.")
        for source in (ROOT / "backend/invoice_ledger_common").glob("*.py"):
            require(layer.read("python/invoice_ledger_common/" + source.name) == source.read_bytes(),
                    f"Layer source is stale: {source.name}")
        native = [n for n in members if n.endswith(".so")]
        require(any("/lxml/" in n for n in native) and any("/pydantic_core/" in n for n in native),
                "Native Linux wheels for lxml and pydantic-core are required.")
        for name in native:
            header = layer.read(name)[:20]
            require(header[:6] == b"\x7fELF\x02\x01" and struct.unpack_from("<H", header, 18)[0] == 62,
                    f"Unexpected native architecture: {name}")
        return sum(item.file_size for item in layer.infolist())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("artifacts", type=Path, nargs="?", default=ROOT / ".invoice-ledger-artifacts")
    directory = parser.parse_args().artifacts
    layer_path = directory / "invoice-ledger-common-linux-x86_64.zip"
    layer_size = verify_layer(layer_path)
    paths = [layer_path]
    route_count = 0
    for domain in DOMAINS:
        name = "invoice-ledger-" + domain
        package = directory / f"{name}-linux-x86_64.zip"
        paths.append(package)
        source = (ROOT / "backend/lambdas" / name / "lambda_function.py").read_bytes()
        with ZipFile(package) as archive:
            require(verify_archive(archive) == ["lambda_function.py"], f"Unexpected contents: {package}")
            require(archive.read("lambda_function.py") == source, f"Stale source: {package}")
            require(layer_size + sum(item.file_size for item in archive.infolist()) < 250 * 1024 * 1024,
                    f"Uncompressed Lambda size exceeds the limit: {package}")
        module = ast.parse(source)
        require(any(isinstance(n, ast.FunctionDef) and n.name == "lambda_handler" for n in module.body),
                f"Missing handler: {package}")
        routes = next(n.value for n in module.body if isinstance(n, ast.Assign)
                      and any(isinstance(t, ast.Name) and t.id == "ROUTES" for t in n.targets))
        route_count += len(routes.keys)
    template = (ROOT / "infrastructure/template.yaml").read_text(encoding="utf-8")
    require(route_count == template.count("          Type: Api\n") - template.count("            Method: OPTIONS\n"), "Handler and SAM route counts differ.")
    for path in paths:
        print(path.name, hashlib.sha256(path.read_bytes()).hexdigest())
    print(f"Verified nine function ZIPs, one Linux x86-64 layer and {route_count} routes.")


if __name__ == "__main__":
    main()
