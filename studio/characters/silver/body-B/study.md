# 白银骑士 · 细化 B

B 从身体 A 的副本制作，沿用 V08 的五官、转面修正、发顶和刘海。正面、左侧、背面的整装前景交并比均超过 95%。同坐标的颜色通过率仍为 35% 至 42%，距离原画逐像素对应还有明显差距。

## 怎么看

- [3D 整装](./?view=3d&angle=front) 顶部在身体 A 和细化 B 之间切换，保留当前机位和部件状态。关闭礼服会露出贴身体型，头发、披风、后摆保持各自的开关状态。两个版本默认都显示完整长发。
- [胸饰近看](./?view=3d&angle=front&focus=chest)、[腰封和链饰](./?view=3d&angle=front&focus=belt)、[背面整装](./?view=3d&angle=back)、[无礼服的完整长发](./?view=3d&angle=left&dress=0&cape=0&tails=0)。B 的描线按相机深度差生成，微风默认关闭。勾选微风可观察持续摆动，按加阵风可施加短促冲量。关闭微风后恢复原位。
- 同机位三列依次为原画、身体 A 和细化 B。可查看[正面](review/Study-front.png)、[左侧](review/Study-left.png)、[背面](review/Study-back.png)和[饰件局部](review/Details.png)。三视图分为[贴身体型](review/FIT-Three.png)、[礼服](review/SUIT-Three.png)和[整装](review/DRESS-Three.png)。所有视图保留完整发型。
- [Blender 母版副本](review/Silver-Body-B.blend) 分为 DRESS、SUIT 和 FIT 三个视图层。DRESS 为默认渲染层。打开[整装 GLB](review/Silver-DRESS-B.glb) 可以检查骨骼和七张内嵌贴图。实时描线和风动物理仅在网页运行。网页的贴身体型单独取自 A 的 FIT 网格，与每个版本的整装共用同一套绑定矩阵。

## 按原画评测

基准为已选定的 01 全身图，只有标注框内的膝部使用 02。继承 A 的固定原画前景掩膜、正交相机和缩放。按发顶、脚底、中轴刚性对齐，发顶到脚底为 971 像素。各视角仅做一次等比标定，未对单个部件做图像变形或最佳位置搜索。斜侧只用于目检。A 是本地存档渲染，B 是本次 Blender Cycles 渲染。两者使用相同机位和主灯布置，网页实时光照与描线不计入结果。

|机位|直接前景 IoU，A → B|颜色通过率，A → B|内部边线 F1，A → B|RGB 平均绝对误差，A → B|
|---|---:|---:|---:|---:|
|正面|93.25% → 95.35%|23.13% → 41.86%|68.28% → 75.42%|41.47 → 32.38|
|左侧|88.19% → 95.02%|25.64% → 39.54%|53.42% → 63.68%|38.52 → 34.37|
|背面|92.76% → 95.15%|22.99% → 35.44%|61.58% → 77.21%|44.54 → 33.01|

[正面误差](review/Errors-front.png) · [左侧误差](review/Errors-left.png) · [背面误差](review/Errors-back.png) · [逐项数据](review/metrics.json)

1. 取 648 × 1536 的 RGBA 渲染，用面积权重还原到 432 × 1024，覆盖率至少 50% 计为模型前景。与原画前景求交并比，保留模型发丝和衣物的空隙。沿用 A 的封缝及填孔口径时，B 依次为 95.53%、95.64%、95.39%。轮廓重合无法判断被衣物遮挡的底模、发丝顺序或人物身份。侧面仅略过 95%，受一像素量级的标定误差影响。
2. 模型在白底合成。颜色指标分母为原画和模型前景的并集。两边必须同时有前景，且同一坐标的 8 位 R、G、B 三个通道绝对差均不超过 24。24 是本轮选定的容差。正面 173,348 个位置中，72,556 个通过。若收紧至 12，正面通过率为 10.89%。四舍五入后 RGB 完全相同的正面像素只有 4 个。图上粉红为缺失、靛蓝为外溢、绿色为通过，浅橙和深橙分别表示最大通道差超过 24 和 48。空白背景不贡献通过数。
3. 内部边线取亮度 Sobel 梯度，除以 8 后门槛为 9。排除距轮廓不足 3 个像素的区域。比较双向 2 像素邻域内的精确率和召回率，取调和平均。它允许微小位移，单独用于定位饰件和褶皱，不能替代上一条。
4. 正面固定窗口颜色通过率，头部 40.37% → 48.93%，领巾和胸饰 20.69% → 32.50%，腰部 19.28% → 40.95%，靴筒和鞋 35.60% → 45.50%。窗口包含相邻衣片和发束。侧面超过 48 的重度色差由 38,321 增至 38,690 个位置，仍需处理披风、后发背光和饰件的深度。

## 按部件制作

