# Quest 3 双向中文语音 · 方案 A

**状态**　游戏真机验证待完成。由原语音开发会话继续推进。本目录归档独立语音实验，游戏仍使用原有的语音路径。

**问题**　让 Mate 在文字还没写完时就开口，同时持续播放、跟上生成进度，并能被打断。关注 Pi 给出首段和后文的间隔、音频缓冲、CPU 与 GPU 和 3D 渲染争用。

| 检查 | 环境与测量起点 | 已有证据 |
| --- | --- | --- |
| 独立合成 | Quest 3 热机，固定文字流，测预计输出，排除语音识别和实际扬声器 | 三项同轮达标 14/14。见[研究提案 #38](https://github.com/Gazerrr03/shionami/pull/38) |
| 游戏模拟 | Apple Silicon Mac，真实 Pi 与 Qwen，Chrome 双目模拟，首声从可朗读文字计时 | 两批热机 4/8 同轮达标。按下回车到估算起声的中位数为 1.88 秒 |
| 游戏真机 | 真实 Quest 场景、完整对话、播放及打断 | 待测 |

## 复现和交接

原始材料来自 [PR #38](https://github.com/Gazerrr03/shionami/pull/38) 的提交 `584dcf8630fe0636645417211500bf18faebfb7e`。实验设备为 Quest 3，使用 Android 14 和 Adreno 740。构建版本、种子与逐包时间保存在[逐轮数据](quest3-qwen-plan-a.json)中。

[早期选型](../../../docs/本地语音延迟调研.md)中的 A 指千问路线。后续的[方案 A 提案](quest3-speech-plan-a.md)与[实验复盘](quest3-speech-retrospective.md)都在千问路线内比较两种实现，A 合并注意力计算，B 保留原计算顺序。

在仓库根目录执行[复算脚本](check-quest-speech.py)，用已记录的时间和音频帧数核对独立测试结果。脚本无需模型或设备，不采集新数据。

```sh
python3 -B experiments/speech/quest3-qwen-plan-a/check-quest-speech.py
```

## 游戏内验证

- 游戏模拟代码仍在原开发现场，基于 `c789849`。仅在具备该实现的工作树使用 `npm run sim:plan-a` 与 `npm run test:plan-a`。交接时记录实验分支提交、模型版本、缓存与端口，先在隔离副本复现，再决定如何迁移。
- 用新句同时测可朗读文字到首声不超过 500 毫秒、合成用时短于播放时长、播放无缺口。另记从用户输入起的全程时延、冷启动、字幕、口型和打断。真机验收前保留当前正式语音路径。
