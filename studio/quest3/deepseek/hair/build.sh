#!/usr/bin/env bash
# Export in an isolated staging directory, keeping the assembly and its V5 scripts intact.
set -euo pipefail
s=$(cd "$(dirname "$0")" && pwd)
cd "$s/../../../.."
base="$PWD/output/quest3/deepseek/tripo"
w=${1:-"$PWD/.work/deepseek-strands"}
mkdir -p "$w"/{src,work,qa}
w=$(cd "$w" && pwd)
bl=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
if [[ ! -x "$bl" ]]; then bl=$(command -v blender); fi
node --experimental-strip-types "$s/bake.mjs" "$base/assembled/DeepSeek.glb" "$w/angles.json"
# Adapt the old local exporter to one additional vertex-colour layer and 13 bones.
python3 - "$base/body-v5/src" "$w/src" <<'PY'
from pathlib import Path
import sys
src, dst = map(Path, sys.argv[1:])
for name in ['pack.mjs','ground.mjs','export.py']:
    contents=(src/name).read_text()
    if name=='export.py':
        contents=contents.replace("node.name=='Hair | Gleam'", "node.name in ('Hair | Gleam','Hair | Silk')")
        contents=contents.replace("accent.name=='Hair | Gleam'", "accent.name in ('Hair | Gleam','Hair | Silk')")
        contents=contents.replace("layer_name='Shine'", "layer_name='Silk' if accent.name=='Hair | Silk' else 'Shine'")
        assert contents.count('Hair | Silk')==3
    else:
        assert contents.count(',98)')==1
        contents=contents.replace(',98)',',111)')
    (dst/name).write_text(contents)
PY
"$bl" -b --factory-startup --python-exit-code 1 "$base/assembled/DeepSeek.blend" -P "$s/strands.py" -- "$w"
"$bl" -b --factory-startup --python-exit-code 1 "$w/DeepSeek-Body-V5.blend" -P "$w/src/export.py" -- "$w/work"
node "$w/src/pack.mjs" "$w/work"
node "$w/src/ground.mjs"
"$bl" -b --factory-startup --python-exit-code 1 "$w/DeepSeek-Body-V5.blend" -P "$s/check.py" -- "$w/qa/contact.json"
