#!/bin/bash
# One pinned set of authoring weights, never served to the game. Images stay local.
set -euo pipefail
cd "$(dirname "$0")/../../.."
mkdir -p .work/quest-v2/generative
cd .work/quest-v2/generative
rev=3a761b539b29fe4ff64714813aa9560fd66f5de0
url=https://huggingface.co/tencent/Hunyuan3D-2mv/resolve/$rev
sha=d36f5881bcdc56726b73e517cd444c13c60732431622da7268145355c8d38e9c
model=model.fp16.safetensors
download() {
    curl --retry 4 --connect-timeout 18 --speed-limit 2048 --speed-time 75 -fsSL "$@"
}
download "$url/LICENSE" -o LICENSE
download "$url/hunyuan3d-dit-v2-mv/config.yaml" -o config.yaml
if ! test -e "$model"; then
    download --continue-at - "$url/hunyuan3d-dit-v2-mv/$model?download=true" -o "$model.part"
    echo "$sha  $model.part" | shasum -a 256 --check
    mv "$model.part" "$model"
else
    echo "$sha  $model" | shasum -a 256 --check
fi
