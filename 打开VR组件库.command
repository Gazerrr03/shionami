#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
url="http://127.0.0.1:5192/"
vr_editor_ready() {
  /usr/bin/curl --noproxy '*' --max-time 1 -fs -H 'X-VR-UI: 1' "${url}api/glass" | /usr/bin/grep -q '"transparency"'
}
if vr_editor_ready; then
  echo "潮间 VR 组件库已启动  $url"
  if [[ "$1" != --no-open ]]; then /usr/bin/open "$url"; fi
  exit 0
fi
if ! command -v node >/dev/null || [[ ! -d node_modules/vite ]]; then
  echo '请先按 README 安装 Node.js 和项目依赖。'
  exit 1
fi
if [[ "$1" != --no-open ]]; then
  (
    for attempt in {1..240}; do
      if vr_editor_ready; then /usr/bin/open "$url"; exit 0; fi
      sleep 0.25
    done
  ) &
fi
echo '首次使用需要准备预览。按 Control + C 可关闭编辑器，已应用的外观会保留。'
exec node studio/ui/server.mjs
