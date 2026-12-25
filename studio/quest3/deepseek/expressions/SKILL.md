---
name: deepseek-expression-author
description: 将 Mate的情绪转折编成可审看的表情草稿，判断能否复用、微调或需要补充造型，并用本机 Head V3 预览。
---

# 从情绪到样片

先确认第一眼应该看出什么、哪里发生转折、最后还剩多少。只用合成场景，不取玩家对话。对照 `remembered.json` 和创作者指定的旧稿，按以下顺序判断。

1. 需要鼓腮、吐舌等未提供的造型，记录 `missing` 和具体缺口，停止出稿。眨眼、语音开口和身体动作也不能写入表演。
2. 语境和演法都合适，按意图或 id 复用，记录 `reuse`。换一种说法不需要新版本。
3. 只想轻一点、强一点、慢一点或快一点，用 `--base` 指向上一版，记录 `variation`。保留原拍点和语境，核对来源与版本。
4. 需要不同的情绪转折，记录 `new`。从开心、装作不在意、惊讶、害羞、松了口气中选两种，用「先…再…」或「明明…却…」表达。无法准确概括时请创作者澄清，不把词表之外的意图判为造型缺失。

从仓库根目录运行。每次使用新输出目录。省略 `--model` 只做创作。渲染需要 #8 的 `layerFace`、Blender 和带 libx264 的 FFmpeg，可用 `BLENDER`、`FFMPEG` 指定可执行文件。

```sh
dir=studio/quest3/deepseek/expressions
node --experimental-strip-types "$dir/author.mjs" '明明开心却装作不在意' --model "assets/mates/whale-01/models/avatar.glb" --out .work/happy
node --experimental-strip-types "$dir/author.mjs" '轻一点' --base "$dir/remembered.json" --out .work/lighter
node --experimental-strip-types "$dir/author.mjs" '鼓腮' --out .work/missing
node --experimental-strip-types "$dir/preview.mjs" .work/happy/draft.json "assets/mates/whale-01/models/avatar.glb" .work/replay
```

模型参数可传当前 `avatar.glb` 或本机 `.blend`/`.glb`。也可调用 `composeDraft(direction, base?)` 和 `await preview(skill, model, out)`。理由在 `decision.json`。有候选时另存通过 `checkSkill` 的 `draft.json`，始终保持草稿状态，不注册到日常对话。

先读 `example`，核对触发线索与 `avoid`。在 `preview/preview.mp4` 比较同一时刻的正面、左右 36° 和力度上下限，用 `beat-*.png` 查每拍瞬间。`preview.json` 保留模型指纹、时序、力度及面部权重，`omitted` 标明未展示的部位。样片只看脸，交给创作者判断是否传达了预期。
