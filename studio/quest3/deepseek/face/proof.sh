#!/usr/bin/env bash
# Review plates use only the camera renders. Each caption sits outside the image.
set -euo pipefail
out=$2/review
cd "$1"
font="/System/Library/Fonts/STHeiti Medium.ttc"
plate() {
  local name=$1 width=$2 cols=$3 rows=$4 labels=$5
  shift 5
  local idx=0 count=$((cols*rows)) size=$((width/24)) bar=$((width/8))
  local filter="scale=$width:-1:flags=lanczos,pad=iw:ih+$bar:0:0:color=0xf6f8fc"
  filter="$filter,tile=${cols}x${rows}:nb_frames=$count:padding=4:color=white"
  [[ $# -eq $count ]]
  if [[ -r "$font" ]]; then
    while IFS= read -r label; do
      local x=$((idx%cols*(width+4)+width/24)) y=$((idx/cols*(width+bar+4)+width+bar/2))
      filter="$filter,drawtext=fontfile=$font:text='$label':fontcolor=0x293853:fontsize=$size:x=$x:y=$y-text_h/2"
      idx=$((idx+1))
    done < <(echo "$labels" | tr '|' '\n')
    [[ $idx -eq $count ]]
  fi
  printf "file '%s'\n" "$@" > "$name.ffconcat"
  ffmpeg -v error -y -f concat -safe 0 -i "$name.ffconcat" -vf "$filter" -frames:v 1 "$out/$name.png"
}

plate Mix 520 3 2 'V2  直接叠加  ·  害羞闭眼|V2  直接叠加  ·  惊讶闭眼|V2  直接叠加  ·  害羞开口|V3  保留眉形|V3  收住眼睑|V3  放松唇线' \
  {before,after}-mix-{0..2}.png
plate Original 488 4 2 'V2   112  惊讶|V2   146  侧看|V2   160  闭眼|V2   179  微笑|V3   112  惊讶|V3   146  侧看|V3   160  闭眼|V3   179  微笑' \
  {before,after}-{112,146,160,179}.png
plate Mouth 432 4 3 '微笑|张口|圆口|释放|抿嘴|张口|圆口|释放|惊讶|张口|圆口|释放' mouth-{0..2}-{0..3}.png
label='36°|90°|斜俯  23°|斜仰  21°|近距  62 cm'
plate Views 398 6 4 "侧看|$label|害羞闭眼|$label|惊讶闭眼|$label|左眼眨眼|$label" view-{0..3}-{0..5}.png
plate Beats 400 4 1 '微笑|移开视线|惊讶|单侧眨眼' film-{009,029,067,122}.png

ffmpeg -v error -y -framerate 24 -i 'film-%03d.png' -framerate 24 -i 'clean-%03d.png' \
  -filter_complex '[0:v][1:v]hstack=inputs=2:shortest=1,scale=1600:800:flags=lanczos:out_color_matrix=bt709,format=yuv420p' \
  -c:v libx264 -preset medium -crf 15 -threads 4 -movflags +faststart -colorspace bt709 \
  -color_primaries bt709 -color_trc bt709 -an "$out/Face.mp4"
[[ $(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$out/Face.mp4") == 144 ]]

ffmpeg -v error -y -framerate 24 -i 'before-voice-%03d.png' -framerate 24 -i 'after-voice-%03d.png' \
  -filter_complex 'hstack=inputs=2:shortest=1,format=yuv420p' \
  -c:v libx264 -preset medium -crf 15 -threads 4 -movflags +faststart -an "$out/Mouth.mp4"
[[ $(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 "$out/Mouth.mp4") == 108 ]]
