#!/usr/bin/env bash
# Run from a checkout with local Tripo inputs, Blender, Node and FFmpeg.
set -euo pipefail
s=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$s/../../../.." && pwd)
base="$root/output/quest3/deepseek/tripo"
dest=${1:-"$base/assembled"}
if [[ -e "$dest" ]]; then
  echo "Use a fresh destination to preserve the existing assembly: $dest" >&2
  exit 1
fi
bl=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
if [[ ! -x "$bl" ]]; then bl=$(command -v blender); fi
mkdir -p "$root/.work"
w=$(mktemp -d "$root/.work/deepseek-assembly.XXXXXXXX")
trap 'test -d "$w" && rm -r "$w"' EXIT
# Keep V5's export conventions inside the temporary folder. The old review
# model is never read. All exports come from this newly assembled scene.
mkdir -p "$w/src" "$w/work" "$w/qa" "$w/preview"
for f in export.py pack.mjs ground.mjs palettes.mjs runtime.py check.py; do
  cp "$base/body-v5/src/$f" "$w/src/"
done
model="$w/DeepSeek-Body-V5.blend"
run_blender() {
  local file=$1 script=$2
  shift 2
  "$bl" -b --factory-startup --python-exit-code 1 "$file" -P "$script" -- "$@"
}
node --experimental-strip-types "$s/timing.mjs" "$base/body-v5/reference/Performance.json" "$w/timing.json"
run_blender "$base/head-v3/DeepSeek.blend" "$s/assemble.py" "$base/body-v5/DeepSeek-Body-Tail-V5.blend" "$w/timing.json" "$model"
run_blender "$model" "$s/check.py" "$w"
run_blender "$model" "$w/src/export.py" "$w/work"
node "$w/src/pack.mjs" "$w/work"
node "$w/src/ground.mjs"
node "$w/src/palettes.mjs"
run_blender "$model" "$w/src/runtime.py" 1
node --experimental-strip-types "$s/verify.mjs" "$base" "$w"
for mode in stills film; do
  run_blender "$model" "$s/preview.py" "$w/render" "$mode"
done
ffmpeg -v error -y -i "$w/render/body-%d.png" -vf 'scale=500:-1:flags=lanczos,tile=4x1:padding=4:color=white' -frames:v 1 "$w/preview/Views.png"
ffmpeg -v error -y -i "$w/render/head-%d.png" -vf 'scale=440:-1:flags=lanczos,tile=4x1:padding=4:color=white' -frames:v 1 "$w/preview/Face.png"
ffmpeg -v error -y -framerate 24 -i "$w/render/shot-%03d.png" -frames:v 288 -vf 'scale=800:1000:flags=lanczos:out_color_matrix=bt709,format=yuv420p' -c:v libx264 -threads 4 -preset medium -crf 15 -movflags +faststart -colorspace bt709 -color_primaries bt709 -color_trc bt709 -an "$w/preview/DeepSeek.mp4"
mkdir -p "$dest"
cp "$model" "$dest/DeepSeek.blend"
cp "$w/DeepSeek-Body-V5.glb" "$dest/DeepSeek.glb"
cp "$base/body-v5/reference/ReActIdle-LICENSE.txt" "$s/README.md" "$dest/"
cp -R "$w/qa" "$w/preview" "$dest/"
