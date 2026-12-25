# 开心与克制的中文回放 · #60

从仓库根目录运行[语境检查](../../tests/performance-contexts.test.mjs)和[开心回放检查](../../tests/joy-replays.test.mjs)。第二条命令可单独复核一例，替换末尾的样例 ID 即可。

```sh
node --experimental-strip-types --test tests/performance-contexts.test.mjs tests/joy-replays.test.mjs
node --test --test-name-pattern '^joy / long-wait$' tests/joy-replays.test.mjs
```

[20 个合成时刻](../../tests/fixtures/joy-replays.mjs)各自从给定前情开始。L1 到 L5 分别可看 `small`、`hobby`、`shared`、`surprise`、`long-wait`。级别表示内心感受。L1 扶正纸船和 L5 等了三年听到的末句都是「真的成了」。把纸船那句改成三个感叹号，仍可安静听完。

## 两次故意选错

- `long-wait` 选择了先停顿，第一帧却已经笑开。检查输出「0 ms 应为 still，实际为 smile」。如果全程静止，最先出错的是 850 ms。
- `remembered` 和 `shared` 都是 L3，五标签对照也都是 `bright`。拿到潜水证时可以直接朝对方笑开。把同一个选择用在「我还记得你最爱那一碗」上，检查输出「不接受『直接笑开』」。这例要看 Mate接到好意时的迟疑和回望。

下表是 `long-wait` 从末句可用时起的四个离线采样点。时间仅供复核这组样例，实际播放节奏另验。

| 毫秒 | 观察到的变化 | phase |
| ---: | --- | --- |
| 0 | 愣住 | still |
| 225 | 仍未笑开 | still |
| 850 | 睁大眼睛 | open |
| 1850 | 流露笑意 | smile |

## 接入离线选择器

```js
import { replayJoy } from './tests/fixtures/joy-replays.mjs'

const results = await replayJoy(decide)
console.table(results.filter(row => !row.ok))
```

- 每次调用只收到 `speaker`、`text`、`prior`、`event`、`active`、`agreement`。每题独立，选择器应从当前输入恢复前情。只见「我被录取了」时可先高兴。三个修订各自假定这次反应已经开始，后半句否定喜悦时都要收住。
- 返回 `{ action }`。不干预用 `none`，延续现有反应用 `hold`，收住并取消后续变化用 `settle`。其他值见样例文件里的 `meanings`。选择 `pause` 时还需返回 `timeline`，按上表顺序提供四个 `{ atMs, phase }`。这些描述可由不同表演实现。
- `expected.still` 表示整个时刻都可以不干预。持续返回 `none` 只通过 5/20，持续返回 `beam` 只通过 4/20。固定五标签仅供对照，单个标签无法证明回望、克制或收住。这里检查合成选择和提交的采样结果，未运行真实选择器、播放或盲评。
