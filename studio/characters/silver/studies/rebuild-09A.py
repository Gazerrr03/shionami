"""Rebuild the two editable painting studies with Blender 4.5. No frame renders."""
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
base = root / 'expressions-06B'
model = base / 'restored/Silver-Z7-F06B.blend'
blender = os.environ.get('BLENDER', 'blender')

def run(source, script, out, width, samples):
    subprocess.run([blender, '-b', '--factory-startup', '--disable-autoexec', source,
                    '--python-exit-code', '1', '-P', root/script, '--', out,
                    str(width), str(samples), 'save'], check=True)

if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python3 rebuild-09A.py NEW_DIRECTORY')
    out = Path(sys.argv[1]).resolve()
    if not model.is_file():
        subprocess.run([sys.executable, base/'restore.py'], check=True)
    out.mkdir(parents=True, exist_ok=False)
    run(model, 'glasshouse-09A0/build.py', out, 1536, 12)
    run(out/'Silver-09A0.blend', 'painting-09A1/paint.py', out, 896, 3)
    run(out/'Painting.blend', 'easel-09A2/easel.py', out, 896, 3)
    for file in ('Silver-09A0.blend', 'Painting.blend', 'Easel.blend'):
        if not (out/file).is_file():
            raise FileNotFoundError(file)
        print(out/file)
