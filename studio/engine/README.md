# 潮间 Engine · 空间与资产工作台

面向 AI-Native 协作的轻量游戏引擎工作台，顶栏并列三个一级工作模式：

- **文件管理器（Explorer）**：只管理常规资产文件（地图空间、3D 模型、贴图、音频、蓝图），不混入非文件化的动作与表情。
- **阅览器（Viewer）**：熟悉的 **Unity / Godot 四分区布局**（`Hierarchy`、`Scene / Game Viewport`、`Inspector`、`Project / Comments / Blueprints`），支持空间勘测、模型部件检验与 HITL 空间批注钉。
- **Playground（离线试验场）**：与文件管理器、阅览器并列，左侧提供可收起的模块切换栏（状态本机记忆，并适配桌面/窄屏 Web 布局）：
  - **角色与召回**：自带独立大视窗（默认载入 `idle` 待机站姿，手臂自然放下）与角色模型选择下拉框，内含两个宏观模式：
    - **动作与表情预览模式**：直接在选定角色模型上预览烘焙片段（`idle / dance / kick / run`）、程序动作、本地草稿、9 个表情预设与 12 个微表情技能。
    - **Agent 召回测试模式**：独立/同时开关 **启用动作** / **启用表情**；大视窗下方配有横向滚动 Prompt 建议词与对话框，右侧边栏实时展示完整召回 `Trace`。
  - **总谱与对比**：编辑或载入 `articulation` 模型输出 JSON，支持 A/B 对照、Soft-Clamp 体检、曲线预览与实时 3D 试演。
  - **Agent Trace**：离线运行 `open / disabled / blocked` 空间巡检蓝图链路。

人只负责**体验空间与留下空间上下文批注（HITL Comment Pins）**；本机 Agent 通过 CLI 读取批注中的精确三维坐标、相机 FOV、地表画线/框选高程坡度数据与圈画截图，修改地图或生成规则，再由人在同一机位做 `Before / After` 验收。

## 启动工作台

在「启动潮间」中选择「制作引擎」，或运行 `npm run launch -- --engine`。引擎不启动游戏和对话模型。运行时蓝图只读展示正式配置，点「打开 Mate 控制台」可编辑同工程配置。游戏在线时跟随游戏实际使用的控制台端口。离线时可从「启动潮间」单独打开控制台。

需要手动指定端口时，在仓库根目录安装依赖后也可用原来的 CLI。

```sh
node studio/engine/cli.mjs serve
```

启动后自动初始化一块全新的本机沙盒场地 **「空白自然地形 · 沙盒」**（位于 `.work/engine/maps/blank-terrain.json`），默认打开 `Scene` 城规自由视角。指定固定端口可用 `node studio/engine/cli.mjs serve 5198`。

## 風待町

[生成滨海城镇](../kazemachi/README.md)后，项目地图里会多出 **風待町 · 滨海小城**。它和空白场地分开存放。生成的几何与道路仅供读取，保留现有的勘测、空间批注和视角功能。重建走 `studio/kazemachi/`，不会写入沙盒的地图记录。

在仓库根目录运行 `node studio/kazemachi/open.mjs --open` 可在橘宅与当前住户一起散步。启动参数 `--solo` 保留独自漫游。URL 的片段形如 `#worlds/kazemachi.json@station`。用 M 选择住户或沿街地点，N 跟随街坊的视角，I 翻看家中书架上的纪念物，V 搭乘巴士和电车，R 搭缆车，F 乘渡船去冲之岛。用 E 坐下、弹街角钢琴、泡足汤，或从船头换到船尾。按 Y 看海上花火，O 听周围的声音。M 中的「步行图册」可从俯视图选择住址和路线。K 进入「星の座」电影院。只有本机存在放映版 `output/showcase/Kazemachi.mp4` 时，影厅才提供点播。用 G 切换城规视角，双击可落脚的地面进入第一人称。按 H 在漫游和工作台间切换。

## 空间勘测与三种批注锚点

