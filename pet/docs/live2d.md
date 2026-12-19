# 这和「真 Live2D」差在哪

先把结论写在前面：**项目里的 `deepseek-v5-1.glb` 是三维骨骼模型，不是 Live2D 的 `.moc3`。** 桌宠用它的骨骼、表情 morph 和动画，在透明置顶窗口里复刻了 Live2D 桌宠的交互与观感；但它本身仍然是一个 3D 模型，不是 Cubism 工程文件。

## 为什么不能直接转成 moc3

| | GLB（本项目的模型） | Live2D `.moc3` |
| --- | --- | --- |
| 几何 | 三角网格 + 111 根骨骼蒙皮 | 由画师切好的二维 art mesh（分层贴图） |
| 变形 | 骨骼旋转、顶点权重、morph | 参数驱动的网格顶点变形 |
| 表情 | 59 个面部形变、38 个同步描线形变 | 参数（ParamEyeLOpen、ParamMouthForm…） |
| 物理 | 无内置物理，靠骨骼动画 | `physics3.json` 的摆子/风 |
| 动作 | 烘焙骨骼动画 | `motion3.json` 关键帧 |
| 素材 | 一张脸、一张头发贴图 | 分层：眼白、瞳孔、眼睑、腮红、嘴、刘海、后发… |

`.moc3` 的变形数据来自二维分层美术，自动把 3D 网格"压"成 moc3 会得到碎裂的脸和互相穿插的头发。所以正确路线不是转换，而是**沿用同一套表情/动作词汇重新做一层 2D 美术**，或者像这里一样用 3D 模型去实现 Live2D 的行为。

## 桌宠实际上复刻了哪些 Live2D 能力

| Live2D 概念 | 本项目的实现 |
| --- | --- |
| 眨眼 | `Blink.L/R` morph + 2–6 秒随机眨眼时钟；`Lid.Soft`/`Lid.Wide` 按 `1 - Blink` 归一化，和游戏里的脸部规则一致 |
| 说话口型 | 音频 AnalyserNode 的 RMS → `Lip.Open`（快起慢落），频谱高低频比例 → `Lip.Round`；没有音频时才用正弦包络 |
| 表情 | 59 个面部形变可组合，当前有 9 个预设：neutral / smile / happy / shy / surprise / sad / sleepy / pout / attention |
| 视线跟随 | `LookSide`（±1）、`LookDown`（0–1）驱动瞳孔，再按 Head → Neck → Chest 分层旋转头部 |
| 物理摆动 | 弹簧：`Curl`（呆毛）、`Fin.L/R`（耳鳍）、`Tail1–4 + Fluke`（鲸尾）、`Lock/HairTip`（前发），输入是头部朝向与拖拽速度 |
| 裙摆×腿接触 | 直接用小屋的 `src/game/deepseek-skirt.ts`（服务端去类型后作为模块提供），不是重写的近似。每帧按膝/小腿/踝/脚跟/脚尖与裙锥的侵入量打开 `Skirt.*`、`Hem.*`，带上升硬接触与下落阻尼 |
| 命中区 | 对蒙皮网格做射线检测，再按"最近骨骼 + 头部局部坐标 + 高度带"分成 11 个部位：head / face / cheek / curl / fin / hand / skirt / tailTurn / tail / leg / body。头部用骨骼自身坐标系，跟随模型内建的 3/4 侧身，否则鼻子会偏、两侧脸颊面积不等 |
| 悬停提示 | 光标处画一个按部位变色的环，进入热区时弹一下，停留 0.3 秒显示部位名和「按住」标签；移动时标签不会重新计时 |
| 按下反馈 | 环缩到 0.86 倍、触点冒一圈小波纹，同时骨骼做 0.24 秒的接触轻缩（摸头压呆毛、碰鳍抖鳍），单击/长按的决定仍然留到松手 |
| 长按 | 0.62 秒内没有位移时，环变成顺时针蓄力条，填满后脉冲并提示「松开就好」；松手换成"停留型"反应（长摸头 / 牵手 / 揉脸 / 抱抱 / 按住裙摆 / 缩脚连踢） |
| 松开反馈 | 单击在触点冒部位色波纹与爱心（不再统一从头顶），长按给更大的波纹；连点第三次出现「够了啦 ×3」并嘟嘴 |
| 左右侧 | 摸头偏头、击掌抬手、踢腿抬脚都按 `pokeSide` 选被碰的那一侧；屏幕右侧对应模型的 `.L` 骨骼 |
| 转身 | 整体绕 Y 轴旋转，把藏在身后的鲸尾转到可见面，此时鲸尾成为真实可点区域 |
| 动作 | 4 段烘焙动画（待机、两种舞步、跑）。27 个反应中，3 个直接播放动画，24 个使用程序化叠加（详见 [动作库](actions.md)） |
| 2D 观感 | 18° 窄视角、unlit 贴图 + 墨线、透明悬浮、脚下一块柔和接触阴影 |
| 桌面整合 | 无边框透明置顶窗、只在她轮廓上接收鼠标、整窗拖动、菜单栏图标、位置记忆 |

