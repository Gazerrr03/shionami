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
if [ "${1:-}" = "--streaming" ]; then
  speech asr-models sherpa-onnx-streaming-zipformer-small-ctc-zh-int8-2025-04-01 b3b309f7ce4a737195fcc6963ea19b0653a7d3401580af5ae0d3e284cbb71f0b model.int8.onnx
  exit 0
fi
if [ "${1:-}" = "--ja" ]; then
  japanese_status() {
    if node --env-file-if-exists=.env scripts/check-voice.mjs ja; then
      echo '日语模型和参考声已安装。请重启潮间。'
    else
      echo '日语模型已安装。请按「对话与行为」准备当前角色的日语参考声后重启潮间。'
    fi
  }
  if node --env-file-if-exists=.env scripts/check-voice.mjs ja-model; then
    japanese_status
    exit 0
  fi
  if ! command -v uv >/dev/null; then
    echo '请先安装 uv，再运行 npm run models:ja。' >&2
    exit 1
  fi
  dir=.local/speech/gpt-sovits
  py="$dir/.venv/bin/python"
  if [ ! -x "$py" ]; then uv venv "$dir/.venv" --python 3.12; fi
  uv pip install --python "$py" torch==2.12.1 transformers==4.57.6 torchmetrics==1.5.0 \
    pyopenjtalk-plus==0.4.1.post10 x-transformers==2.34.7 numpy==1.26.4 scipy==1.17.1 soundfile==0.14.0 onnxruntime==1.23.2
  revision=6d51ffceafbf240145619af4c92408a6e54b7924
  if [ ! -s "$dir/source/GPT_SoVITS/module/models.py" ]; then
    download "$dir/source.tgz" "https://codeload.github.com/RVC-Boss/GPT-SoVITS/tar.gz/$revision" \
      32c5bf28503d1a79862300fa81f8a439e96d1ae37a52a404e30c517827026af6
    mkdir -p "$dir/source"
    tar -xzf "$dir/source.tgz" --strip-components 1 -C "$dir/source"
    rm "$dir/source.tgz"
  fi
  base=https://huggingface.co/lj1995/GPT-SoVITS/resolve/8f8857563c040d542de108a2c18b0425abd6c9c5
  mkdir -p "$dir/weights/chinese-hubert-base" "$dir/weights/gsv-v2final-pretrained"
  japanese_weight() {
    if ! echo "$2  $dir/weights/$1" | shasum -a 256 -c - >/dev/null 2>&1; then
      download "$dir/weights/$1" "$base/$1?download=true" "$2"
    fi
  }
  japanese_weight chinese-hubert-base/config.json c3e5060a1277e0f078cc6be9da4528a605dba6ece93018981fe2c820e5c7b103
  japanese_weight chinese-hubert-base/pytorch_model.bin 24164f129c66499d1346e2aa55f183250c223161ec2770c0da3d3b08cf432d3c
  japanese_weight gsv-v2final-pretrained/s1bert25hz-5kh-longer-epoch=12-step=369668.ckpt 732f94e63b148066e24c7f9d2637f3374083e637635f07fbdb695dee20ddbe1f
  japanese_weight gsv-v2final-pretrained/s2G2333k.pth 924fdccaa3c574bf139c25c9759aa1ed3b3f99e19a7c529ee996c2bc17663695
  ja_audio=$(node --env-file-if-exists=.env --input-type=module -e "import { japaneseRefAudio } from './server/voices.mjs'; console.log(japaneseRefAudio ?? '')")
  ja_meta=$(node --env-file-if-exists=.env --input-type=module -e "import { japaneseRefMeta } from './server/voices.mjs'; console.log(japaneseRefMeta ?? '')")
  if [ -s "$ja_audio" ] && { [ -z "$ja_meta" ] || [ -s "$ja_meta" ]; }; then
    "$py" -c 'import sys; sys.path.insert(0, "server"); from japanese import load; load(*sys.argv[1:])' "$dir" "$ja_audio" "$ja_meta"
  else
    "$py" -c 'import sys; sys.path.insert(0, "server"); import japanese'
  fi
  echo "$revision" > "$dir/.ready"
  japanese_status
  exit 0
fi

speech asr-models sherpa-onnx-zipformer-ctc-zh-int8-2025-07-03 f3ad1814fea34c407eab0cc3df6f6b625419ac9a60d8aebd8efe772a8e85ef67 model.int8.onnx
# Keep final recognition usable if only the optional streaming download fails.
bash scripts/setup-models.sh --streaming || echo '流式字幕模型未安装，将使用分段预览和整句识别。' >&2
if ! node --env-file-if-exists=.env scripts/check-voice.mjs model; then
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
  node --env-file-if-exists=.env scripts/check-voice.mjs model
fi
if [ "${1:-}" = "--local" ]; then
  if [ "$(uname -sm)" != 'Darwin arm64' ]; then echo 'Install llama.cpp manually on this platform.'; exit 1; fi
  if [ ! -f .local/llama/llama-server ]; then
    download .local/llama.tar.gz 'https://github.com/ggml-org/llama.cpp/releases/download/b12977/llama-b12977-bin-macos-arm64.tar.gz' 3eca6041c3a4e1a42c56136c34b88c55f5dc52028b8947f3e688548de1d7b1c9
    tar -xzf .local/llama.tar.gz --strip-components 1 -C .local/llama
    rm .local/llama.tar.gz
  fi
  # 默认不下载本地对话权重（Qwen3.5-4B）。只有显式设置 COMPANION_SIZE=2b 时才补 2B。
  if [ "${COMPANION_SIZE:-}" = 2b ]; then
    if [ ! -f .local/llama/qwen.gguf ]; then
      download .local/llama/qwen.gguf 'https://www.modelscope.cn/models/unsloth/Qwen3.5-2B-GGUF/resolve/master/Qwen3.5-2B-Q4_K_M.gguf' aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223
    fi
  fi
fi

echo "本机模型已就绪。可另用 npm run voice:lines 预生成固定台词。"
