# 动作工具顶层架构（双环 + 槽位叠加 + 解剖学 IR）

> 状态：顶层设计稿（配套交互图见 [motion-diagram.html](motion-diagram.html)）。  
> 相关现状：[motion.mjs](../../src/game/motion.mjs) · [motion.ts](../../src/game/motion.ts) · [motion-tool.mjs](../../server/motion-tool.mjs) · [body-profile.ts](../../src/game/body-profile.ts) · [body-rig.ts](../../src/game/body-rig.ts) · [part-arbitration.ts](../../src/game/part-arbitration.ts) · [motions.json](../../public/motions.json)

## 1. 核心定位：系统一 / 系统二双环，都在推理与运行期内

动作模块的「快环」与「慢环」都属于**运行时推理决策**，区别是反应速度与编排自由度；美术 / Blender 导出的 `clip` 属于静态底盘资产，不归入慢环推理。

| 维度 | 快环（肌肉记忆） | 慢环（实时编排新动作） |
| --- | --- | --- |
| 目标 | 毫秒级响应高频动作，零幻觉、强安全 | 面对新表达或缺失声部，当场编排并淡入执行 |
| 触发方式 | 确定性规则命中，或槽位召回 Top-K 后填空 | 召回置信度低、或某槽位缺失时按声部按需触发 |
| 输出形式 | 选择原子动作 ID（按槽位叠加）+ L1 目标 `steps` | 一次性提交整张 L2 `articulation` 总谱 JSON |
| 速度策略 | 直接执行 | 与说话轨并行；软修复优先，避免动辄重试 LLM |
| 沉淀闭环 | 冷却降权避免复读 | 成功且流畅的动作异步写入 `.work/` 候选池，后续可升进快环 |

## 2. 三层动作原语与仓库现状映射

| 层级 | `kind` | 抽象粒度 | 主要产出方 | 跨骨架复用 |
| --- | --- | --- | --- | --- |
| **L0 烘焙动画** | `clip` | 全身复杂循环（待机、跑步、舞步） | 美术 / Blender（静态资产） | 绑当前骨架（或未来 retarget） |
| **L1 语义目标** | `goal` | 部位 + 相对目标 + 轨迹（走近、牵手、拥抱、画心） | 在线快环（现有 `compose_motion`） | 天然跨骨架（由本地 IK 解算） |
| **L2 解剖学曲线** | `articulation` | 声部通道（度/cm、对称符号、限位、包络、波动） | **慢环现编** + 预置常用动作（互为 few-shots） | 跨骨架（经 `BodyProfile` 映射，可选部件自动降级） |

> 现有 [motions.json](../../public/motions.json) 使用裸骨骼名与欧拉角 `rx/ry/rz`（如 `Fin.L`、`rz: -0.2`），LLM 容易写反轴向且换骨架即失效。迁移到基于 [body-profile.ts](../../src/game/body-profile.ts) 的解剖学通道后，每个动作同时就是高质量 few-shot。

## 3. 总体架构图

```mermaid
flowchart TB
  In["玩家发言 / 触碰 / 状态事件"] --> Stage1["三级漏斗 ① 确定性命中 (0ms)\n热区 / 明确口令 / 状态切换"]
  Stage1 -->|"命中"| Blend
  Stage1 -->|"未命中"| Stage2["三级漏斗 ② 硬过滤 + 轻量标签召回 (<10ms)\n按姿势/权限/部件裁剪 → 按槽位取 Top 2~3"]

  Stage2 --> Decide{"各槽位是否命中?"}
  Decide -->|"全命中 / 无需动作"| FastOut["快环填空\nbase + upper + head + accent"]
  Decide -->|"部分缺失 / 表达全新"| SlowPrep["慢环 ①~②\n召回 2~3 个 few-shots\n只展开主声部 + 耦合随动 Schema"]

  FastOut --> Blend
  SlowPrep --> Gen["慢环 ③ 一次性总谱生成\n(专用小 Prompt，与说话轨并行)"]
  Gen --> Check["慢环 ④ 本地体检与软修复\nClamp 限位 / 压随动幅度 / 查冲突"]
  Check -->|"硬冲突且重试 < 1"| Gen
  Check -->|"硬冲突已重试"| Fallback["快环兜底动作"]
  Fallback --> Blend
  Check -->|"通过 / 软修好"| Blend

  Blend["统一合成与仲裁栈\nL0 base → L2 articulation → L1 goal/IK → Reflex\n(呼吸 / 眨眼 / 弹簧滞后 / 视线 / 打断淡出)"]
  Blend --> Rig["BodyProfile 骨架适配器\n(whale-01 V6.1 / 未来新角色)"]
  Check -.->|"异步沉淀"| Drafts[(".work/engine/motions/\n候选草稿池")]
  Drafts -.->|"验收发布"| Lib[("快环动作库\npublic/motions.json")]
  Lib -.-> Stage2
  Lib -.-> SlowPrep
```

