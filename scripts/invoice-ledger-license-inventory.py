import json
import re
from importlib import metadata
from pathlib import Path


root = Path(__file__).resolve().parent.parent
frontend = root / "frontend"
lock = json.loads((frontend / "package-lock.json").read_text("utf-8"))
sections = [
    "# Third-party packages and font assets",
    "",
    "Registry pins cover runtime, tooling, and platform-conditional packages. "
    "Bundled attribution text is in [InvoiceLedger third-party notices](frontend/public/invoice-ledger-third-party-notices.txt).",
    "",
    "## npm lockfile",
    "",
    "| Package | Version | Declared license | Scope |",
    "| --- | --- | --- | --- |",
]
notices = ["InvoiceLedger third-party notices"]
direct = {**lock["packages"][""].get("dependencies", {}), **lock["packages"][""].get("devDependencies", {})}
notice_name = re.compile(r"^(?:licen[sc]es?|copying|notice|copyright)(?:$|[._ -])", re.I)
for location, package in sorted(lock["packages"].items(), key=lambda entry: entry[0].lower()):
    if not location:
        continue
    folder = frontend / location
    package_file = folder / "package.json"
    installed = json.loads(package_file.read_text("utf-8")) if package_file.is_file() else {}
    name = installed.get("name") or package.get("name") or location.rsplit("node_modules/", 1)[-1]
    version = package["version"]
    license_name = package.get("license") or installed.get("license") or "See upstream terms"
    scope = ("Direct " if name in direct else "Transitive ") + ("development" if package.get("dev") else "runtime")
    if package.get("optional"):
        scope += ", optional"
    sections.append(f"| {name} | {version} | {license_name} | {scope} |")
    if folder.is_dir():
        for file in sorted(folder.iterdir()):
            if file.is_file() and notice_name.match(file.name):
                notices.extend([f"\n--- {name} {version} / {file.name} ---", file.read_text("utf-8", errors="replace").strip()])

sections.extend(["", "## Python lockfiles", "", "| Package | Version | Declared license | Scope |", "| --- | --- | --- | --- |"])
for filename, scope in [("requirements.txt", "Runtime"), ("requirements-dev.txt", "Development"), ("requirements-legacy-tests.txt", "Frozen legacy tests")]:
    for line in (root / "backend" / filename).read_text("utf-8").splitlines():
        if "==" not in line:
            continue
        name, pinned = line.split("==", 1)
        version = pinned.split(";", 1)[0].strip()
        package = metadata.distribution(name)
        classifiers = [part.removeprefix("License :: OSI Approved :: ") for part in package.metadata.get_all("Classifier", []) if part.startswith("License :: OSI Approved :: ")]
        license_name = package.metadata.get("License-Expression") or ", ".join(classifiers)
        if not license_name:
            raw = package.metadata.get("License", "").strip()
            license_name = raw if len(raw) < 105 and raw else "See package notice"
        sections.append(f"| {name} | {version} | {license_name.replace(chr(10), ' ')} | {scope} |")
        for file in package.files or ():
            if ".dist-info/" in file.as_posix() and ("/licenses/" in file.as_posix() or notice_name.match(file.name)):
                text = Path(file.locate()).read_text("utf-8", errors="replace")
                notices.extend([f"\n--- {name} {version} / {file.name} ---", text.strip()])

sections.extend([
    "", "## Vendored static fonts", "",
    "Latin WOFF subsets are preserved in `frontend/src/fonts` with their upstream license texts. "
    "Regular, bold and italic styles use static files. Inter also supplies the user interface's semibold weight.",
    "", "| Fontsource package | Source release | License |", "| --- | --- | --- |",
])
for family, version in [("inter", "5.2.8"), ("lato", "5.2.7"), ("noto-sans", "5.2.10"), ("noto-serif", "5.2.8"), ("roboto", "5.2.10"), ("source-sans-3", "5.2.9")]:
    file = frontend / "src/fonts" / family / "LICENSE"
    license_text = file.read_text("utf-8").strip()
    label = "OFL-1.1" if "SIL OPEN FONT LICENSE" in license_text.upper() else "Apache-2.0" if "Apache License" in license_text else "See font license"
    sections.append(f"| @fontsource/{family} | {version} | [{label}](frontend/src/fonts/{family}/LICENSE) |")
    notices.extend([f"\n--- Fontsource {family} {version} ---", license_text])
sections.extend(["", "The AWS managed services are the managed-service exception from the project specification. AWS tooling and the development browser are separate from the application dependency graph."])
(root / "THIRD_PARTY_LICENSES.md").write_text("\n".join(sections) + "\n", encoding="utf-8", newline="\n")
notice_text = "\n".join(line.rstrip() for line in "\n".join(notices).splitlines()).rstrip() + "\n"
(frontend / "public/invoice-ledger-third-party-notices.txt").write_text(notice_text, encoding="utf-8", newline="\n")
