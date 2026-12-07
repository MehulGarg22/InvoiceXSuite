"""Package a separate case function and verified shared Linux layer."""
import importlib.util
import shutil
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]

def main():
    spec = importlib.util.spec_from_file_location('ledger_verify', ROOT / 'scripts/invoice-ledger-verify-lambda.py')
    verifier = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(verifier)
    source = ROOT / '.invoice-ledger-artifacts/invoice-ledger-common-linux-x86_64.zip'
    verifier.verify_layer(source)
    destination = ROOT / '.invoice-ledger-artifacts/msmepetitions'
    if destination.is_symlink() or destination.is_junction():
        raise ValueError('Artifact output must be a regular project directory.')
    destination.mkdir(exist_ok=True)
    shutil.copyfile(source, destination / 'msmepetitions-common-linux-x86_64.zip')
    for domain in ('cases', 'recovery'):
        with ZipFile(destination / f'msmepetitions-{domain}-linux-x86_64.zip', 'w', ZIP_DEFLATED) as archive:
            archive.write(ROOT / f'backend/lambdas/msmepetitions-{domain}/lambda_function.py', 'lambda_function.py')

if __name__ == '__main__':
    main()
