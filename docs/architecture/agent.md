# 伙伴如何回答一句话

2026-12-16 · H1 职责审计 · [主线基线 3160cb0](https://github.com/Gazerrr03/shionami/tree/3160cb09249434a2094b5631da6e86cc2267c909) · [项目架构](README.md) · [目录规范](../../README.md#项目结构与文件管理规范)

Agent Harness 管理一次互动中模型能看到什么、能请求什么、什么时候结束。Pi 负责运行模型与工具循环。宿主指调用这套逻辑的程序，例如游戏服务或测试程序。宿主拥有玩家存档、场景、设备和实际执行权。

## 从玩家的问题往回查

| 看到的现象 | 先查哪里 | 该模块负责什么 |
| --- | --- | --- |
| 一说话就得到固定回答 | [游戏入口](../../server/api.mjs) 和 [分流](../../server/mate-context.mjs) | 核对会话、权限、输入与预演。命中场景、故事或明确回忆时直接答复，可能根本没走 Pi |
| 叫错名字，引用了旧事 | [住户与角色](../../server/project.mjs)、[配置](../../server/mate-config.mjs)、[回忆](../../server/recall.mjs) | 角色提供人设，住户提供关系记录。核对引用、记忆上限、选中的历史和覆盖配置 |
| 忘了这一局的规则，或打断后仍然开局 | [互动约定](agreements.md) | 核对最终听写、双方表态、字幕送达和会话轮次。待确认的改法与生效规则分开读取 |
| 忘记已开放的能力 | [当轮候选](../../server/mate-context.mjs)、[世界工具](../../server/mate-tools.mjs)、[动作工具](../../server/motion-tool.mjs) | 从本轮输入和实时状态得到候选，再按项目策略与个人设置筛选。可见、可请求、已执行是三种状态 |
| 模型没答、重复调用或答非所问 | [一轮对话](../../agent/runtime/turn.mjs)、[模型连接](../../server/model.mjs) | 看本轮的模型步数、工具结果、取消和回退。密钥和请求地址由宿主管理 |
| 字幕正确但声音不对 | [分句](../../server/agent.mjs)、[台词复核](../../server/presence.mjs)、[合成](../../server/speech.mjs)、[播放](../../src/app/conversation.ts) | 核对实际交付的句子、语言、音色、播放和打断。首个模型片段、可朗读首段、首包和开口发生在不同时刻 |
| 预览与游戏表现不同 | [控制台预览](../../server/mate-console.mjs) | 先核对配置、是否选用收藏和输入快照。预览与游戏共用分流和上下文规则，预览不调用模型或执行工具，也不读取游戏内未保存的对话 |

## 一轮对话经过哪些边界

```mermaid
flowchart TD
    A["游戏接收输入，绑定住户与取消信号"] --> B{"场景、回忆或预设命中？"}
    B -->|是| C["宿主交付预设回复"]
    B -->|否| D["准备本轮上下文与可用工具"]
    P["控制台草稿与模拟快照"] --> D
    D -->|预览| Q["返回提示词和工具说明，到此为止"]
    D -->|游戏| E["Pi 循环"]
    E <-->|流式文本或工具选择| F["宿主模型连接"]
    E <-->|请求及结果| G["宿主提供的工具"]
    G -->|动作提议| H["游戏复核当前权限与身体状态"]
    E -->|回复文本| I["分句、口语复核与语言选择"]
    I --> J["字幕与语音"]
    I --> K["按会话规则记录回复"]
```

图中只画普通对话。排练、创作草稿与私密会话另有准入和保存规则。每轮 Pi 临时记录随本轮结束，工具中间过程不写入玩家对话。普通聊天只把近期记录保存在服务内存中，明确收藏才持久化。私密会话使用自己的近期记录。

## H2 开发入口

宿主只从 [agent/index.mjs](../../agent/index.mjs) 导入。核心可以在只有 `agent/` 和 npm 依赖的 Node 环境中工作。它对项目目录、玩家存档、设备和 HTTP 服务没有导入依赖。当前执行框架仍为 Pi，工具描述采用 Pi 兼容格式。浏览器和 Quest 原生进程需要各自的宿主适配。

| 要改什么 | 维护位置 | 输入和输出 |
| --- | --- | --- |
| 人设、记忆预算、历史改名与语言提示的组合 | [context/messages.mjs](../../agent/context/messages.mjs) | 读取本轮快照与宿主筛选的事实，生成有序消息与记忆计数 |
| 这轮开放哪些工具、选中哪些指引 | [context/turn.mjs](../../agent/context/turn.mjs) | 宿主先按项目和个人规则收紧配置，提供候选能力和命中的技能。返回本轮消息、工具与预览摘要 |
| 何时继续询问、何时停止、何时输出 | [runtime/turn.mjs](../../agent/runtime/turn.mjs) | 每轮独立管理取消、结果和调用计数。最多请求模型 3 次、执行 2 个不同工具，同名工具不重复。Pi 运行限时 30 秒 |
| Pi 消息、工具选择与流式协议 | [adapters/pi.mjs](../../agent/adapters/pi.mjs) | 将 Pi 事件转为文本片段、工具结果与最终回复。请求交回宿主发送，密钥留在宿主 |
| 小屋的场景、动作约束与事实校验 | [游戏上下文](../../server/mate-context.mjs)、[游戏接入层](../../server/loop.mjs) | 保留游戏的 `prepareTurn` 和 `mateLoop` 入口。宿主按实际能力提供工具，接收动作提议，处理草稿与事实回退 |

### 复用同一轮准备结果

```js
import { prepareTurn, runTurn } from './agent/index.mjs'

const turn = prepareTurn({ input, state, profile, sources, candidates, skills })
const trace = { steps: 0, tools: [] }
for await (const text of runTurn({ turn, model, signal, trace })) {
  receiveText(text)
}
```

示意中的变量由宿主提供。Git 工作区的 `tests/harness.test.mjs` 提供一个离线可运行的信件查询示例。预览到 `prepareTurn` 为止。向界面返回工具名与说明时应剔除可执行函数。

- `input` 是当前输入，`state` 提供 `mate.name`、`recent`、`saved`。每次按住户传入独立状态。`profile` 是本轮已校验且收紧权限的配置，包含人设、记忆额度与工具开关。
- `sources.describe` 提供本轮观察和语气提示，`sources.relevant` 排序获准的记忆，`sources.stripAddress` 负责改名时去掉旧称呼。三者只读。`candidates` 和 `skills` 缺省为空。
- `model` 提供 `id`、`name`、`url`、可选的 `local`、`sampling(final)` 和 `request(body, signal)`。后者只向宿主允许的模型发送请求，返回兼容 OpenAI 的流式响应。每轮传入独立的取消信号和记录对象。
- 需要工具时，`planTools` 可为待办查询临时指定提示，`onTool` 接收成功结果，`review` 核对事实，`fallback` 可提供已验证短答。游戏的表情草稿通过 `finish` 单独收尾。一般聊天可以逐段读文本，带工具的轮次只下发核验后的答复。宿主仍需分句和口语复核。
- 取消时由宿主中止本轮信号。提前停止消费文本也会终止本轮 Pi 请求。模型请求结束、文本交付、动作完成和音频播放要分别判断。

在 Git 工作区执行 `node --test tests/harness.test.mjs tests/loop.test.mjs` 验证独立宿主、动作规划、事实回退与取消。完整检查见[提交和交付前](../../README.md#提交和交付前)。实际游戏回归需本地模型和 Chrome，先运行 `npm run build`，再运行 `npm run test:loop`。

## H1 发现的交叉职责

| 基线位置 | 改动为何容易互相影响 | 负责团队与交接内容 |
| --- | --- | --- |
| `server/agent.mjs` | 场景描述、历史选择、提示词、分句和存档同处一处 | 智能维护者管理上下文。玩法提供事实，语音维护者接收回复片段，宿主管理存档 |
| `server/loop.mjs` | 模型参数、Pi 事件、调用预算、动作指引和事实核验互相穿插 | 智能维护者负责调度和模型协议。玩法作者提供能力约束、事实核验和执行反馈 |
| `server/mate-context.mjs` | 游戏专有判断和通用的技能筛选共同改变提示词 | 宿主提供候选工具与场景描述，智能模块产出本轮消息、选择结果和预览摘要 |
| `server/api.mjs` 与客户端 | 网络入口还知道特定道具名，动作和播放又各自有完成时机 | 应用维护者负责传输、轮次和取消。世界、身体与声音维护者在执行前复核，报告各自能确认的状态 |

风铃是一个测试玩法。工具返回“待播放”时，玩家可能已经走开。到达设备后仍要检查距离。另一个物件应能复用同样的请求、复核和结果语义。新增物件不改通用聊天入口是 [H4.1](https://github.com/Gazerrr03/shionami/issues/46) 的验收条件，当前入口仍有风铃专用分支。

## 与中文流式语音实验怎样并行

独立的 Quest 中文实验用 `mateLoop` 读文本流，用 `prepareTurn` 计算可预热的提示词前缀，并调整 `clauses` 的首段和续段切分。它还修改会话接口、语音合成进程、字幕与播放。保留这些调用边界，实验可在自己的工作树中继续对照。

- 预热依赖相同的历史、身体状态和提示词顺序。准备上下文本身不得请求模型、执行工具或写存档。预热是否发起由宿主决定。
- 纯聊天允许增量输出。工具计划和未经复核的片段不得进入语音。合成与播放使用本轮取消信号，不能让上一轮的尾音串入下一轮。
- 实验可调用正式代码。正式启动、构建和交付不读取实验目录。本轮保留生产分句与音色，不引入实验开关、原生解码器或研究数据。模拟回归无法证明 Quest 连续播放达标。

## 实施与认领

H2 已将上下文与 Pi 调度迁入顶层 `agent/`，沿用游戏的会话协议、存档、权限、语音分句和控制台。后续按以下九个独立任务验收，和 [M3–M5](https://github.com/Gazerrr03/shionami/issues/40) 分开管理。

| 阶段 | 独立工作项 | 顺序 |
| --- | --- | --- |
| H3 | [记忆 #43](https://github.com/Gazerrr03/shionami/issues/43) · [技能 #44](https://github.com/Gazerrr03/shionami/issues/44) · [工具 #45](https://github.com/Gazerrr03/shionami/issues/45) | 三项可并行 |
| H4 | [世界 #46](https://github.com/Gazerrr03/shionami/issues/46) · [身体 #47](https://github.com/Gazerrr03/shionami/issues/47) · [语音 #48](https://github.com/Gazerrr03/shionami/issues/48) | 世界和身体沿用 #45 的授权语义，语音可独立推进 |
| H5 | [追踪 #49](https://github.com/Gazerrr03/shionami/issues/49) · [回放 #50](https://github.com/Gazerrr03/shionami/issues/50) · [评测 #51](https://github.com/Gazerrr03/shionami/issues/51) | 先统一阶段含义，再做回放与批量比较 |
