# deepseek的发型、微动作与表情草稿

交付目录为 `output/quest3/deepseek/tripo/hair-v2`。DeepSeek.blend 保留可编辑的角色和四段动作。DeepSeek.glb 与游戏默认的 `public/models/quest3/deepseek.glb` 一致。上一版仍在同级的 assembled 目录。

## 看效果

- preview/DeepSeek-Hair.mp4 是 12 秒、24 fps、无声的 Three.js 实录。依次看日常回应、同帧跑步对照、急停转身和三版草稿。跑步用模型自带的 Run，急停以每秒 2.5 米移动根节点后骤停，专门检查头发。对话里维持原来的散步速度。
- preview/Views.png 和 Layers.png 左边是旧模型，中间和右边是同一个新角色。预览的头发材质叠加了网页的日夜边光。独立 GLB 保留实色发丝和高光，游戏里的动态边光、表演选择和实时运动需要配套程序。
- Blender 的 1–720 帧为倾听，721–832 为侧步，833–920 为踢腿，921–1028 为跑步。需要先清除时间轴的预览范围才能看到后三段。

## 在聊天里创作

1. 输入「创作一个表情，明明开心却装作不在意，呆毛先竖起，然后垂眸，最后偷偷微笑。」
2. 输入「试演刚才的表情」。角色会演一遍。说「把刚才的表情再收一点，慢一点」后，可分别试演刚才的表情和上一版表情。
3. 输入「把刚才的表情改成先抬眉，最后鳍耳抬起」。控制器只允许已支持的表现，超出能力或互相冲突的动作会被拒绝。文字生成的结果可能不同。

普通回合不增加模型调用。游戏在语音起播或字幕出现时，按对话双方各自的用词、相近例句、场景、语气和近期表演判断。可以无动作、保持、淡出或播放。判断以分句为单位，依赖中文文本线索，不能可靠理解所有隐含语义。表演在角色原有神态上短暂叠加，眨眼、口型、指物和摸头保有优先权。换地点和减少动态效果会清除反应。

## 版本与发布

- `studies.json` 是发型审片的三份固定样例。复测时通过单次试演接口播放，方便重复检查转头、抬耳和发梢跟随。旧样例的回落时间取 0.18 秒。
- 游戏中的正式表情库及审核方式见[表情制作说明](../expressions/LIBRARY.md)。手工试演、聊天创作和影片导出均不改变发布状态。
- 影片最后三版来自同一轮本机 Qwen 4B 创作，参数见 qa/Drafts.json。qa/chat.json 是另一次真实聊天页面试演，含第二版与回看第一版的记录。两组均为合成输入，没有使用个人存档。

## 复建和复测

在仓库根目录执行。先准备未随源码分发的本地输入 `output/quest3/deepseek/tripo/`。依赖现有本地 assembled、body-v5 导出脚本、Blender、Node 及项目的 Three.js、GLTF Transform、gltf-validator、sharp、Playwright Core 和 Chrome。可以用 BLENDER 指向可执行文件。脚本默认只写入 .work/deepseek-strands。

```sh
bash studio/quest3/deepseek/hair/build.sh
node --experimental-strip-types studio/quest3/deepseek/hair/verify.mjs
node --experimental-strip-types studio/quest3/deepseek/hair/contact.mjs
node studio/quest3/deepseek/hair/review.mjs .work/deepseek-strands --film
ffmpeg -y -framerate 24 -i .work/deepseek-strands/frames/%d.jpg -vf scale=1440:840:out_color_matrix=bt709,format=yuv420p -c:v libx264 -crf 16 -movflags +faststart -an .work/deepseek-strands/DeepSeek-Hair.mp4
npm run build
npm test
node tests/browser/deepseek-expression.mjs
```

- 发型增加 13 根骨骼，5 区后发、三组两段刘海和双侧鬓发末端。26 束细发与后脑高光合在一张带顶点色的附加网格里。后发和刘海的变形同步作用于原有轮廓和高光。增量约 0.625 MB、11,156 个三角面。
- bake.mjs 对原动作的头部轨迹采样，strands.py 只烘焙新增骨骼。聊天运行时跳过这些新增轨道，根据实际转头与加减速重新求解，保留四段动作原有的骨骼轨道和服装处理。肩与领口用这套角色的角度限位，换衣服或大幅改头型后需重测。
- qa/rig.json 对比原有动作、面部形态、身体和鲸尾，按骨名核对蒙皮。跑步左右间距指原后发在静止姿态高度低于 1.16 米、左右离中心超过 38 毫米、深度小于负 60 毫米的两组顶点，逐帧取变形后重心间距的最大值减最小值。
- qa/contact.json 覆盖 Blender 1,028 帧的头发与眼周、上衣和手部。qa/live.json 采样实时聊天、转身、摸头、模拟急停和散步，检查刘海附近眼部及上衣区域。qa/browser.json 来自构建后的聊天页，用固定分句复放测打断。检查范围不含所有发丝互穿、任意混合、声画逐词同步、Quest 帧率或真人审美验收。

倾听动作基于 ReActIdle 的 011 片段，分发时保留同目录 ReActIdle-LICENSE.txt。舞步和跑步使用 CMU Graphics Lab Motion Capture Database 的 93_08、93_03、09_01。The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

如本机保存了当时的三版创作记录，可在审片命令末尾加 `--drafts output/quest3/deepseek/tripo/hair-v2/qa/Drafts.json`。默认使用仓库中的三份固定样例。
