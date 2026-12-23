"""Restore both Silver 06B files locally with Python 3 and the checked-in Z7 model."""
import gzip
import hashlib
import json
from pathlib import Path
import shutil
import struct
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / 'assets'
OUT = ROOT / 'restored'
BASE = ROOT.parent / 'wardrobe-Z7' / 'Silver-DRESS-Z7.glb'
EXPECTED = json.loads((ROOT / 'sha256.json').read_text(encoding='utf-8'))


def check(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    if digest.hexdigest() != EXPECTED[path.name]:
        raise ValueError(f'SHA-256 mismatch: {path}. Check the source files or move edited outputs aside.')


def restore_blend(target):
    with target.open('wb') as out:
        for index in range(1, 4):
            with (ASSETS / f'{target.name}.{index:03}').open('rb') as part:
                shutil.copyfileobj(part, out)


def restore_glb(target):
    check(BASE)
    with target.open('wb') as out, BASE.open('rb') as base:
        out.write((ASSETS / 'glb-header.bin').read_bytes())
        # Z7 has a JSON chunk followed by one BIN chunk. Reuse only its payload.
        base.seek(12)
        json_length = struct.unpack('<I', base.read(4))[0]
        base.seek(24 + json_length)
        if base.read(4) != b'BIN\0':
            raise ValueError('Missing Z7 BIN chunk')
        shutil.copyfileobj(base, out)
        with gzip.open(ASSETS / 'glb-extra.bin.gz', 'rb') as extra:
            shutil.copyfileobj(extra, out)


def main():
    OUT.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=OUT) as temp:
        for name, build in [('Silver-Z7-F06B.blend', restore_blend),
                            ('Silver-DRESS-Z7-F06B.glb', restore_glb)]:
            target = OUT / name
            if target.exists():
                check(target)
            else:
                candidate = Path(temp) / name
                build(candidate)
                check(candidate)
                candidate.rename(target)
            print('Verified', target)


if __name__ == '__main__':
    main()
