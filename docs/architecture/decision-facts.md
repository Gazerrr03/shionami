# 对话和表演此刻各知道什么

[共享事实 #63](https://github.com/Gazerrr03/shionami/issues/63) · [约定送达](agreements.md) · [对话准备](agent.md)

玩家问「你还真记得啊」时，可以分别查三件事。双方有没有说定在比谁先笑，播放器最近有没有实际输出嘴角上扬，以及本轮有没有选中相关收藏。三项独立。选中了往事，仍不能断言玩家已经听到补充。采样到了嘴角上扬，也推不出她当时有多开心、打算怎么表现或谁赢了。

## 每次判断从哪里取

- 听写中，[ListeningReaction](../../src/app/listening-reaction.ts) 只把通过可靠性检查的当前片段送入本地选择。修订替换旧片段，撤回后旧判断不能压掉新回答。普通听写可见当前地点、小屋进度、本局生效规则和实际采样。不会读上一轮的收藏选择，也不启动对话或协商。
- 最终提交时，[Conversation](../../src/app/conversation.ts) 将 [#62 采样](../../src/game/performance-observation.ts) 缩成一个值。近 30 秒、至多 12 次尝试中，实际输出嘴角上扬为 `corners-raised`，只观察到其他变化为 `changed`，没有证据为 `unknown`。客户端报告仅供对话参考，服务端只接收匹配住户的枚举，无法独立验证设备输出。
- [服务端](../../server/api.mjs) 按当前住户、配对状态、页面会话和轮次处理确认的玩家发言。对话可以讨论待确认的提议，表演只取 `active`。收到完整展示回执后，服务端回传生效项或空值。换玩法确认期间沿用旧局，确认后立即替换，并使未完成的旧表演判断失效。
- [Pi 准备](../../server/loop.mjs) 只做一次选择。[来源摘要](../../server/decision-facts.mjs) 使用这一次的记忆数量和路由，明确追问直接标记[短答实际命中的来源](../../server/recall.mjs)。对话按原策略引用获准文字，表演只得来源类别和数量。收藏不能开启工具。地点、同伴位置、昼夜、牵手状态和海玻璃进度来自当轮小屋，提示词按话题取用。表演无需访问存档。
- 普通客户端在现有 `/api/talk` 请求附带 `observation`，同一回复流在台词前下发 `facts`。不新增推理、召回请求或首音前的等待。旧客户端可省略。私密会话只用本次近期对话，不导入普通收藏、常驻备注或普通事件，不收发表演事实。旧记录和角色清单格式不变。
- [DecisionFacts](../../src/app/decision-facts.ts) 只在本轮保留选择。每段字幕真正显示时才增加计数。[Acting](../../src/app/acting.ts) 看到的是这一段的台词及本轮玩家最终发言。调试轨迹没有事实包和台词。完整展示的轮次随下一问带回，未确认完整展示的整对问答暂不进入近期提示，避免把没播的结尾当成共同经历。聊天列表仍保留生成记录。直接挂断且未带回展示状态时，最后一轮也可能被排除。
- 取消收藏会更新撤销版本。为避免携带私人记录标识，正在依赖收藏的答复会保守取消，即使撤下的是另一张卡。独立存在的近期原话仍按近期规则处理。删除一轮或清空记录沿用清除通知，关闭会话事实和旧回执。挂断、换住户、切入或退出私密模式都会换会话、清空采样。普通打断保留已经发生的采样和已确认约定。

## 脱敏对照

同一行比较同一次判断。用合成住户、合成模型流和可暂停的播放回调。A 组固定「你还真记得啊」，B 组固定「小屋里的咖啡杯，你还真记得啊」。B 组把可用候选按时间提供给真实提示词选择，再用 HTTP 回放验证排队、撤销和打断。未返回与已撤销都可能表现为没有命中，原因由测试控制的输入顺序核对。

| 时刻与来源 | 对话侧可用 | 即时表演侧可用 | 排除依据 |
| --- | --- | --- | --- |
| 临时同意改成拒绝 | 只发最终拒绝 | 两次临时片段各带自己的修订号 | 旧修订和撤回回调失效 |
| A，尚未确认 | 没有生效规则，可讨论提议 | 生效项为空 | 单方提出或仅生成答应 |
| A，确认后只计划笑 | 有嘴角规则，无笑的证据 | 同一规则，`unknown` | 尚无采样 |
| A，实际输出后 | 有嘴角规则和嘴角上扬证据 | 同一规则，`corners-raised` | 不推断情绪、意图或输赢 |
| A，换玩法已送达 | 不再有憋笑规则 | 生效项为空 | 旧回执不能恢复旧局 |
| B，收藏尚未返回 | 海玻璃在包上，无收藏引用 | `bag`，命中 0 | 尚无可用候选 |
| B，允许使用一条，播放前 | 小屋进度和选中原话 | `bag`，命中 1，展示 0 段 | 不传原文，不推断已听见 |
| B，第一段展示，第二段排队 | 对话流已生成结尾 | 只见第一段，展示 1 段 | 第二段尚未展示，打断后不回填 |
| B，撤下唯一收藏 | 小屋仍在，收藏引用消失 | `bag`，命中 0 | 在途答复取消，若近期另有原话仍可用 |
| B，自动上限为零或乙住户 | 无甲的收藏引用 | 禁用或命中 0 | 个人设置与住户边界 |
| 指定卡、明确追问 | 仅选中卡，或明确追问命中的来源 | `card` 或 `explicit` 加来源 | 指定卡排除其他对话、备注及其语气影响 |
| 直接报时 | 无自动记忆，仍按工具权限执行 | `direct`，无自动记忆 | 不能沿用上一轮选择 |
| 私密、挂断、删除 | 不接收旧会话回调 | 无旧局、旧采样或旧选择 | 关闭旧会话，拒绝迟到回执 |

## 给 #64 的输入

在现有选择器的 `input.facts` 读取，缺失时仍可沿用原有输入。以下只摘录合成字段。说话者和文字仍用外层的 `speaker`、`text` 和 `history`。

```js
// 倾听，第三版临时片段。不能据此接受提议。
{ speaker: 'user', text: '我同意', facts: {
  phase: 'tentative', utteranceId: 2, revision: 3, active: null,
  observed: 'unknown', place: 'room', story: 'bag'
} }

// 第一句正在展示。即使已经选中收藏，也没有下一句台词。
{ speaker: 'mate', text: '嗯，我记得。', facts: {
  phase: 'presented', presentedClauses: 1, heard: 'unknown',
  active: { terms: { activity: '比谁先笑', rule: '嘴角动就算' },
    by: 'player', turn: 1, acceptedBy: 'mate', acceptedTurn: 1 },
  observed: 'corners-raised', story: 'bag', place: 'room', companion: 'room',
  night: false, holdingHand: false,
  memory: { route: 'ordinary', recentTurns: 0, saved: 1, notes: 0, selection: 'matched' }
} }
```

`confirmed` 指已提交的玩家发言。当前实现按段展示，不能证明听完音频。自动命中只说明存在相关候选，不证明往事正确或她真的惊喜。没有引入后台异步记忆服务，也没有改变表情策略或发布草稿。

## 复现

```sh
node --experimental-strip-types --test tests/harness.test.mjs tests/agent.test.mjs tests/listening-reaction.test.mjs
node --experimental-strip-types --test tests/decision-facts.test.mjs tests/agreement-dialogue.test.mjs tests/agreements.test.mjs tests/performance-observation.test.mjs tests/acting.test.mjs tests/loop.test.mjs
npm run build
node tests/browser/agreement-session.mjs
```

最后一项使用 Chrome 手机布局、临时存档和合成回复，验证换玩法、挂断重连和模拟页面缓存恢复。模型自由回答、真实听感、Quest 设备表现和首音耗时需另测。
