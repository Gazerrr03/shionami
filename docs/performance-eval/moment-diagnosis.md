# 从「刚才太淡了」反查具体表演时刻 · #79

玩家不需要填参数或权重，只需说出「刚才那句太淡了 / 没看懂 / 不喜欢」，开发者即可通过 [performance-diagnosis.ts](../../src/app/performance-diagnosis.ts) 的内存诊断轨定位最早分叉阶段，且不保存私人对话原文或写入长期人格偏好。

## 三组可重放对照

运行单项复现：

```sh
node --experimental-strip-types --test tests/performance-diagnosis.test.mjs
```

| 对照编号 | 合成条件 | 玩家主观反馈 | 最早分叉阶段 (`earliestStage`) | 可核实阶段 | 明确未知项 |
| --- | --- | --- | --- | --- | --- |
| 1 | 同一笑话未命中合适反应 | 「刚才太淡了」 | `not-selected` | 语境约定、决策 `none(no-match)` | 帧峰值、观众真实观感 |
| 2 | 选中 `composed-hide` 后超 240 ms / 被抢话取消 | 「刚才太淡了」 | `cancelled-or-expired` | 决策 `play`、播放结果 `expired` | 观众真实观感 |
| 3 | 说话期间播了 `composed-leak`（`peak=0.28` + `speech` 让位） | 「刚才太淡了」 | `yielded-by-part` | 决策 `play`、让位 `speech`、峰值 `0.280` | 观众真实观感 |
| 4 | 清晰播了 `composed-leak`（`peak=0.85`） | 「不喜欢 / 读错含义」 | `played-but-subtle` | 决策 `play`、实际展示 `started`、峰值 `0.850` | 观众真实观感 |

## 边界说明

- **设备分开记录**：每条记录标记 `device: 'desktop' | 'quest' | 'simulation'`，模拟结果不能替代桌面或 Quest 3 真机画面观察。
- **多候选保留不确定**：仅提供粗略时间窗口且命中多条记录时，返回 `ambiguous: true` 并列出全部候选。
- **隐私与记忆边界**：诊断轨仅驻留当前会话内存，不落盘、不包含玩家或伴侣原文，且不把单次反馈自动写成人格或偏好。
