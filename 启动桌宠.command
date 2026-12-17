#!/bin/zsh
# 启动 deepseek娘 桌宠（Live2D 风格，Electron 透明置顶窗）。
# 和「启动潮间.command」一样：关掉窗口或按 Control + C 结束。
set -e
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi

# 某些 Electron/Terminal 环境会预设这个变量，导致 electron 退化成纯 Node。
unset ELECTRON_RUN_AS_NODE

if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo '请先安装 Node.js 24 LTS 和 npm。'
  exit 1
fi
if [[ ! -f node_modules/three/build/three.module.js ]]; then
  echo '正在安装项目依赖…'
  npm ci --no-audit --no-fund
fi

cd pet
if [[ ! -x node_modules/.bin/electron ]]; then
  echo "第一次启动桌宠，正在安装 Electron（约 100 MB）…"
  npm ci --no-audit --no-fund
fi

exec npm start
