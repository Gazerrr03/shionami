#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url=http://127.0.0.1:5199
online() {
  curl -fs --max-time 1 "$url/status" | grep -q '白银提督'
}
if online; then
  open "$url/"
  exit 0
fi
if ! command -v node >/dev/null;then
  echo '需要 Node.js 22.16 或以上版本。'
  exit 1
fi
(
  for n in {1..50};do
    if online; then open "$url/";exit 0;fi
    sleep .35
  done
) &
echo '关闭这个终端会停止本次启动的画室。'
exec node server.mjs
