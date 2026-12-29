#!/bin/zsh
# Finder starts this file outside the project with a minimal PATH.
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
if ! command -v node >/dev/null; then
  echo '请先安装 Node.js 24 LTS，然后重新打开潮间。'
  exit 1
fi
exec node server/launch.mjs "$@"
