# 白银 08B2 · 难过、空洞与温柔日常

沿用 [08B](../performance-08B/study.md) 的礼服和发型，保留 19 条原动画。原来那段“破碎”归入「难过」。在帝国时期的梦境里，另试一版情绪几乎不外露的「空洞」。

## 怎样看出区别

先把对比片停在 3.15 秒。左边直接取 08B 的原表演，低头、闭眼和眉间的变化都留着。右边让视线停在略低处，减弱眼中反光，压低肩膀起伏。默看这一段，再开声音听第二次问话。台词与原始音轨相同，差别来自眉眼、姿态与反光的组合。10.68 秒开始过渡，12 秒起两边都回到原来的梦醒镜头。

| 使用场景 | GLB 动画 | 时长 |
| --- | --- | --- |
| 难过，原版三次问话 | 08B Question | 14.6 秒 |
| 梦醒前的空洞，三次问话 | 08B2 Hollow | 14.6 秒 |
| 单独使用难过或空洞 | 08B2 Sad、08B2 Vacant | 各 11 秒 |
| 日常三段 | 08B2 Tea、Team、Sleep | 7.8、10.6、7.3 秒 |

两条无台词动作去掉开口与圆唇，保留呼吸，末尾约 0.73 秒回到中性。GLB 只含动作，声音在预览和本地媒体里。要调整空洞感，先试 score.py 中的 LookDown 或 FadeGlint，每次只调一项，再回到 3.15 秒比较。

## 日常原声

三次问话沿用 08A4 的 20、21、23。日常选自本地保存的 [2021 年活动录屏 P5](https://www.bilibili.com/video/BV1PwS4B6E1e/?p=5) 和 [P6](https://www.bilibili.com/video/BV1PwS4B6E1e/?p=6)。配音归属沿用合集作者的姜广涛标注，未逐句独立核实。未合成新语音。

| 在合辑中的位置 | 内容 | 本地源文件与起止秒数 |
| --- | --- | --- |
| 0.0 秒 | 在想什么、安神茶，两句重新剪接 | alt5 425.72–427.04、381.32–386.59 |
| 7.8 秒 | 一起组队 | alt5 450.06–459.66 |
| 18.4 秒 | 再睡一会儿 | alt5 437.25–443.52 |
| 单独留存 | 承认小失误、想到小时候 | alt5 394.17–397.58、alt6 134.43–138.62 |

## 本地复现

把本目录脚本复制到工作区的 work/silver08b2，进入该目录。需要 Python 3、NumPy、SciPy、FFmpeg、Node、Playwright 和 Chrome。将 repo 设为项目根目录。以下输入保留在仓库外。

- ../../outputs/Silver-DRESS-Z7-F08B.glb
- ../silver08b/score.json、Question.wav、Question.mp4
- ../silver08a4/alt5.wav、alt6.wav，24 kHz 单声道

```sh
export SILVER_ATELIER="$repo/studio/characters/silver/atelier-QV"
export FFMPEG="$(command -v ffmpeg)"
python3 score.py
python3 build.py
python3 check.py
node render.cjs all
python3 encode.py
python3 test_audio.py
python3 pack.py
node ui.cjs
```

检查原动画通道数值、梦醒段、无台词动作、唇部间距、音轨偏移和离线页播放。新增 1,209 帧有声镜头和 660 帧独立无台词动作。口型按音量包络与手调节奏驱动，尚未逐音素校正，未接入家园运行时。
