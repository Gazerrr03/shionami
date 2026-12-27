#!/bin/zsh
set -e
cd "${0:A:h}/../.." || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
if ! command -v node >/dev/null; then
  echo '请先安装 Node.js 24 LTS。'
  exit 1
fi
if [[ ! -f node_modules/three/build/three.module.js || ! -d node_modules/vite ]]; then
  echo '正在本机安装引擎依赖…'
  npm ci --ignore-scripts --no-audit --no-fund
fi
exec node studio/kazemachi/open.mjs --open
