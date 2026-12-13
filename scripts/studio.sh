#!/bin/bash
# Authored source lives in studio/*.py and studio/art. Generated files are replaceable.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${BLENDER:=/Applications/Blender.app/Contents/MacOS/Blender}"
: "${THREADS:=5}"
: "${FFMPEG:=scripts/ffmpeg.sh}"
run_blender(){
  local file="$1"
  shift
  "$BLENDER" -b --factory-startup --python-exit-code 1 -t "$THREADS" -P "studio/$file.py" -- "$@"
}
sample_take(){
  local film="${1:-evening}"
  if [[ -f .local/speech/vits-melo-tts-zh_en/model.onnx ]]; then
    node --experimental-strip-types scripts/prepare-lines.mjs
  else
    echo "没有本机语音模型。时间轴不会包含人声。"
  fi
  if [[ "$film" == window ]]; then
    node --experimental-strip-types scripts/recital.mjs
    node --experimental-strip-types scripts/recital-take.mjs
  else
    node --experimental-strip-types scripts/take.mjs
  fi
}
film="${2:-evening}"
case "${1:-all}" in
  stills)
    shift
    run_blender stills "$@"
    ;;
  house|mio)
    id="$1"
    shift
    if [[ "$id" == house ]]; then run_blender build "$@"; else run_blender mio "$@"; fi
    if [[ "$id" == house && " $* " == *" check "* ]]; then exit 0; fi
    node scripts/pack.mjs "$id"
    ;;
  all|final)
    mode="${1:-all}"
    if [[ "$mode" == final ]]; then
      run_blender build final all
      run_blender mio final portrait threequarter full blink profile
    else
      run_blender build final
      run_blender mio final
    fi
    node scripts/pack.mjs
    npm run rex
    sample_take
    if [[ "$mode" == final ]]; then run_blender rig all; run_blender take final all
    else run_blender rig; run_blender take
    fi
    sample_take window
    if [[ "$mode" == final ]]; then run_blender take window final all
    else run_blender take window
    fi
    ;;
  take)
    shift
    sample_take
    run_blender take "$@"
    ;;
  window)
    shift
    sample_take window
    run_blender take window final "$@"
    ;;
  prints)
    shift
    run_blender cinema prints "$@"
    ;;
  rig)
    shift
    npm run rex
    run_blender rig "$@"
    ;;
  movie|resume|encode)
    case "$film" in
      evening|window) ;;
      *) echo 'Choose evening or window' >&2; exit 2 ;;
    esac
    "$FFMPEG" -version >/dev/null
    if [[ "$1" == movie ]]; then run_blender cinema "$film" mix render again
    elif [[ "$1" == resume ]]; then run_blender cinema "$film" mix render
    fi
    node scripts/encode.mjs "$film"
    ;;
  *)
    echo 'usage: npm run studio -- all|final|house|stills|mio|rig|take|window|prints|movie|resume|encode [evening|window]'
    exit 2
    ;;
esac