## 4. 快环：6 大动作组与 4 槽位叠加

### 4.1 6 大高频动作组

1. **招呼与礼仪**：挥手、击掌、点头、摇头、鞠躬、抬头回应（`poke`）、歪头眨眼（`wink`）
2. **移动与朝向**：走近、站左/站右、转身露尾（`tailTurn`）、小跑两步（`run`）、看向玩家
3. **接触与亲近**：摸头/长摸头、牵手、握手、拥抱、画心、戳/捏/揉脸、怕痒、碰耳鳍/呆毛、压裙（**强门禁**）
4. **情绪小动作（Emote，当前最缺）**：开心拍手、害羞捂脸、叉腰鼓气、叹气耸肩、发呆托腮
5. **生活与状态**：伸懒腰、打盹/惊醒、顺头发、落地回弹、喝茶/弹琴
6. **表演与庆祝**：查尔斯顿舞（`dance`）、踢踏步（`kick`）

### 4.2 4 槽位交互（从「N 选 1」变成「填槽」）

| 槽位 | 占有部位 | 互斥规则 | 示例 |
| --- | --- | --- | --- |
| `base` | 全身底盘 / 步态 / 坐姿 | 同槽互斥（新替旧） | `idle`、`dance`、`kick`、`run` |
| `upper` | 双臂 / 上身互动 | 可叠在 `base` 上 | 挥手、画心、击掌、拥抱、鞠躬 |
| `head` | 头颈 / 表情小动作 | 可叠在 `base + upper` 上 | 点头、摇头、歪头、`wink` |
| `accent` | 角色特色副件 | 可叠在任意组合上 | 开心甩尾、耳鳍耷拉、呆毛弹起 |

混合触发示例：**「一边跳查尔斯顿一边打节拍甩尾巴」** → `base` 在快环直接命中 `dance` 秒开跳，只有缺失的 `accent` 交棒慢环现编 `tail` 声部叠加。

## 5. 慢环：为什么不把每个关节做成独立 Tool？

- **不采用「每关节一个 tool call + 互相传递 output」**：
  - N 个关节串行往返会炸延迟和 Token；
  - 动作美感来自**同一条时间轴上的并行 + 提前/滞后半拍**，串行调用会做成僵硬木偶；
  - 尾巴不需要读“脖子抬了 10°”的文字消息，它要的是共同时间轴。
- **采用「一次性总谱 + 体检反馈」**：
  - 唯一需要 tool 间通信的边界是 **“查 few-shot/可用声部 → 提交整张总谱 → 返回体检报告”**。
  - 大部分小瑕疵（超限、随动幅度偏大）由本地**软修复（Soft-Clamp）**直接吞掉，不触发第二轮 LLM。

## 6. 渐进披露与「邻接耦合表」（自然随动预算）

创建新动作的 Meta-Skill **横着扩（多声部并行），竖着藏（默认折叠细关节）**：
- 默认只披露与请求相关的声部（如只说「晃尾巴」就只展开 `tail` 和少量耦合声部），绝不把手指骨（`Index01/02/03`）或 111 根骨骼全塞给模型。
- 三层随动预算确保「允许自然配合动作」但不会抽风抢戏：

