# deepseek的面部控制 · M1

[角色总单](https://github.com/Gazerrr03/shionami/issues/1) · [M1 面部控制与造型保真](https://github.com/Gazerrr03/shionami/milestone/1)

**先保住同一张脸。** 中性网格、妆面、原来的 38 根骨骼和原表演保持不变。把原先会同时改变眉、眼、嘴的动作按顶点所属区域拆开。两侧嘴角在唇中央 10 mm 内平滑过渡，两侧合起来还原原来的微笑。没有按机位切换的脸型。

有一处刻意的几何修正。V2 大幅微笑或抿嘴时，嘴角移动快于周围皮肤，即使上下唇线顺序正确，旁边的三角形也可能相互穿过。`support_corners` 让两侧共 182 个外围顶点分担嘴角的移动，越靠近外层接缝与内层唇线，跟随量越小。两条边界保持原位。验证时单独报告这些点，避免用整脸平均值掩盖局部问题。

## 两种使用方式

- 回放原来的 17 秒表演时，直接播放导出文件里的 `DeepSeek | Greeting`。旧曲线在闭眼前已经把部分眼型收住。迁移只按区域复制曲线，不能再做一次实时混合。
- 创作下一帧时，给 [deepseek-face.ts](../../../../src/game/deepseek-face.ts) 一份完整意图。未写的值回到零。眼睑、眉、嘴角可以由不同动作提供。这里不判断何时应该表演，语境路由在 M3。

```ts
// faceMesh 指向新版 GLB 的 Face 网格。每个模型绑定一次。
const face = bindDeepSeekFace(faceMesh)
const pose = {
  'Brow.Inner.L': 0.75, 'Brow.Inner.R': 0.6,
  'Lid.Soft.L': 0.6, 'Lid.Soft.R': 0.6,
  'Blink.L': 1, LookSide: -0.48, 'Lip.Tense': 0.8, Blush: 0.65,
}
// 在 AnimationMixer.update 之后写入。每帧从原始意图求值，避免累加。
face.apply(pose, { open: 0.68, round: 0.4, weight: 0.9 })
face.apply(pose) // 语音交还嘴型后，保留本来的表情
face.reset()     // 只清空脸部控制
```

把 `src/game/lips.ts` 的开口和圆口采样传给 `open` 和 `round`。说话时 `weight` 从 0 增加到 1，结束时淡回 0。带 `open: 0` 的语音帧表示说话中闭唇，不传语音表示还给原表情。时间曲线由调用方决定。使用时避免把上帧已经混合的权重再次作为意图。

## 21 个控制项

左右均以deepseek本人为准。`.L` 和 `.R` 分别可调。所有默认值为 0，除水平视线外均为 0 到 1。未知项忽略，非法数值回到默认值，非法的语音采样会被忽略。

| 输入 | 区域 | 组合行为 |
| --- | --- | --- |
| Blink.L/R | 单眼闭合 | 占用本侧眼睑，眉、虹膜和另一只眼保留原状态 |
| Lid.Soft.L/R、Lid.Wide.L/R | 柔和眼型、睁大 | 同侧两者按比例分配可用幅度，随眨眼连续减弱 |
| Brow.Warm.L/R、Brow.Inner.L/R、Brow.Lift.L/R | 温和眉、提眉内侧、抬眉 | 每侧三项总量至多为 1 |
| Iris.Soft | 虹膜和高光的柔和变形 | 旧害羞表演的瞳形调整，和视线移动分开 |
| LookSide、LookDown | 双眼横移、下看 | 横移为 −1 到 1，正值朝角色左侧，保留负方向 |
| Lip.Smile.L/R、Lip.Tense | 两侧嘴角、抿嘴 | 抿嘴与两侧较强的笑意共享上限。随张口释放波浪线，按原嘴角上提量 1.8485 / 2.6108 保持嘴角高度 |
| Lip.Open、Lip.Round | 原张口、原惊讶的圆口 | 共享开口总量。语音的圆口程度在这两种开口间插值 |
| Blush | 腮红 | GLB 保留腮红线。Blender 原材质另有肤色混合 |

原始数据和分区映射在 `faceTargets`。新增表情优先组合现有项。只有缺少独立的几何动作时才增加控制项。修改分区后检查 `build.py` 的形态重组误差。新增互斥组时同步检查 Blender 的驱动和实时计算是否一致。

## 从本地基线重建

需要本地 Head V2 的 `DeepSeek.blend` 和 `DeepSeek.glb`、项目依赖及 Blender。验证环境为 Node 24、Blender 5.2.1。两个输入文件的 SHA-256 固定在 [baseline.py](baseline.py)。换底模要重新核对分区、顶点顺序、动作和视觉基准。工作室生成物不入 Git。

```sh
npm test
npm run build

# 从仓库根目录运行。最后的目录必须是新目录，以免覆盖手工精修。
base=output/quest3/deepseek/tripo
bash studio/quest3/deepseek/face/build.sh "$base/head-v2" "$base/head-v3-check"

# 还要样片与对照图时，使用支持 libx264 的 FFmpeg 和 ffprobe。
PATH="/opt/homebrew/opt/ffmpeg@4/bin:$PATH" bash studio/quest3/deepseek/face/build.sh \
  "$base/head-v2" "$base/head-v3-review" --proof
```

可用环境变量 `BLENDER` 指定 Blender 可执行文件。脚本在独立后台进程运行。未找到本机黑体时图板按相同顺序排版，省略文字。仓库的默认角色仍使用原加载路径和控制接口，替换游戏角色要另做骨架、服装和性能验证。

## 怎么复查

| 任务 | 验证与产物 |
| --- | --- |
| [#2](https://github.com/Gazerrr03/shionami/issues/2) | `review/baseline.json` 含源文件指纹、中性网格指纹、逐帧权重、骨架指纹、顶点最大误差及其所在区域。数组下标 0 对应第 1 帧，误差单位 mm |
| [#3](https://github.com/Gazerrr03/shionami/issues/3) | `geometry.py` 按实际保存的几何检查上下睑顺序、正面眼睑环翻折、眼睑环与虹膜高光和眼白三组之间的三角形相交。单侧闭合残隙不超过 0.2 mm |
| [#4](https://github.com/Gazerrr03/shionami/issues/4) | 检查唇部最内环上、下边界沿横向没有折返，所有折点处保持上下顺序。检查口腔内面方向，检测唇周和口腔内面不共享顶点的三角形是否相交。查看 `Mouth.png` 的开合、圆口、释放 |
| [#5](https://github.com/Gazerrr03/shionami/issues/5) | `controls.json` 给出映射和范围，`sliders.json` 检查 Blender 重开后的驱动与实时结果。单元测试覆盖异常、复位和冲突 |
| [#6](https://github.com/Gazerrr03/shionami/issues/6) | `runtime.json` 报告 Three.js 读回。核对每个具名形态的位移、所有骨骼、原动画全部头部顶点、基础网格属性及贴图。Blender 与 GLB 分别对照各自的 V2 文件。唇周指定的 182 个支撑点允许移动 1.1 mm，其他所有点的最大误差上限为 0.001 mm |

`review/Head.blend` 中选中 Head，打开物体属性的自定义属性，拖滑杆。第 1、25、49、73、97、121、145、169、193、217、241 帧分别为正面、两侧 36°、58°、两侧正侧面、俯、仰、斜俯、斜仰和近距。每次换机位保持表情不变。完整 `DeepSeek.blend` 可切换到 `Review | No hair` 视图层。

`--proof` 生成的 `Original.png` 上下两行是相同原动画。另看 `Mix.png`，上排刻意将 V2 形态直接相加，下排用相同意图经受约束的混合器计算。原动画没有用过上排的极端组合。视频为 Blender 机位检查，开口测试使用人工设计的曲线。采样通过只代表这些状态，不保证所有插值、侧面遮挡和设备性能都满足要求。

## 同机位动态复看

`Mouth.mp4` 左侧为 V2，右侧为 V3，固定机位、语音曲线和 24 fps 时钟，依次播放微笑、害羞和惊讶。左侧用 V2 当时可用的 Parted 与 Surprise 直接叠加来模拟测试，圆口会牵动整张脸。右侧使用独立口型。这是压力测试，原版动画的保真对照请看 Original.png。

嘴角补偿保留同一元音下的相对情绪。圆口本身也会带动嘴角，无法保证绝对高度恒定。查询 `faceControl('Lip.Tense')` 或 `controls.json` 的 inventory 可查看共同限幅和随开口释放的规则。`Face.mp4` 左右均为 V3，分别演示带发运动机位和无发正面。
