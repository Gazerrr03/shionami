#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p .local/{speech,llama}
download() {
  local file="$1" url="$2" checksum="$3"
  curl -fL --retry 3 --connect-timeout 15 -C - -o "$file.part" "$url"
  if ! echo "$checksum  $file.part" | shasum -a 256 -c -; then
    rm -f "$file.part"
    echo '下载内容校验失败，已移除未通过校验的文件。请重试。' >&2
    exit 1
  fi
  mv "$file.part" "$file"
}
speech() {
  local archive=".local/$2.tbz2"
  if [ ! -s ".local/speech/$2/tokens.txt" ] || [ ! -s ".local/speech/$2/$4" ]; then
    download "$archive" "https://github.com/k2-fsa/sherpa-onnx/releases/download/$1/$2.tar.bz2" "$3"
    tar -xjf "$archive" -C .local/speech
    rm "$archive"
  fi
}
speech asr-models sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03 f3ad1814fea34c407eab0cc3df6f6b625419ac9a60d8aebd8efe772a8e85ef67 model.int8.onnx
if ! node scripts/check-voice.mjs model; then
  if ! command -v uv >/dev/null; then
    echo "安装本机语音需要 uv。请先安装 uv，再重新打开潮间。" >&2
    exit 1
  fi
  if [ ! -x .local/speech/tts-venv/bin/python ]; then
    uv venv .local/speech/tts-venv --python 3.12
  fi
  uv pip install --python .local/speech/tts-venv/bin/python mlx-audio==0.6.10 soundfile
  model=$(node --input-type=module -e "import { chineseModel } from './server/voices.mjs'; console.log(chineseModel)")
  .local/speech/tts-venv/bin/python -c 'import sys; from huggingface_hub import snapshot_download; snapshot_download(sys.argv[1])' "$model"
  node scripts/check-voice.mjs model
fi
if [ "${1:-}" = "--local" ]; then
  if [ "$(uname -sm)" != 'Darwin arm64' ]; then echo 'Install llama.cpp manually on this platform.'; exit 1; fi
  if [ ! -f .local/llama/llama-server ]; then
    download .local/llama.tar.gz 'https://github.com/ggml-org/llama.cpp/releases/download/b12977/llama-b12977-bin-macos-arm64.tar.gz' 3eca6041c3a4e1a42c56136c34b88c55f5dc52028b8947f3e688548de1d7b1c9
    tar -xzf .local/llama.tar.gz --strip-components 1 -C .local/llama
    rm .local/llama.tar.gz
  fi
  if [ "${COMPANION_SIZE:-}" = 2b ]; then
    if [ ! -f .local/llama/qwen.gguf ]; then
      download .local/llama/qwen.gguf 'https://www.modelscope.cn/models/unsloth/Qwen3.5-2B-GGUF/resolve/master/Qwen3.5-2B-Q4_K_M.gguf' aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223
    fi
  elif [ ! -f .local/llama/qwen-4b.gguf ]; then
    download .local/llama/qwen-4b.gguf 'https://www.modelscope.cn/models/unsloth/Qwen3.5-4B-GGUF/resolve/master/Qwen3.5-4B-Q4_K_M.gguf' 00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4
  fi
fi

echo "本机模型已就绪。可另用 npm run voice:lines 预生成固定台词。"
