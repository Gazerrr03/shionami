#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
export MATE_CONSOLE_PORT=${MATE_CONSOLE_PORT:-5190}
base="http://localhost:$MATE_CONSOLE_PORT/"
url="${base}#vr-ui"
mate_console_ready() {
  [[ "$(/usr/bin/curl --noproxy '*' --max-time 1 -fs -H 'X-Mate-Console: 1' "${base}api/health")" == '{"service":"mate-console"}' ]]
}
if mate_console_ready; then
  echo "潮间 · Mate 控制台（VR 界面）已打开  $url"
  if [[ "$1" != --no-open ]]; then /usr/bin/open "$url"; fi
  exit 0
fi
if ! command -v node >/dev/null || [[ ! -d node_modules/vite ]]; then
  echo '请先按 README 安装 Node.js 和项目依赖。'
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
echo '首次打开 VR 界面会准备预览资源。按 Control + C 可关闭控制台，已应用的外观会保留。'
exec node server/mate-console.mjs --vr-ui
