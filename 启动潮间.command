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
if shionami_ready; then
  if [[ "$1" == --quest ]]; then exec node scripts/quest.mjs; fi
  echo "潮间已经打开  $url"
  if [[ "$1" != --no-open ]]; then /usr/bin/open "$url"; fi
  exit 0
fi
# A pre-rename server is still serving its own UI and unsaved recent turns.
if [[ "$(/usr/bin/curl --noproxy '*' --max-time 2 -fs -H 'X-Mio: 1' "${url}api/health")" == shionami ]]; then
  echo "旧版潮间还在运行  $url"
  echo '请先收藏想留下的对话，在原启动窗口按 Control + C 停止，再重新启动以使用伴侣改名。'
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
if [[ ! -r dist/index.html || -n "$(find src public assets/scenes assets/mates index.html vite.config.mjs package-lock.json -newer dist/index.html -print -quit)" ]]; then
  echo '正在准备小屋…'
  npm run build
fi
if [[ "$1" == --quest ]]; then
  exec node scripts/quest.mjs --start
fi
if [[ "$1" != --no-open ]]; then
  (
    for attempt in {1..60}; do
      if shionami_ready; then /usr/bin/open "$url"; exit 0; fi
      /bin/sleep .25
    done
    echo '没有自动打开页面。请查看上方启动情况。'
  ) &
fi
echo '按 Control + C 关闭潮间，结束后最近的对话会消失。'
exec node --env-file-if-exists=.env server/start.mjs
