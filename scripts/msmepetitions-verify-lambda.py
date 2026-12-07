"""Verify current case sources, Linux architecture and ZIP checksums."""
import hashlib
import importlib.util
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]

def main():
    spec = importlib.util.spec_from_file_location('ledger_verify', ROOT / 'scripts/invoice-ledger-verify-lambda.py')
    verifier = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(verifier)
    directory = ROOT / '.invoice-ledger-artifacts/msmepetitions'
    layer = directory / 'msmepetitions-common-linux-x86_64.zip'
    verifier.verify_layer(layer)
    functions = [directory / f'msmepetitions-{domain}-linux-x86_64.zip' for domain in ('cases', 'recovery')]
    for function in functions:
        verify_function(function, verifier)
    for artifact in (layer, *functions):
        print(hashlib.sha256(artifact.read_bytes()).hexdigest(), artifact.name)
    print('MSME Petitions and Recovery Linux x86-64 artifacts verified.')

def verify_function(function, verifier):
    with ZipFile(function) as archive:
        verifier.require(verifier.verify_archive(archive) == ['lambda_function.py'], 'Unexpected function inventory.')
        verifier.require(archive.read('lambda_function.py') == (ROOT / 'backend/lambdas' / function.name.removesuffix('-linux-x86_64.zip') / 'lambda_function.py').read_bytes(), 'Stale function source.')


if __name__ == '__main__':
    main()
