"""Build source and Timing handoff archives without overwriting old releases."""
from pathlib import Path
import argparse
import re
import subprocess
import zipfile

root = Path(__file__).resolve().parents[2]
# Internal notes stay on this computer (.gitignore).
notes = re.compile(r'app/(REVIEW.*|.*-REVIEW|UPGRADE-TEST.*|FEATURE-NOTES.*)\.txt|docs/redesign/.*'
                   r'|integration/slotforge-timing/(CODEX-HANDOFF|FOLLOW-UP.*)\.txt')
base = root / 'integration' / 'slotforge-timing'


def collect_files():
    source = [root / name for name in (
        'SlotForge Circuit.html', 'SlotForge Track Builder.html', 'index.html', 'START-HERE.txt',
        'Create Windows shortcut.vbs', 'README.txt', 'README.md',
        'LICENSE', 'THIRD-PARTY-NOTICES.txt',
        'Install Windows.cmd', 'Install macOS.command', 'Install Linux.sh')]
    for folder in ('app', 'designs', 'track-packs', 'integration', 'installer', 'docs'):
        for file in (root / folder).rglob('*'):
            relative = file.relative_to(root)
            if 'backups' in relative.parts or file.name in ('workspace.json', 'sqlite-storage.json') or '.sqlite' in file.name:
                continue
            if not file.is_file() or any(p.startswith('.') or p == '__pycache__' for p in relative.parts):
                continue
            if file.suffix.lower() in ('.zip', '.pdf', '.pyc', '.lnk', '.tmp', '.map'):
                continue
            if notes.fullmatch(relative.as_posix()):
                continue
            if folder == 'app' and (file.name == 'package-files.json' or file.suffix.lower() == '.png' and file.name != 'icon.png'):
                continue
            source.append(file)
    handoff = [root / name for name in (
        'LICENSE', 'THIRD-PARTY-NOTICES.txt',
        'app/table-stock.ts', 'app/table-boards.ts', 'app/table-shape.ts', 'app/freeform-review.test.cts', 'app/freeform-shapes.test.cts', 'app/elevation.ts', 'app/elevation.test.cts', 'app/freeform.ts', 'app/freeform.test.cts', 'app/design-library.ts', 'app/integration.ts', 'app/core.ts', 'app/planning-data.ts', 'app/design-tools.ts', 'app/design-tools.test.cts', 'app/freeform-tools.ts', 'app/freeform-tools.test.cts', 'app/plastic-lanes.ts', 'app/plastic-lanes.test.cts', 'app/preview-car.ts', 'app/preview-car.test.cts', 'app/routed.ts',
        'app/routed-checks.ts', 'app/routed.test.cts', 'app/track-exports.ts',
        'app/routed-edge-order.test.cts', 'app/fold-override.test.cts', 'app/lane-spread.test.cts', 'app/routed-spline.ts', 'app/routed-spline.test.cts', 'app/routed-squeeze.test.cts', 'app/track-drawing.ts', 'app/cad-export.ts',
        'app/integration.test.cts', 'app/integration-fixtures.cts',
        'app/catalogue.js', 'app/custom-packs.ts', 'app/editor-features.test.cts',
        'track-packs/tools/geometry.ts',
        'integration/slotforge-timing/fixtures/01-closed-oval.slotforge.json')]
    handoff += [f for f in base.rglob('*') if f.is_file()
                and 'fixtures' not in f.relative_to(base).parts
                and '__pycache__' not in f.parts
                and f.name != 'package.py' and not notes.fullmatch(f.relative_to(root).as_posix())
                and f.suffix.lower() not in ('.zip', '.pyc')]
    for file in source + handoff:
        if not file.is_file():
            raise ValueError(f'Missing package file: {file.relative_to(root)}')
    return source, handoff


def prepare_runtime():
    # The app is TypeScript: the page scripts (app/*.bundle.js) and the plain-JavaScript runtime Timing loads
    # (integration/slotforge-timing/runtime/) are built from it. Needs Node.js 24 and npm install.
    for script in ('desktop/build-app.cts', 'desktop/build-timing-runtime.cts'):
        subprocess.run(['node', str(root / script)], check=True, cwd=root)


def build(output_dir, version=None, force=False):
    current = re.search(r"VERSION\s*=\s*'([^']+)'", (root / 'app/integration.ts').read_text(encoding='utf-8')).group(1)
    label = version or current + '-development'
    if not re.fullmatch(r'\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?', label):
        raise ValueError('Use a semantic version label without path characters.')
    output_dir = Path(output_dir).resolve()
    outputs = [output_dir / f'SlotForge-Circuit-v{label}-source.zip',
               output_dir / f'SlotForge-Timing-integration-v{label}-handoff.zip']
    if not force and any(p.exists() for p in outputs):
        raise FileExistsError('An archive already exists. Choose another output directory or pass --force deliberately.')
    prepare_runtime()
    groups = collect_files()
    output_dir.mkdir(parents=True, exist_ok=True)
    for output, files, intro in zip(outputs, groups, (root / 'START-HERE.txt', base / 'START-HERE.txt')):
        with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for file in sorted(set(files)):
                relative = file.relative_to(root).as_posix()
                if relative == 'START-HERE.txt':
                    continue
                info = zipfile.ZipInfo.from_file(file, relative)
                if file.suffix.lower() in ('.sh', '.command'):
                    info.create_system = 3
                    info.external_attr = (0o100755 << 16)
                info.compress_type = zipfile.ZIP_DEFLATED
                archive.writestr(info, file.read_bytes())
            archive.writestr('START-HERE.txt', intro.read_bytes())
        with zipfile.ZipFile(output) as archive:
            assert archive.testzip() is None
            assert 'app/routed-spline.ts' in archive.namelist()
            assert 'track-packs/tools/geometry.ts' in archive.namelist()
            assert 'integration/slotforge-timing/runtime/slotforge-circuit-runtime.js' in archive.namelist()
            print(f'{output.name}: {len(archive.namelist())} files, {output.stat().st_size} bytes; CRC verified')
    return outputs


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir', type=Path, default=root / 'dist')
    parser.add_argument('--version', help='Explicit release label; default is current version plus -development')
    parser.add_argument('--force', action='store_true', help='Replace archives in the chosen output directory')
    args = parser.parse_args()
    build(args.output_dir, args.version, args.force)