## 如果以后要换成真正的 Live2D

窗口、托盘、穿透、拖窗、菜单这些桌面层不用动，替换渲染层即可：

1. 保留 `main.mjs`、`preload.mjs`、`server.mjs`、`voice.mjs`：窗口尺寸 420×620（可缩放）、`setIgnoreMouseEvents` 的命中穿透、整窗拖动、配置存档、语音合成与缓存都通用。`server.mjs` 里 `/game/` 的 TS 去类型加载也可以继续用，只是换成 Live2D 后裙摆解算不再需要（2D 网格没有自碰撞）。
2. 换掉 `../shared/rig.js`（桌宠与手机端共用）里的绑定层：
   - Cubism Web SDK（官方，需要 `live2dcubismcore.js` + `.moc3` + `model3.json`），或
   - `pixi-live2d-display`（社区，PIXI 应用 + Live2DModel）。
3. 保留 `../shared/expressions.js` 的词汇表和 `actions.js` 的编排，把每个反应映射到 Live2D 参数：
   - `Blink.L/R` → `ParamEyeLOpen` / `ParamEyeROpen`
   - `Blush` → `ParamCheek`
   - `Lip.Smile.*` → `ParamMouthForm`
   - `LookSide/LookDown` → `ParamAngleX/Y`、`ParamEyeBallX/Y`
   - 呆毛/鲸尾/发梢 → `ParamHairFront` 等物理摆子参数
4. 命中区换成模型自带的 `hitAreas`（`model3.json`）。现在的部位表可以直接映射：头 → `Head`，脸 → `Face`，胸 → `Body`，呆毛/耳鳍/鲸尾各自设 `HitArea`；悬停环、蓄力条、长按分流、转身这些逻辑与模型格式无关，照旧。
5. 口型仍然来自音频包络：Cubism 里换成写 `ParamMouthOpenY`（现在是 `Lip.Open`）和 `ParamMouthForm`（`Lip.Round`），`voice.js` 一个字都不用改。
5. 拖动仍然是「主进程移动窗口 + 渲染层做惯性倾斜」，与模型格式无关。

## 如果要从这个角色做可发布的 .moc3

需要美术侧的工作，而不是代码自动生成：

- 以 `studio/quest3/deepseek/` 里的正面/侧面参考和现有贴图为底，在 Cubism Editor 里分层切图：后发、身体、脸、眼白、瞳孔、上眼睑、下眼睑、腮红、嘴、刘海、呆毛、耳鳍、鲸尾。
- 用本项目的表情表当"参数清单"：眼睛 12 个、嘴 5 个、腮红 1 个、视线 3 个，正好对应 `src/game/deepseek-face.ts` 与 `renderer/expressions.js` 里的目标名。
- 物理摆子直接照 `Curl`、`Fin.L/R`、`Tail1–4`、`Lock.L/R` 的层级建。
- 动作可以把 `Listening` 的 30 秒循环和 Charleston 两段用 Cubism 的动捕/曲线手 K。

在这之前，当前这版桌宠是可运行、可交互、可回归测试的 Live2D 风格实现，并且表情与命中区的数据表就是未来迁移到 moc3 的参数清单。
