#!/bin/zsh
# 启动 deepseek娘 桌宠（Live2D 风格，Electron 透明置顶窗）。
# 和「启动潮间.command」一样：关掉窗口或按 Control + C 结束。
set -e
cd "$(dirname "$0")/pet"

# 某些 Electron/Terminal 环境会预设这个变量，导致 electron 退化成纯 Node。
unset ELECTRON_RUN_AS_NODE

if [ ! -x node_modules/electron/dist/Electron.app/Contents/MacOS/Electron ]; then
  echo "第一次启动桌宠，正在安装 Electron（约 100 MB）…"
  npm install --no-audit --no-fund
fi

exec npm start
