# Mate的表演库

[表演原稿与审核记录](../../../../src/game/expressions.json)放在同一份 JSON 里，方便随代码复查。首批十二项均待审。十项对照语境样例，另有两项倾听草稿「听到好消息」和「听到失利」。仅使用合成对话和可公开的审核引用。

## 创作与预览

- `skills` 保存符合 [表演格式](README.md) 的原稿，始终写 `status: "draft"`。按 `id` 和 `version` 定位。预览直接取原稿，无需发布。修改已送审的内容时追加更高版本，保留旧稿。
- `intent` 和 `speaker` 来自原稿。新意图可以直接使用新 ID。同一 ID 的语义和说话角色保持一致。同一语义只占一个候选，换个演法就升版本。
- 比较名称时统一全半角、大小写，略去空白和标点。`aliases` 每组第一项是展示名，例如「被记住的小惊喜」对应原稿的「被人记住的小惊喜」。同名另起 ID 会被拒绝。其他近义说法由语境审核人判断并补入别名组。
- `speaker: "listener"` 供倾听时选用。`reply` 是合成演示线索，倾听时不必等 Mate开口。比如「录取了」和「没录取」需要不同的反应，「如果我被录取了」还没有结果。听到后半句改口时，要复查先前反应是否及时收住。

## 审核与发布

在仓库根目录运行。第一行列出每版的内容校验值、三档强度和审核引用。后两行把通过校验的新库写到标准输出，原文件保持不变。可在文件名后再传一份待修改的库，逐次验证后复查差异再并入仓库。

```sh
node studio/quest3/deepseek/expressions/library.mjs list
node studio/quest3/deepseek/expressions/library.mjs draft draft.json
node studio/quest3/deepseek/expressions/library.mjs record decision.json
```

也可用 [library.mjs](library.mjs) 的 `addDraft(library, skill)`、`record(library, event)` 返回新库，`reviewSheet(library)` 查看状态。空白审核栏表示尚无批准。

`history` 依次追加决定。每条都要有 `id`、数字 `version`、`action`、UTC 时间 `at`（用 `Date.toISOString()` 格式）和可追溯的 `ref`。引用应能查到审核人、结论和对应版的证据，例如公开的评审评论。不要填私人路径或聊天记录。

| action | 必须满足的条件 |
| --- | --- |
| `art` | 检查 `low`、`medium`、`high` 三档强度，`speech` 说话，`blink` 闭眼，`interrupt` 打断，`front`、`left`、`right` 三个机位 |
| `context` | 检查 `positive` 正例、`counterexample` 反例、`distinct` 同义冲突、`regression` 既有场景重跑结果 |
| `publish` | 同版两项批准齐全后单独发布。新版替换该 ID 的当前版 |
| `withdraw` | 撤回指定的已发布版本。撤回当前版后留空，撤回旧版不影响当前版 |
| `rollback` | 指定要恢复的较早版本。它必须曾发布过，且从未明确撤回 |

`art` 和 `context` 还要分别写明 `approved: true`、审核时看到的 `revision`、`checks` 对象。表中该项的每个检查名都要显式写为 `true`。有一项没看过就保留待审。校验值用于发现送审稿被改动，批准的真实性由维护者按引用复核。验证脚本不产生批准。

## 对话和回放

从 [expression-library.mjs](../../../../src/game/expression-library.mjs) 导入。

- `repertoire()` 同步返回已发布的表演数组。可用 `repertoire(undefined, 'mate')` 或 `repertoire(undefined, 'listener')` 分开取。第一个参数可传临时库。无候选时返回空数组，非法记录抛错。
- `expressionNames[id]` 提供当前库的展示名，便于对照语境样例。`checkLibrary()` 推演所有版本的实际状态，供检查工具使用。
- 保存旧场景时记录 ID、版本、实际强度和时长。`publishedVersion(id, version)` 只查曾发布过的版本，找不到返回 `undefined`。已替换或已撤回的版本保持 `retired`，可用 `samplePerformance` 离线复演，不会重新参与对话。

运行 `npm test` 检查原稿、强度、口型与闭眼、每项正反例和临时发布流程。换版后再用相同场景核对候选。线索测试不预测对话模型的判断，数值检查也无法判定画面是否自然。批准前仍需查看多角度渲染样片、说话和打断效果，并复核实际语境。

## 批量复看

在仓库根目录用下列命令对照每一版的中间拍。输出目录必须为新目录。使用环境变量 BLENDER 指向 Blender 5.2 可执行文件。

```sh
node --experimental-strip-types studio/quest3/deepseek/expressions/plates.mjs \
  src/game/expressions.json "assets/mates/whale-01/models/avatar.glb" .work/face-plates
```

每个文件名给出 id 和版本。列为正面、36°、正侧，行依次为低、中、高强度、发声、眨眼。preview.json 记录模型指纹、稿件校验值、取样位置和权重。单张表不能验证动作连续性，仍需用 preview.mjs 查看视频。发鳍表现需要带对应骨骼的角色另验。生成检查图不会写入任何发布事件。
