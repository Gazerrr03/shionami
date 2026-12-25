# Mate刚刚笑了吗？

[#62](https://github.com/Gazerrr03/shionami/issues/62) 的[对照测试](../../tests/performance-observation.test.mjs)只在内存中启用同一段一秒的「忍笑」，分别走倾听、语音开口、纯字幕三条路径。下表是可控时钟下的播放器输出。时间是测试实际采到的帧，单位为毫秒。未做真人或 Quest 观察。

| 意图 | 播放器实际输出 | 何时停止 | 能确认什么 |
| --- | --- | --- | --- |
| 提议忍笑 | 还没播放 | 尚未开始 | 仅有提议，笑意未知 |
| 想忍笑，播放器被排练占用 | 本次无输出，排练另有微笑 | 请求被拒绝 | 排练的笑不能算给本次 |
| 想忍笑，播放凭据已失效 | 无 | 开始前过期 | 来不及演，笑意未知 |
| 接受忍笑后立即撤回 | 无 | 0 撤回，150 已静止 | 被取消，笑意未知 |
| 忍笑刚开始就被打断 | 200 抬眉 0.6 | 200 撤回，350 已静止 | 有变化，笑意未知 |
| 忍笑到一半被打断 | 200 抬眉，450 嘴角上扬 0.8，490 仍在消退 | 450 撤回，640 已静止 | 露出过笑意，后来收住，重复撤回仍是一次 |
| 完整演完忍笑 | 450 嘴角上扬，700 仍有笑意 | 1000 自然结束 | 露出过笑意，自然结束 |
| 演「确认一下」 | 200 嘴角上扬 0.45 | 220 切换到减少动作 | 名称不同，仍有笑意证据 |

## 后续决策怎样读

[Conversation.recentPerformances()](../../src/app/conversation.ts) 返回当前设备、当前住户、当前普通会话的快照。只保留提议至今未满 30 秒的最近 12 次请求，拒绝和过期也占名额。清空、切换住户、切换私密模式、挂断或离开页面会清除旧记录。重开同一住户也不会接收上次的迟到结果。只在内存中保存来源、表演 ID 和版本、尝试编号、状态和时间，不保存台词或音频。

- 问某一次时，按 `attempts` 中的 `attemptId` 查看。顶层 `smile` 只回答回顾范围内是否有过证据。上一次笑过，最近一次可能仍是 `unknown`。
- [记录器](../../src/game/performance-observation.ts) 对[播放器](../../src/game/deepseek-performance.ts)实际输出的控制量设 0.025 门槛。首个达到门槛的变化记入 `firstChangeAtMs`，首次嘴角上扬记入 `smileAtMs`，结论为 `corners-raised`。正在收回为 `releasing`，收回后为 `cancelled`，自然结束为 `completed`。停止时间见 `endedAtMs`。
- 基础表情、排练和上一段表演的余动不为本次提供证据。测试另用基础嘴角 0.22 验证收回后恢复原值。门槛不代表人眼可见度，记录不证明最终画面、露齿、发声或玩家看到。超界、未覆盖或证据不足时返回 `unknown`，不能断言从没笑过，也不能判输赢。

在仓库根目录复跑以下命令，无需更改发布库。

```sh
node --experimental-strip-types --test tests/acting.test.mjs tests/deepseek-performance.test.mjs tests/listening-reaction.test.mjs tests/performance-observation.test.mjs
```
