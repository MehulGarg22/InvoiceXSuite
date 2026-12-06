"""Assemble the Python 3.13 Linux x86-64 deployment layer and functions."""

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / ".invoice-ledger-artifacts"
DOMAINS = (
    "session", "invoices", "revisions", "exports", "originals", "assets",
    "presets-settings", "import", "backup-maintenance",
)


def archive(source, destination):
    with ZipFile(destination, "w", ZIP_DEFLATED) as package:
        for path in sorted(source.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts and not path.is_symlink():
                package.write(path, path.relative_to(source).as_posix())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--wheelhouse", type=Path)
    options = parser.parse_args()
    if sys.version_info[:2] != (3, 13):
        parser.error("InvoiceLedger packaging requires Python 3.13.")
    if OUTPUT.is_symlink() or OUTPUT.is_junction():
        parser.error("Artifact output must be a regular directory in the project.")
    OUTPUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="build-", dir=OUTPUT) as temporary:
        stage = Path(temporary)
        layer = stage / "layer"
        target = layer / "python"
        args = [
            sys.executable, "-m", "pip", "--disable-pip-version-check", "--no-cache-dir", "install",
            "--platform", "manylinux_2_34_x86_64", "--platform", "manylinux_2_28_x86_64",
            "--platform", "manylinux2014_x86_64", "--platform", "manylinux_2_17_x86_64",
            "--implementation", "cp", "--python-version", "3.13", "--abi", "cp313",
            "--only-binary=:all:", "--no-compile", "--target", str(target),
            "-r", str(ROOT / "backend/requirements.txt"),
        ]
        if options.wheelhouse:
            args.extend(["--no-index", "--find-links", str(options.wheelhouse.resolve(strict=True))])
        subprocess.run(args, check=True)
        shutil.copytree(ROOT / "backend/invoice_ledger_common", target / "invoice_ledger_common",
                        ignore=shutil.ignore_patterns("__pycache__"))
        archive(layer, stage / "invoice-ledger-common-linux-x86_64.zip")
        for domain in DOMAINS:
            name = "invoice-ledger-" + domain
            archive(ROOT / "backend/lambdas" / name, stage / f"{name}-linux-x86_64.zip")
        subprocess.run([sys.executable, str(ROOT / "scripts/invoice-ledger-verify-lambda.py"), str(stage)], check=True)

        destination = OUTPUT / "layer"
        if destination.is_symlink() or destination.is_junction() or destination.resolve().parent != OUTPUT.resolve():
            raise RuntimeError("Unexpected layer destination.")
        if destination.exists():
            shutil.rmtree(destination)
        layer.replace(destination)
        for package in stage.glob("*.zip"):
            package.replace(OUTPUT / package.name)


if __name__ == "__main__":
    main()
