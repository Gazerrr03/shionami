# Mio · 单网格头肩运动样件

[播放 MP4](Mio-motion.mp4) · [在 Blender 打开](Mio-study.blend) · [含实时弹簧定义的 GLB](Mio-live.glb) · [通用动画 GLB](Mio-baked.glb) · [实测数据](measurements.json)

**要看效果**：打开 `Mio-study.blend`，按空格播放 0–179 帧，30 fps。第 16 帧看角色左耳（画面右边），第 43 帧看另一侧，第 69、97、137 帧对照受惊、回避和回望。选择唯一网格，在数据属性看形态键。要看骨架，打开视口叠加，选择 `Mio | Rig`，打开骨架的「在前面显示」。手动改姿态前请先另存副本并暂停对应动画轨道。

**要调实时弹性**：改 [head.mjs](source/head.mjs) 中 `chains` 的刚度与阻尼后重跑 [motion.mjs](source/motion.mjs)。`Mio-live.glb` 保留主动动作和 `VRMC_springBone`，需要有弹簧求解器的载入端。`Mio-baked.glb` 和 `.blend` 记录了已经算好的运动；在 Blender 拖头不会重新计算弹簧，不能再给烘焙的骨链叠一次物理。

## 样件证明了什么

这是根据设定另建的简化三维头肩模型，验证绑定结构，不用来验收最终画风。一个蒙皮网格、一个骨架、18 根骨骼（含末端定位骨）、5 条弹簧链、8 个实际模拟的关节。网格包含彼此不焊死的表面，不能据此假定任意生成的粘连模型都能直接绑定。60,844 个三角形是样件的几何量，不是 Quest 的性能目标。

| 分工 | 实际对象 |
| --- | --- |
| 主动姿态 `Performance` | `Head` 控制头，`FinL`、`FinR` 独立控制耳根，`Curl` 控制呆毛根。 |
| 跟随 `Springs` | 左右耳尖 `FinSoftL/R`，呆毛 `CurlMid → CurlSoft`，左右鬓发 `LockL/R → LockMidL/R`。 |
| 定位 `Anchors` | 根节点和末端，默认隐藏。 |
| 面部形态键 | `blink` 眨眼、`avert` 移开视线、`bashful` 抿嘴等局部变形、`blush` 红晕、`smile` 微笑、`aa` / `oh` 口型。 |

脚本用项目的 `@pixiv/three-vrm` 弹簧模块载入实时版，初始化静止姿态，按 60 Hz 演算六秒，再用普通 Three.js 重载烘焙版。两次都采样**蒙皮后的顶点**，换算回头部坐标，排除整体转头带来的位移。

| 测试窗口 | 结果（相对于初始姿态的峰值） |
| --- | --- |
| 0.22–1.03 秒，左耳单动 | 左耳尖 45.504 mm；右耳尖、呆毛、头部固定点均 0 mm。 |
| 1.32–1.92 秒，右耳单动 | 右耳尖 45.467 mm；左耳尖剩余 0.009 mm。 |
| 2.51–4.54 秒，害羞 | 呆毛末端 21.056 mm，含主动动作和惯性；全片 `CurlSoft` 弹簧偏转峰值约 4.52°。 |
| 5.95–6 秒，回稳 | 五个采样点均距静止位置不足 0.05 mm。 |

361 个时间点上的烘焙回放最大误差小于 0.001 mm，仅代表该样件的五个采样点，不代表设备帧率、碰撞或整身质量。两份 GLB 均通过 glTF 基础校验，弹簧扩展另由实际求解器检查。样片由保存后的 `.blend` 重新打开并渲染，无音轨。

## 如需重建

只看样件无须运行代码。以下在已安装项目依赖的仓库根目录运行；会重写同名样件，请先备份手工改动。Blender 步骤使用单独的后台进程，测试版本 5.2.1。macOS 如未把 Blender 放进 PATH，可直接使用下面的路径。

```sh
study=docs/quest3/whale-maid-tripo/rig
blender=/Applications/Blender.app/Contents/MacOS/Blender
node "$study/source/motion.mjs"
"$blender" --background --factory-startup --python-exit-code 1 --python "$study/source/blender.py"
frames=$(mktemp -d)
"$blender" -b "$study/Mio-study.blend" -o "$frames/mio-" -F PNG -s 0 -e 179 -a
ffmpeg -framerate 30 -start_number 0 -i "$frames/mio-%04d.png" -c:v libx264 -crf 16 -pix_fmt yuv420p -movflags +faststart "$study/Mio-motion.mp4"
```

如果只拿到了压缩包，重建脚本依赖 Node.js、`three`、`@pixiv/three-vrm` 与 `gltf-validator`。使用 [blender.py](source/blender.py) 仅需已提供的烘焙版 GLB 和 Blender。视频编码另需带 H.264 编码器的 FFmpeg。
