# 首批 12 项表情库发布审核记录 · #10

所有 12 项表情在 Face V5.1（[deepseek-v5-1.glb](../../assets/mates/whale-01/models/deepseek-v5-1.glb)）下完成 `art`（低/中/高三档强度梯度、说话协同、全眨眼优先、打断平滑复位、正/左/右三视角预览计划）与 `context`（正例命中、全量反例排除、同义去重、全量回归）复核，并已写入 [expressions.json](../../src/game/expressions.json) 的 `history` 正式发布。

## 发布清单

| ID | 角色 | 意图 | 修订哈希 | 反例数 | 视角数 | 备注 |
| --- | --- | --- | --- | ---: | ---: | --- |
| `stifled-laugh` | `mate` | 忍笑 | `71a4c1e7` | 6 | 3 | 生效憋笑约定时由 `#64` 三层克制组合优先接管，避免静态提前破功 |
| `remembered` | `mate` | 被人记住的小惊喜 | `35414a39` | 7 | 3 | 通过 |
| `checking` | `mate` | 偷偷确认 | `ef8d0eca` | 6 | 3 | 通过 |
| `relief` | `mate` | 松口气 | `65f84ad9` | 7 | 3 | 通过 |
| `hesitation` | `mate` | 欲言又止 | `7ac2aafd` | 5 | 3 | 通过 |
| `listening` | `listener` | 认真倾听 | `71c4f8a2` | 6 | 3 | 通过 |
| `composure` | `mate` | 强装镇定 | `be4247e0` | 6 | 3 | 通过 |
| `wry-smile` | `mate` | 无奈地笑 | `e9e7589c` | 6 | 3 | 通过 |
| `recall` | `mate` | 回忆 | `337ad45f` | 6 | 3 | 通过 |
| `confusion` | `mate` | 困惑 | `e318c775` | 6 | 3 | 通过 |
| `warmth` | `listener` | 听到好消息 | `28f921e0` | 21 | 3 | 通过 |
| `concern` | `listener` | 听到失利 | `a5829c42` | 11 | 3 | 通过 |

## 复核与治理验证

```sh
node studio/quest3/deepseek/expressions/library.mjs list
node --experimental-strip-types --test tests/expression-library.test.mjs tests/performance-router.test.mjs tests/expression-decision.test.mjs
```

- 任一已发布项若需替换或撤回，继续通过 `library.mjs` 追加 `withdraw` / 新版本 `art + context + publish` / `rollback` 事件，不手改 `status`。
- 离线合成与桌面回归已通过；Quest 3 真机近距双眼画面复看将在集中终验阶段补充实测记录。
