#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
export MATE_CONSOLE_PORT=${MATE_CONSOLE_PORT:-5190}
url="http://localhost:$MATE_CONSOLE_PORT/"
mate_console_ready() {
  [[ "$(/usr/bin/curl --noproxy '*' --max-time 1 -fs -H 'X-Mate-Console: 1' "${url}api/health")" == '{"service":"mate-console"}' ]]
}
if mate_console_ready; then
  echo "Mate 控制台已经打开  $url"
  if [[ "$1" != --no-open ]]; then /usr/bin/open "$url"; fi
  exit 0
fi
if ! command -v node >/dev/null || [[ ! -d node_modules/@earendil-works/pi-schema ]]; then
  echo '请先按 README 安装 Node.js 和项目依赖。控制台无需下载语音或对话模型。'
  exit 1
fi
if [[ "$1" != --no-open ]]; then
  (
    for attempt in {1..40}; do
      if mate_console_ready; then /usr/bin/open "$url"; exit 0; fi
      sleep 0.25
    done
  ) &
fi
exec node server/mate-console.mjs
