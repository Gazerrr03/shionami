# Quest 3 双向中文语音 · 方案 A

**状态**　**已归档（2026-12-29）。** 项目已改走 PC 串流渲染路线（见近期 Windows PCVR 与 Kazemachi 推进），不再推进 Quest 3 端侧同时承载 3D 与本地 Qwen3-TTS 的原生实现。原实验分支 `codex/quest3-speech-hill`（基于 `3160cb0`）中的设备无关测量结论、数据与复算脚本归档在本目录；游戏仍保留正式语音路径。

**问题**　让 Mate 在文字还没写完时就开口，同时持续播放、跟上生成进度，并能被打断。关注 Pi 给出首段和后文的间隔、音频缓冲、CPU 与 GPU 和 3D 渲染争用。

| 检查 | 环境与测量起点 | 已有证据 |
| --- | --- | --- |
| 独立合成 | Quest 3 热机，固定文字流，测预计输出，排除语音识别和实际扬声器 | 三项同轮达标 14/14。见[研究提案 #38](https://github.com/Gazerrr03/shionami/pull/38) |
| 游戏模拟 | Apple Silicon Mac，真实 Pi 与 Qwen，Chrome 双目模拟，首声从可朗读文字计时 | 两批热机 4/8 同轮达标（`simulator.json`）。见[模拟器归档](simulator.md) |
| 游戏真机 | Quest 3 单眼轻量画质，真实 Pi（开发机）+ 头显 Qwen3-TTS OpenCL/AAudio | 三批同轮达标 0/4、0/5、0/5；最新 5 题中位 RTF 1.315、累计缺音 3 秒，双目未跑通。见[2026-12-16 真机报告](quest3-game-run-20261216.md) |

## 改走 PC 串流后仍值得复用的设计要点

虽然 Android NDK / Adreno OpenCL / AAudio 原生适配不再合入主线，但本轮实验验证过的 3 条经验在 PC 端做低延迟「边写边说」TTS 时仍可直接参考：

1. **短开头与后视切词门槛**：`pi.mjs` / `replay.mjs` 用 12 条真实 Pi 增量回放 6 组门槛。纯中文起步保留 1 个后视字符防止误切标签，短开头后优先补 4 字再回到 6 字，首段中位数 `662 → 604 ms`、第二段等待 `203 → 82 ms`（最长 `557 → 135 ms`），拼回文字零变化。
2. **利用朗读时间预处理下一轮历史（KV 前缀复用）**：在对话模型和语音合成不争用同一硬件时，用带齐角色状态的空输入请求 `max_tokens: 1` 并丢弃结果（不进工具/写存档），去掉首轮后 Pi 首增量中位数 `1,610 → 294 ms`（最慢仍有 `3,927 ms`）。
3. **单次合成会话语义**：一轮回复只启动一次流式合成，后续文本按序 `append`、写完 `seal`、打断 `cancel`，通过轮次编号丢弃过期音频包；字幕和嘴型统一跟随已消费的音频采样时钟。

## 复算归档数据

本目录中的脚本均为只读校验，无需模型、设备或私人数据：

```sh
python3 -B experiments/speech/quest3-qwen-plan-a/check-quest-speech.py
node experiments/speech/quest3-qwen-plan-a/check-game-run.mjs
```

- [PR #38 独立实验数据](quest3-qwen-plan-a.json) · [方案 A 提案](quest3-speech-plan-a.md) · [实验复盘](quest3-speech-retrospective.md)
- [2026-12-16 真机报告](quest3-game-run-20261216.md) · [真机汇总数据](results.json)
- [2026-12-15 模拟器记录](simulator.md) · [模拟器数据](simulator.json)
- [早期选型调研](../../../docs/本地语音延迟调研.md)

## 归档边界

- 未并入 `native/plan-a/`、`android-*.patch`、`server/plan-a.mjs` 以及 `codex/quest3-speech-hill` 上基于旧基线 `3160cb0` 的 `server/`、`src/app/`、`tests/` 接线改动。这些文件只面向已放弃的 Quest 3 端侧同时跑 3D 与本地 TTS 方案，且已落后主线较远。
- `results.json` 与 `simulator.json` 仅包含耗时、索引、帧率与计数，不包含提示词、模型输出、音频、设备 ID 或本机路径。
