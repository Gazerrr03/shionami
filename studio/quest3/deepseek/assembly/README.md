# deepseek · 整装版

打开 `DeepSeek.blend` 后按空格，默认预览 30 秒的倾听、换重心和回应。用时间轴的「视图 → 清除预览范围」或 Alt+P 查看全部 1,028 帧。切换 `Review | No hair` 视图层可检查头颈。交换文件是同目录的 `DeepSeek.glb`。

| Blender 帧 | GLB 动作 | 用途 |
| --- | --- | --- |
| 1–720 | DeepSeek ︱ Listening | 聊天待机，已有裙摆回弹 |
| 721–832 | DeepSeek ︱ Charleston Side | 侧步 |
| 833–920 | DeepSeek ︱ Charleston Kick | 踢腿 |
| 921–1028 | DeepSeek ︱ Run | 跑步，已有约 11.14 m 的前移 |

动作名中的分隔符是 ASCII 竖线。后三段用于动作测试。默认预览范围不改变 GLB 中的四个独立片段。预览目录中的 DeepSeek.mp4 为 12 秒无声节选，先看正面倾听，然后看背面的鲸尾，最后看近距离回应。Views.png 是同帧四视角，Face.png 是面部与领口检查。

## 装配与调用

- 以 Body V5 独立身体和尾巴为骨架，接上 Head V3 头颈、描边、发型、高光和观察相机。保留原比例、98 根骨骼、30 根指骨、四段鲸尾、左右尾鳍和 21 个面部控制。对鬓发、后发和侧发做局部调整，舞步的侧发增加避让。没有改头型、身体和衣装网格。
- 旧审片模型的表情节奏、相机和脚下阴影已提取到 body-v5/reference/Performance.json。通过 src/game/deepseek-face.ts 转换成 V3 的控制。播放成片时直接使用动画，实时接管表情时在动画更新后调用 bindDeepSeekFace。避免重复叠加裙摆惯性或跑步位移。
- 衣料使用 Drape 色层，GLB 的 COLOR_0 与底图相乘。鲸尾使用 Whale 顶点色。GLB 保留腮红线，Blender 的连续肤色混合和环境遮蔽无法完整复现。
- qa/assembly.json 覆盖 Blender 每一帧，检查颈口持续接触、颈部以外的头身相交、发型与上衣、手部、眼周的相交。qa/identity.json 对照 Head V3 的形态位移、V5 的身体和尾部数据及动画权重。qa/glb60.json 在 60 Hz 抽检 2,570 个时刻的手、袖、腿、裙装和鲸尾等组合。检查不覆盖描边、全部材质、任意动画混合和设备表现。
- 此处输出是原整装版。聊天页的 `public/models/quest3/deepseek.glb` 已由 [发型和表演版](../hair/README.md) 接替，重新导出后还需执行发型工序。旧版 `public/models/deepseek.glb` 保留给离线制作与测试。未在 Quest 真机测帧率。

## 重建

在仓库根目录执行 `bash studio/quest3/deepseek/assembly/build.sh output/quest3/deepseek/tripo/review-new`。目标目录需尚未存在。使用本地 Head V3、Body V5 独立模型、V5 源脚本和 reference 目录、仓库依赖、Blender 5.2.1 与带 libx264 的 FFmpeg。可通过 BLENDER 指定程序位置。

## 动作来源

倾听动作基于 [ReActIdle](https://github.com/Enekoassets/ReActIdle) 的 011 号片段，分发时保留同目录的 ReActIdle-LICENSE.txt。舞步和跑步基于 [CMU Graphics Lab Motion Capture Database](https://mocap.cs.cmu.edu/) 的 93_08、93_03 和 09_01。The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
