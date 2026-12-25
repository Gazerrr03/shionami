# 团队内容接入与检查

[全仓文件管理规范](../../README.md#项目结构与文件管理规范) · [架构](README.md) · [实施计划](plan.md) · [项目入口](../../project.json) · [打包](../资源与交付.md)

本轮支持一座神乐坂住宅、现有鲸鱼娘骨架（适配器 `deepseek`）和按启动选择的一位住户。可以声明不同角色并复用已有适配器。角色选择在服务启动时读取，修改后重启服务并重新打开客户端。多人同场、游戏内即时切换、任意新骨架和人物工作台仍在计划中。

## 改一位角色

| 要做的事 | 修改位置 | 检查 |
| --- | --- | --- |
| 在启动时选择伙伴 | [project.json](../../project.json) 的 `residents` 和 `activeResident` | 每个住户的 `mate` 指向角色目录名。`resident-01` 保留给 `whale-01`，不要把旧 ID 交给另一个人 |
| 维护模型和声音绑定 | [mate.json](../../assets/mates/whale-01/mate.json) | `id` 和目录名一致。`avatar.url` 指向 `/assets/mates/<角色 ID>/models/` 下的公开 GLB。构建只导出清单引用的模型。`adapter` 目前仅支持 `deepseek`。声音绑定有独立 ID |
| 维护默认口吻 | [persona/default.md](../../assets/mates/whale-01/persona/default.md) | 保留 `{{mate.name}}`，昵称从存档读取。角色人设随项目分发，勿写私人记忆 |
| 调整模型可使用的信息 | [companion.json](../../config/agent-runtime/companion.json) | `recentTurns` 最多 6，`savedLimit` 最多 3。允许的工具仍需通过当前状态和对话规则检查。既有本机设置可以缩小范围 |
| 改地点、模型或交互物件 | [scene.json](../../assets/scenes/seaside-home/scene.json) | 站位按米记录。`feet` 是玩家脚下位置，`partner` 是伙伴位置。`description` 供对话理解环境。节点名对应实际 GLB，动作测试需要一起更新 |

新增角色时复制一份角色目录，使用新的内容 ID、声音 ID 和住户 ID。用相同骨架做首轮读回，无需改启动代码。先在副本中测试。现有故事、部分动作和特殊人设预设仍按原伙伴制作，接入真实第二位角色需在 M3 逐项审看。换装沿用原住户。

### 名称与文件命名

| 名称 | 语义 | 使用规则 |
| --- | --- | --- |
| `resident-01` | 玩家与角色的住户关系 | 只用于住户、存档和 `project.json`，不等于角色 ID |
| `whale-01` | 当前鲸鱼娘的正式角色 ID | 角色目录、`mate.json` 的 `id`、模型与声音绑定以及新文件命名统一使用它 |
| `avatar.glb` | 正式运行外观的稳定入口 | 文件名不带版本，版本记录在 `character.json` 与 Git 历史中 |
| `mate` | 通用伙伴角色语义 | 用于对话 speaker、通用界面文案和不绑定具体角色 ID 的逻辑 |
| `deepseek` | 当前骨架与适配器的技术标识 | 仅保留在代码模块、GLB 节点与动作名、`mate.json` 的 `adapter` 中；不用于新资产文件名或面向用户的角色称呼 |

`studio/characters/<角色 ID>/studies/` 下的制作文件采用 `<角色 ID>-<研究>-<版本>.<扩展名>`，版本号放在末尾，例如 `whale-01-fitting-15-v6-1.blend`，对应目录为 `studies/fitting-15-v6-1/`。代码中的另一类 `DeepSeek` 指对话模型服务，同样不是角色 ID。

地图仍使用现有楼梯、碰撞、寻路和活动控制器。清单校验覆盖七个地点与必要物件，不代表任意换一座建筑就能安全行走。模型、地图或客户端变化后重新 `npm run build`。启动脚本会检查输入时间。

## 为团队准备声音

### 随安装提供的公开定稿

初始角色 [whale-01](../../assets/mates/whale-01/mate.json) 的两份合成定稿均经项目方确认可公开下载和复用。每个声音 ID 对应一个目录。游戏和制作包根据角色绑定只取以下四个文件。

| 定稿 | 运行方式 | 文件 |
| --- | --- | --- |
| 少女音色 · 中文 | Qwen3-TTS，24 kHz，9.60 秒，沿用 anchor_2 | [声音](../../assets/mates/whale-01/voices/whale-zh-v1/少女音色-中文.wav) · [清单与原文](../../assets/mates/whale-01/voices/whale-zh-v1/voice.json) |
| 少女音色 · 日语 | GPT-SoVITS v2，32 kHz，5.88 秒，沿用 D | [声音](../../assets/mates/whale-01/voices/whale-ja-v1/少女音色-日语.wav) · [清单与原文](../../assets/mates/whale-01/voices/whale-ja-v1/voice.json) |

1. 选定可公开的最终样本，使用 16 位单声道 PCM WAV，标准 44 字节头，去除个人信息和额外元数据。中文用 24 kHz，日语 3 至 10 秒。核对原文和识别度。
2. 在 `assets/mates/<角色 ID>/voices/<声音 ID>/` 放入音频和 `voice.json`。后者记录声音 ID、语言、引擎、文件名、采样率、配套文字、SHA-256 及 `distribution: public`。文件名仅使用字母、汉字、数字、连字符与下划线，扩展名为 `.wav`。更换定稿分配新的声音 ID。
3. 对应角色的 `mate.json` 声音绑定设 `bundled` 为 `true`。`npm run project:check` 独立验证定稿，即使本机存在覆盖也会发现随包文件的损坏。缺少定稿或校验失败时阻止打包。
4. 在不带私人覆盖的环境运行 `npm run voice:status`，预期 `source` 为 `bundled`。`reference` 代表定稿可读，`model` 代表引擎文件齐备。Mac 上分别执行 `npm run models`、`npm run models:ja` 安装并验证。`npm run voice:verify -- zh` 和 `npm run voice:verify -- ja` 可单独复验，无需保存试听录音。

### 个人覆盖与受控声音

未公开的音色不设置 `bundled`。个人版本与团队目录保留旧的文件名，使用与录音配套的文字。

```text
.local/voices/
  whale-01/
    whale-zh-v1/
      voice-ref.wav
      voice-ref.json
    whale-ja-v1/
      voice-ref.wav
      voice-ref.json
```

也可在 `.env` 中把 `SHIONAMI_VOICE_DIR` 指向团队已有的只读声音目录，目录下直接放 `<角色 ID>/<声音 ID>/`。本机只读取已经挂载的文件，不自动上传、复制或下载录音。参考声不是推理模型，中文模型用 `npm run models`，日语另用 `npm run models:ja` 安装。

- 原文文件含 `ref_text` 和可选的整数 `seed`。例如录音说的是「你好，欢迎回家。」时，可用 `{"ref_text":"你好，欢迎回家。","seed":27}`。日语新绑定也填写实际原文。用单声道 WAV，中文推荐 24 kHz，日语要求 3 至 10 秒。
- 查找顺序为本机角色目录、原伙伴的旧路径、团队目录、随包定稿。仅原伙伴原声音兼容 `.local/speech/voice-ref.wav` 与配套 JSON、`.local/speech/voice-D.wav` 或 `server/voice-D.wav`。旧日语录音沿用既有固定原文。若已创建的本机覆盖不完整，先报告缺项，避免悄悄换声。
- 变更绑定、录音或原文后重启服务。中文固定台词缓存按角色、声音版本、参考内容与文本区分。需要时重新运行 `npm run voice:lines`。同一角色的不同住户使用同一套角色声音。

## 检查与交付

```sh
npm run voice:status
npm run --silent project:check -- --json
npm run --silent project:check -- --require-voice zh --json
npm test
npm run test:release
npm run build
npm run test:settings
npm run test:vr-ui
npm run test:voices -- --fixtures
```

`voice:status` 显示当前人物。`project:check` 在 Git 工作区检查已登记的全部人物、场景、策略、模型与交付文件。默认允许字幕模式。`--require-voice zh` 或 `--require-voice ja` 会在指定语言未绑定、参考声未就绪或模型缺少时返回非零状态。报告只描述当前机器的文件条件，ZIP 不含语音模型、私人素材或玩家存档。

模拟语音测试只验证播放和打断。两套语音齐全时用 `npm run test:voices` 复查真实合成，并在目标设备试听新句，确认声线、延迟、连续性和打断。没有分发许可的声音不能随公开安装包提供。首次完全离线的安装仍需预先准备依赖。

## 旧存档与恢复

原伙伴沿用 `.local/keepsakes.json`、`.local/mate-config.json` 和 `.local/expression-drafts.json`。其他住户分别使用 `.local/residents/<住户 ID>/<角色 ID>/`。模型凭证仍归本机。收藏、称呼和当前故事进度在本阶段按住户保存，共享世界进度待同场规则确定。

旧数组、只含昵称的记录、含收藏与故事的旧档可直接读取。读取时不改文件。首次非删除写入在同目录保留 `keepsakes.json.before-residents`，新文件记录住户、角色与场景 ID。版本或身份不符时拒绝覆盖。取消收藏、删除已收藏内容或清空时，同时删除迁移备份，避免保留已删除的原话。

恢复时先停服务，另存当前文件，核对备份内容及住户后将备份复制回原路径。恢复只回到当时的状态，之后的改名与收藏不会自动合并。
