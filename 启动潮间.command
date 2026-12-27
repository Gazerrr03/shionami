#!/bin/zsh
# Finder starts this file outside the project with a minimal PATH.
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
set -e
export PORT=${PORT:-5173}
url="http://127.0.0.1:$PORT/"
shionami_ready() {
  [[ "$(/usr/bin/curl --noproxy '*' --max-time 2 -fs -H 'X-Mate: 1' "${url}api/health")" == shionami ]]
}
player_url() {
  if [[ "$1" != --home ]] && /usr/bin/curl --noproxy '*' --max-time 2 -fsI -H 'X-Mate: 1' "${url}api/health" | /usr/bin/grep -qi '^X-Shionami-Map: kazemachi'; then
    echo "${url}?town=1"
  else
    echo "$url"
  fi
}
if shionami_ready; then
  if [[ "$1" == --quest ]]; then exec node scripts/quest.mjs; fi
  echo "潮间已经打开  $(player_url "$1")"
  if [[ "$1" != --no-open ]]; then /usr/bin/open "$(player_url "$1")"; fi
  exit 0
fi
if ! command -v npm >/dev/null || ! node -e 'const [major,minor]=process.versions.node.split(".").map(Number);process.exit(major>22||major===22&&minor>=19?0:1)' ; then
  echo '请先安装 Node.js 24 LTS，然后重新打开潮间。'
  exit 1
fi
if [[ ! -x node_modules/.bin/tsc || ! -f node_modules/@earendil-works/pi-agent-core/dist/index.js ]]; then
  echo '首次运行，正在安装项目依赖…'
  npm ci --no-fund --no-audit
fi
if ! node --env-file-if-exists=.env scripts/check-voice.mjs model || [[
      ! -s .local/speech/sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03/tokens.txt ||
      ! -f .local/speech/sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03/model.int8.onnx ||
      ! -x .local/llama/llama-server ||
      ( ! -f .local/llama/qwen-4b.gguf && ! -f .local/llama/qwen.gguf ) ]]; then
  echo '正在补齐缺少的本机模型，请保持联网。'
  npm run models
fi
if ! node --env-file-if-exists=.env scripts/check-voice.mjs; then
  echo '中文参考声缺失或参数有误。请运行 npm run voice:status 查看当前角色的语音依赖。中文暂用字幕。'
fi
if [[ ! -r dist/index.html || -n "$(find src shared studio/engine public assets/scenes assets/mates index.html vite.config.mjs package-lock.json -newer dist/index.html -print -quit)" ]]; then
  echo '正在准备潮间…'
  npm run build
fi
if [[ -s .work/kaze/town/map.json && "$1" != --home ]]; then
  node server/vista/prepare.mjs --optional
fi
if [[ "$1" == --quest ]]; then
  exec node scripts/quest.mjs --start
fi
if [[ "$1" != --no-open ]]; then
  (
    for attempt in {1..60}; do
      if shionami_ready; then /usr/bin/open "$(player_url "$1")"; exit 0; fi
      /bin/sleep .25
    done
    echo '没有自动打开页面。请查看上方启动情况。'
  ) &
fi
echo '按 Control + C 关闭潮间，结束后最近的对话会消失。'
exec node --env-file-if-exists=.env server/start.mjs
