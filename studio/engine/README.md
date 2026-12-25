# 潮间 Engine · 空间与资产工作台

面向 AI-Native 协作的轻量游戏引擎工作台：采用熟悉的 **Unity / Godot 四分区布局**（`Hierarchy`、`Scene / Game Viewport`、`Inspector`、`Project / Comments / Blueprints`），隐藏底层碎配置文件，只呈现实际玩法中可直观体验的内容（**地图空间、3D 模型、图形贴图、音频、Blueprint 节点流**）。

人只负责**体验空间与留下空间上下文批注（HITL Comment Pins）**；本机 Agent 通过 CLI 读取批注中的精确三维坐标、相机 FOV、地表画线/框选高程坡度数据与圈画截图，修改地图或生成规则，再由人在同一机位做 `Before / After` 验收。

## 启动工作台

首次使用前在仓库根目录执行过 `npm ci` 即可，无需 API 密钥，也不会启动本地对话模型：

```sh
node studio/engine/cli.mjs serve
```

启动后自动初始化一块全新的本机沙盒场地 **「空白自然地形 · 沙盒」**（位于 `.work/engine/maps/blank-terrain.json`），默认打开 `Scene` 城规自由视角。指定固定端口可用 `node studio/engine/cli.mjs serve 5198`。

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
