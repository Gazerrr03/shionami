# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "numpy==2.5.5", "Pillow==13.0.0", "scipy==1.18.1",
#   "networkx==3.7", "shapely==2.2.0", "embreex==4.4.0.post1",
# ]
# ///
"""Rebuild local project inputs. No global add-ons or settings are modified.

uv run --python 3.12 studio/kazemachi/prepare.py --build
"""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from tempfile import mkdtemp
from zipfile import ZipFile
import io
import json
import os
import subprocess
import sys
import tomllib
import urllib.request

from expose import blender
from kit import DATA, ROOT, SRC, WORK

# Archive size and digest from the Blender Extensions catalog.
ADDONS = {
    'antlandscape': ('0.2.0', 60899, '230571bc14c50952f3af99b70fdb365cf0cee503382975dc38149407a5a4c8c0'),
    'sapling_tree_gen': ('1.3.4', 40597960, '159b559d6502fa5b730f40b4fda993aa5ad3e734efa932175eec36e8d2319ec1'),
}
SOURCES = ('hill_cherry', 'japanese_maple', 'small_pine', 'small_maple',
           'weeping_willow', 'apple', 'monterey_pine')


def extension(name, spec, offline=False, check=False):
    version, size, expected = spec
    place = WORK / 'addons'
    place.mkdir(parents=True, exist_ok=True)
    archive = place / (name + '.zip')
    if archive.is_file():
        blob = archive.read_bytes()
    elif offline or check:
        raise FileNotFoundError(archive)
    else:
        file = f"add-on-{name.replace('_', '-')}-v{version}.zip"
        url = f'https://extensions.blender.org/download/sha256:{expected}/{file}'
        req = urllib.request.Request(url, headers={'User-Agent': 'Blender/5.3 (Kazemachi build)'})
        print('Fetching', name, version, flush=True)
        with urllib.request.urlopen(req, timeout=120) as source:
            blob = source.read(size+1)
    if len(blob) != size or sha256(blob).hexdigest() != expected:
        raise ValueError('Archive differs from the official catalog: ' + name)
    with ZipFile(io.BytesIO(blob)) as zipped:
        manifest = tomllib.loads(zipped.read('blender_manifest.toml').decode('utf-8'))
        if (manifest['id'], manifest['version']) != (name, version):
            raise ValueError('Unexpected extension identity')
        if not archive.is_file():
            with archive.open('xb') as storage:
                storage.write(blob)
        dest = place / name
        if not dest.is_dir() and not check:
            tmp = Path(mkdtemp(prefix='loading-', dir=place))
            zipped.extractall(tmp)
            tmp.rename(dest)
        # Do not import locally modified add-ons by accident.
        for file in zipped.namelist():
            if file.endswith(('.py', '.toml', '.pyi')) and (dest / file).read_bytes() != zipped.read(file):
                raise ValueError(f'Changed extension file: {name}/{file}')
        print(manifest['name'], version, ', '.join(manifest['license']), 'OK')


def groves(check=False):
    source = WORK / 'dev'
    trees = [source / (name+'.npz') for name in SOURCES]
    files = trees + [source/'ridge.npy']
    if not all(f.is_file() for f in files) and not check:
        source.mkdir(parents=True, exist_ok=True)
        env = os.environ.copy()
        if sys.platform == 'darwin':
            env.update(MallocNanoZone='0', MallocXzone='0')
        subprocess.run([blender(), '-b', '--factory-startup', '--python-exit-code', '2',
                        '-P', SRC/'ecology.py'], check=True, cwd=ROOT, env=env)
    import numpy as np
    for file in trees:
        with np.load(file) as data:
            if set(data.files) != {'branch', 'tris', 'canopy'}:
                raise ValueError('Incomplete tree file: ' + file.name)
            if any(data[k].shape[1] != 3 or not len(data[k]) or not np.isfinite(data[k]).all()
                   for k in data.files):
                raise ValueError('Bad tree data: ' + file.name)
            if data['tris'].min() < 0 or data['tris'].max() >= len(data['branch']):
                raise ValueError('Tree topology: ' + file.name)
    hill = np.load(source/'ridge.npy')
    if hill.shape != (801, 801) or not np.isfinite(hill).all():
        raise ValueError('Invalid landscape')
    print(len(trees), 'tree templates and the ridge OK')


def verify(folder):
    expected = json.loads((folder/'map.json').read_text())['revision']
    digest = sha256()
    for file in sorted(folder.iterdir()):
        if file.suffix not in ('.kz', '.json', '.png') or file.name == 'map.json':
            continue
        with file.open('rb') as data:
            while block := data.read(1 << 20):
                digest.update(block)
    if expected != digest.hexdigest():
        raise ValueError('City files differ from the generated manifest')
    print('Kazemachi revision', expected, flush=True)


if __name__ == '__main__':
    cli = ArgumentParser()
    cli.add_argument('--offline', action='store_true', help='Use cached extension archives')
    modes = cli.add_mutually_exclusive_group()
    modes.add_argument('--build', action='store_true', help='Prepare inputs, build and audit the city')
    modes.add_argument('--check', action='store_true', help='Check existing extension, tree and city files')
    modes.add_argument('--detail', action='store_true', help='Rebuild the walkable detail pass from the existing base')
    args = cli.parse_args()
    if args.detail:
        from edition import publish
        publish()
        sys.exit(0)
    for name, spec in ADDONS.items():
        extension(name, spec, args.offline, args.check)
    groves(args.check)
    if args.build:
        subprocess.run([sys.executable, SRC/'assemble.py'], check=True, cwd=ROOT)
        subprocess.run([sys.executable, SRC/'director.py'], check=True, cwd=ROOT)
    if args.check or args.build:
        verify(DATA)
    if args.build:
        from edition import publish
        publish()
    if args.check:
        from edition import TOWN, location
        if (TOWN/'map.json').is_file():
            if location() != TOWN:
                raise ValueError('Detail pack is out of date, regenerate with --detail')
            verify(TOWN)
            world = json.loads((TOWN/'world.json').read_bytes())
            if 'tree/sakura/lane' in world['meshes']:
                from saplings import verify as verify_saplings
                verify_saplings(TOWN, world)