1. **Scene 城规自由视角（地表画线 / 地表框选 / 点选钉）**
   - 左键环绕、右键平移、滚轮缩放；顶栏可一键切 `全景`、`正俯` 与水平剖切高度，左侧 `Hierarchy` 可单独开关 `地形与水体 / 等高线 (1m/5m) / 路网 / 地块 / 建筑 / 室内` 图层。
   - **✏️ 地表画线**：直接在 3D 地形表面拖出一条走向线（如主街选线、海岸线），自动贴合地形采样三维坐标序列，并计算总长、起止高差、平均坡度与最大坡度。
   - **⬚ 地表框选**：在地形上框出一片区域（如港池、广场、街坊），自动统计长宽面积、海拔区间与平均坡度。
   - **双击任意陆地缓坡或路面**：原地切入 `Game` 第一人称视角。
2. **Game 玩家第一人称视角（多端画幅 + 定格圈画批注）**
   - `WASD` 在连续自然地形或建筑空间内行走（自动拦阻深水与陡崖），鼠标拖动环顾，`G` 随时切回 `Scene` 视角。
   - 顶栏支持实时切换 **`桌面 16:9` / `手机竖屏 390×844` / `Quest VR 1:1`** 画幅及 `FOV (45°–105°)`。
   - 按 **`C`**（或点顶栏 `📌 定格打钉`）：定格当前第一人称画面，支持用 **画笔 / 圈选 / 箭头** 在截图上直接圈画标注，连同相机坐标、朝向、FOV、准星射线命中点一起保存为空间批注钉。
3. **本机工作区状态与同机位 Before / After 验收**
   - 所有批注与截图保存在 `.work/engine/comments/`，随手提随手删，不污染 Git、不进交付包。
   - Agent 更新沙盒地图后，工作台自动热刷新三维场景；在右侧 `Inspector` 选中原批注钉，点 **「同机位重拍 After」** 即可按当初完全一致的相机坐标与 FOV 渲染对比图，或点 **「回到此机位」** 亲身复走。

## 本机 Agent CLI 工具

所有命令接在 `node studio/engine/cli.mjs` 后，输出标准 JSON：

| 命令 | 用途 |
| --- | --- |
| `tools` | 查看完整工具约定、沙盒路径与参数范围 |
| `assets [map\|model\|texture\|audio\|blueprint]` | 列出工作台中的直观可体验资产 |
| `comments [open\|pending-verify\|resolved\|all]` | 读取本机空间批注列表（含坐标、坡度统计与截图路径） |
| `comment <id>` | 读取单条空间批注（如 `comment c-001`） |
| `resolve <id> [备注]` | Agent 完成修改后将批注标为 `pending-verify` 并附说明 |
| `comment-delete <id>` | 删除单条本机批注及其截图 |
| `terrain` / `terrain x,z` / `terrain x1,z1,x2,z2` | 查询当前沙盒地形概览、单点海拔坡度或两点剖面线采样 |
| `at "<视点链接>"` | 复核任意复制视点的所在分区、海拔、坡度与向前试走 1 米的落点 |
| `trace [open\|disabled\|blocked]` | 离线运行 Agent 空间巡检蓝图链路 |
| `runtime [summary\|config\|route\|glass\|motions\|expressions\|rig]` | 只读读取 `mate-console` 管理的运行时能力（人设/记忆/技能/欲望、已脱敏路由、VR 玻璃、动作库、表情库与共享骨骼契约） |
| `read <path>` / `preview <JSON\|->` / `apply <ticket>` / `undo <ticket>` | 带 SHA-256 `revision` 校验地读取、预览、写入或回滚 `.work/engine/` 下的 `maps/<id>.json`、`buildings/<id>.json`、`drafts/<id>.md\|json` |

运行 `node --test tests/engine.test.mjs tests/harness.test.mjs` 验证地形计算、空间批注存取、工程读写事务、三维步行与多层落点、视点复核、资产解析及离线 Agent 蓝图链路。