|部件|身体 A → 细化 B 的整装网格数|做法|
|---|---:|---|
|发型|77 → 114|保留发根、刘海和基础帽层。按背面宽度和侧面进深调整长发。分开过肩束与胸前垂束，新增内层、交叠发束、鬓角和独立细丝，末端逐渐收尖。|
|礼服及靴子|108 → 162|领巾内衬改成折面。胸针、封蜡心形扣、腰链、袖口卷纹、手臂护具、靴筒花纹有独立几何。曲线沿衣片真实深度贴合。两条腰链合计 51 环。|
|披风|7 → 15|肩部双列链饰、扣件、包边与衬里归到同一层。折痕沿披风曲面改变。外层和衬里的明暗沿布片 UV 转折。|
|后摆|4 → 7|调整双片外弧和褶线，内折边和滚边随所属布片移动。|
|头颈、双手|53 → 53|几何与表情修正数据保留。调整肤色和眼睑配色。|

发型借鉴 [80 Level 的分层发束流程](https://80.lv/articles/004adk-005cg-cgma-student-project-voluminous-hair)，先组织大体积，再加交叠束和独立细丝。本次用带截面的封闭网格构造银发。饰件参考 [80 Level 的风格化人物制作拆解](https://80.lv/articles/stylized-character-breakdown-sculpting-in-zbrush-anisotropic-hair)，把有厚度的链、扣与刺绣边留给几何，把织纹放进 UV。两张发丝图集和五张织物贴图随模型保存，原画仅供比对。

## 风动与验证边界

按 [Epic 的低分辨率布料代理思路](https://dev.epicgames.com/documentation/en-us/fortnite/configure-the-simulation-settings-in-unreal-editor-for-fortnite) 将密集装饰与边缘映射到同一组控制点。参考 [Position Based Dynamics](https://matthias-research.github.io/pages/publications/posBasedDyn.pdf) 的位置约束和 [VRM Spring Bone](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_springBone-1.0/README.md) 的惯性、回正和阻尼，在预览中实现独立的小型求解器。

- 后发 7 条链，每条 12 个点，胸前发束 3 条链，每条 7 个点。披风 6 × 9，左右后摆各 4 × 9。总共 231 个控制点。固定上沿，布片加入横纵、斜向和隔点距离约束。以静态悬垂为平衡位置，每步 1/90 秒，做 4 次约束投影。该原型只用于站姿微风，未做完整身体碰撞、自碰撞、跑动测试或物理烘焙。近看饰件仍有局部穿插风险。
- 完整整装 GLB 有 351 个网格，1 套 22 骨骨架，23 个带转面修正的网格。Blender 内包含底模与归档层，共检查 377 个网格、758,322 个顶点，单点最多 4 个权重，归一化通过。头模、发顶、刘海、手和贴身底模的几何指纹校验通过。[左肘 44° 与左膝 35° 试弯](review/Test.png)后回正通过。[检查数据](review/checks.json)
- 使用 Chromium 实测 16 种部件组合、A/B 切换、机位、骨架、不同宽度显示和对照页。风动测试读取实际顶点，发束、披风和后摆有位移，固定点和躯干未动。关闭微风后每个采样网格的顶点坐标恢复初始值。测试记录位于 qa/visibility.json 和 qa/motion.json。

## 复现和下一轮

本地工作树的来源提交为 80d79010ca841023d5b493874ef355caa0b6d75a。身体 A 来自该工作树内的在制母版，35 个来源文件的 SHA-256 见 provenance.txt。保留 source 只读副本，所有输出写到 B 下的 review 和 qa。需要重做时先复制 B 工作目录，再在新目录执行下列命令。建模使用 Blender 5.3.1，数值测量依赖 NumPy、SciPy、Pillow，图表排版依赖 macOS AppKit。只启动本地查看器可运行最后一行。

```bash
blender -b --factory-startup --disable-autoexec --python-exit-code 1 source/Silver-Body-A.blend -P build.py
blender -b --factory-startup --disable-autoexec --python-exit-code 1 review/Silver-Body-B.blend -P export.py
blender -b --factory-startup --disable-autoexec --python-exit-code 1 review/Silver-Body-B.blend -P verify.py
blender -b --factory-startup --disable-autoexec --python-exit-code 1 review/Silver-Body-B.blend -P render.py -- DRESS 18 front left back check
blender -b --factory-startup --disable-autoexec --python-exit-code 1 review/Silver-Body-B.blend -P render.py -- FIT 14 front left back
blender -b --factory-startup --disable-autoexec --python-exit-code 1 review/Silver-Body-B.blend -P render.py -- SUIT 14 front left back
python3 -B metrics.py
swift plates.swift
python3 -B serve.py 62370
```

下一轮优先对照左侧与斜侧，拆分肩披叠层、领巾和胸针，检查佩饰支点，再逐束校正后发明暗与交叠。继续保留 V08 头部和既有骨架。验收时同时看三个机位的直接前景、内部边线和颜色误差，另做抬臂与转身碰撞检查。
