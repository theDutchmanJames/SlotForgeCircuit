"""Build a complete portable distribution without local shortcuts or old releases."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
import zipfile

root = Path(__file__).resolve().parents[1]
# The page loads scripts built from the TypeScript (app/*.bundle.js); build them first.
# Needs Node.js 24 and npm install. The local helper (Node) runs the .ts/.cts files directly.
subprocess.run(['node', str(root / 'desktop/build-app.cts')], check=True, cwd=root)
version = re.search(r"VERSION\s*=\s*'([^']+)'", (root / 'app/integration.ts').read_text(encoding='utf-8')).group(1)
files = [root / name for name in (
    'SlotForge Circuit.html', 'SlotForge Track Builder.html', 'index.html', 'START-HERE.txt',
    'Create Windows shortcut.vbs', 'README.txt', 'LICENSE', 'THIRD-PARTY-NOTICES.txt', 'Install Windows.cmd', 'Install macOS.command', 'Install Linux.sh')]
for folder in ('app', 'designs', 'track-packs', 'integration', 'installer'):
    for file in (root / folder).rglob('*'):
        if not file.is_file() or any(p.startswith('.') or p == '__pycache__' for p in file.relative_to(root).parts):
            continue
        rel = file.relative_to(root).as_posix()
        if 'backups' in file.relative_to(root).parts or file.name in ('workspace.json', 'sqlite-storage.json') or '.sqlite' in file.name:
            continue  # A locally configured data folder is never distributable.
        if file.suffix.lower() in ('.pyc', '.lnk', '.tmp', '.pdf', '.map') or file.name.endswith('.d.ts'):
            continue  # Source maps and type declarations are for development only.
        if file.suffix.lower() == '.zip':
            continue
        if folder == 'app' and file.suffix.lower() == '.png' and file.name != 'icon.png':
            continue  # Development screenshots can show local work; not app assets.
        if file.name == 'package-files.json':
            continue
        if re.fullmatch(r'app/(REVIEW.*|.*-REVIEW|UPGRADE-TEST.*|FEATURE-NOTES.*)\.txt'
                        r'|integration/slotforge-timing/(CODEX-HANDOFF|FOLLOW-UP.*)\.txt', rel):
            continue  # Internal notes stay on this computer (.gitignore).
        files.append(file)
files = sorted(set(files))
for built in ('app/circuit.bundle.js', 'app/theme.bundle.js'):
    assert root / built in files, built + ' is missing'
dist = root / 'dist'
dist.mkdir(exist_ok=True)
output = dist / f'SlotForge-Circuit-v{version}-complete.zip'
prefix = 'SlotForge Circuit/'
manifest = {file.relative_to(root).as_posix(): hashlib.sha256(file.read_bytes()).hexdigest() for file in files}
with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for file in files:
        info=zipfile.ZipInfo.from_file(file, prefix + file.relative_to(root).as_posix())
        if file.suffix.lower() in ('.sh', '.command'): info.create_system=3; info.external_attr=(0o100755 << 16)
        info.compress_type=zipfile.ZIP_DEFLATED
        archive.writestr(info,file.read_bytes())
    archive.writestr(prefix + 'PACKAGE-MANIFEST.json', json.dumps({'version': version, 'sha256': manifest}, indent=2) + '\n')
with zipfile.ZipFile(output) as archive:
    assert archive.testzip() is None
    for name, digest in manifest.items():
        assert hashlib.sha256(archive.read(prefix + name)).hexdigest() == digest, name
digest = hashlib.sha256(output.read_bytes()).hexdigest()
output.with_suffix('.zip.sha256').write_text(digest + '  ' + output.name + '\n', encoding='utf-8')
print(json.dumps({'archive': str(output), 'files': len(files) + 1, 'bytes': output.stat().st_size, 'sha256': digest}))