| 层次 | 例子（主请求 = `tail`） | 谁来写 | 约束 |
| --- | --- | --- | --- |
| **Primary（主声部）** | `tail` 左右摆 / 上扬 / 扭转 | Agent | 100% 幅度权限 |
| **Secondary（显式随动）** | `torso` 微晃、`fin` 轻颤 | Agent 可选填 | 仅放开邻接耦合表内声部；**本地自动压限至 ≤30% 幅度**，建议延迟 50–150ms |
| **Reflex（隐式生理/物理）** | 呼吸、眨眼、裙摆/呆毛弹簧、视线 | 引擎自动补 | 不向 Agent 披露，永远自动叠加 |

邻接耦合表（初版）：
- `tail` → 允许微带 `torso`、`fin`
- `head` → 允许微带 `torso`、`fin`、`curl`
- `upper`（手臂）→ 允许微带 `torso`、`head`
- `torso` → 允许微带 `head`、`tail`、`fin`
- `leg` → 默认锁死（非行走/舞蹈动作不动双脚，防浮空与滑步）

## 7. `articulation` IR 协议示例

```json
{
  "id": "tail_happy_beat",
  "name": "打节拍甩尾",
  "kind": "articulation",
  "slot": "accent",
  "status": "draft",
  "seconds": 2.4,
  "expression": "happy",
  "requires": ["tail"],
  "optional": ["fin"],
  "agent": {
    "tags": ["tail", "happy", "beat", "dance"],
    "intent": "尾巴跟着节拍轻快左右摆动并略微上扬，耳鳍和上身微微随动"
  },
  "tracks": [
    {
      "group": "tail",
      "role": "primary",
      "channel": "tailLift",
      "value": 18,
      "envelope": [0, 0.15, 0.8, 1]
    },
    {
      "group": "tail",
      "role": "primary",
      "channel": "tailYaw",
      "value": 0,
      "envelope": [0, 0.15, 0.85, 1],
      "wave": { "amp": 36, "cycles": 3 }
    },
    {
      "group": "torso",
      "role": "secondary",
      "channel": "sway",
      "value": 6,
      "delayMs": 90,
      "envelope": [0, 0.2, 0.75, 1]
    },
    {
      "group": "fin",
      "role": "secondary",
      "channel": "fin",
      "value": 8,
      "optional": true,
      "delayMs": 120,
      "envelope": [0, 0.25, 0.75, 1]
    }
  ]
}
```

## 8. 演进路线（复用现有代码，不推倒重来）

1. **Phase 0（已完成本次实验）**
   - 修复引擎模型检视器 [view.mjs](../../studio/engine/view.mjs) 动画播放按钮时序 Bug；
   - 在 [motion-loop.mjs](../../studio/engine/motion-loop.mjs) 跑通最小闭环原型：`motion-recall`（三级漏斗 + 槽位裁剪）→ `motion-craft`（`tail` 声部校验 + 耦合表压限 + Soft-Clamp + 草稿沉淀到 `.work/engine/motions/`）。
2. **Phase 1（统一解剖学 IR）**
   - 将 [body-profile.ts](../../src/game/body-profile.ts) 的通道表抽入 `shared/`，让 `whale-01` 成为首个 `BodyProfile` 适配器；
   - 现有 27 个动作逐步补齐 `slot` 与 `articulation` 表示，保留旧 `tracks` 兼容读取。
3. **Phase 2（接入实时双轨与引擎预览）**
   - 在 `studio/engine/` 支持直接预览播放 `articulation` 草稿与体检可视化；
   - 将 `perform_motion`（升级自 `compose_motion`）与慢环 `craft_motion` 并行接入对话循环，保持原有全部触碰与成人安全门禁。
4. **Phase 3（跨骨架与闭环扩库）**
   - 新角色只需声明 `BodyProfile`（骨骼映射 + `capabilities`）即可复用全部 `goal` / `articulation` 动作库；
   - 在 Mate 控制台提供「候选草稿池 → 一键验收发布进快环库」。
