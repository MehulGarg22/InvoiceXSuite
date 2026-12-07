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
    function = directory / 'msmepetitions-cases-linux-x86_64.zip'
    with ZipFile(function) as archive:
        verifier.require(verifier.verify_archive(archive) == ['lambda_function.py'], 'Unexpected function inventory.')
        verifier.require(archive.read('lambda_function.py') == (ROOT / 'backend/lambdas/msmepetitions-cases/lambda_function.py').read_bytes(), 'Stale function source.')
    for artifact in (layer, function):
        print(hashlib.sha256(artifact.read_bytes()).hexdigest(), artifact.name)
    print('MSME Petitions Linux x86-64 artifacts verified.')

if __name__ == '__main__':
    main()
