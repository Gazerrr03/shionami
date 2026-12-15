#!/usr/bin/env bash
# Usage: bash studio/quest3/deepseek/face/build.sh [source-folder] [new-folder] [--proof]
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
base="$scripts/../../../../output/quest3/deepseek/tripo"
source_dir=$(cd "${1:-$base/head-v2}" && pwd -P)
dest=${2:-$base/head-v3}
if [[ -e "$dest" ]]; then
  echo "Choose a new output directory to preserve the existing study: $dest" >&2
  exit 1
fi
blender=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
if [[ ! -x "$blender" ]]; then blender=$(command -v blender); fi
if [[ ${3:-} == --proof ]]; then
  command -v ffmpeg >/dev/null
  command -v ffprobe >/dev/null
elif [[ -n ${3:-} ]]; then
  echo "Expected --proof" >&2
  exit 1
fi
work=$(mktemp -d "${TMPDIR:-/tmp}/deepseek-face.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$dest/review"
out=$(cd "$dest" && pwd -P)
run_blender() {
  local folder=$1 script=$2
  shift 2
  "$blender" -b --factory-startup --disable-autoexec --python-exit-code 1 "$folder/DeepSeek.blend" -P "$scripts/$script.py" -- "$work" "$@"
}
node --experimental-strip-types "$scripts/samples.mjs" "$work" "$out"
run_blender "$source_dir" build "$out"
node --experimental-strip-types "$scripts/export.mjs" "$work" "$source_dir" "$out"
run_blender "$out" controls "$out"
run_blender "$out" geometry "$out"
node --experimental-strip-types "$scripts/verify.mjs" "$work" "$source_dir" "$out"
if [[ ${3:-} == --proof ]]; then
  run_blender "$source_dir" render before
  for mode in after views film; do run_blender "$out" render "$mode"; done
  bash "$scripts/proof.sh" "$work" "$out"
fi
echo "DeepSeek face ready in $out"
