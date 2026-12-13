#!/bin/bash
# Editing tools only. The game never needs FFmpeg to run.
set -e
if [[ -n "$FFMPEG" && ! "$FFMPEG" -ef "$0" ]]; then exec "$FFMPEG" "$@"; fi
local_bin=".work/tools/node_modules/@ffmpeg-installer/darwin-arm64/ffmpeg"
if [[ -x "$local_bin" ]]; then exec "$local_bin" "$@"; fi
if command -v ffmpeg >/dev/null && ffmpeg -version >/dev/null 2>&1; then exec ffmpeg "$@"; fi
echo '未找到可运行的 FFmpeg。可用 FFMPEG 指定路径。Apple Silicon 上也可在工程内单独安装编辑工具。' >&2
echo 'npm install --prefix .work/tools --no-save @ffmpeg-installer/darwin-arm64@4.1.5' >&2
exit 1
