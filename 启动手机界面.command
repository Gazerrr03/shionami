#!/bin/zsh
# 启动手机端界面模板（浏览器里的 390 × 844 竖屏预览）。
# 和「启动桌宠.command」一样：关掉终端窗口或按 Control + C 结束。
set -e
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi

if ! command -v node >/dev/null || ! command -v npm >/dev/null; then
  echo '请先安装 Node.js 24 LTS 和 npm。'
  exit 1
fi
if [[ ! -f node_modules/three/build/three.module.js ]]; then
  echo '正在安装项目依赖…'
  npm ci --no-audit --no-fund
fi

exec node mobile/serve.mjs --open
