# 白银骑士 · Z7 肩袖与腋下

[并排预览](index.html) · [Blender 工程](Silver-Z7.blend) · [整装](Silver-DRESS-Z7.glb) · [单件外套](Silver-Coat-Z7.glb) · [21 档数据](../../reviews/wardrobe-Z7/metrics.json)

Z6 抬臂时，袖子下缘被拉成了一段直线，后腋又出现尖折。Z7 保留了 Z6 的单件外套、材质、花纹、UV 和全部三角面连接关系。修改集中在袖山、袖窿、腋下和相邻侧背。右肩使用动作校正，披风侧只调整垂臂褶量。原始版本见 [Z6](../wardrobe-Z6/study.md)，来源提交为 `bf2775f9dc2893dad3e747f9bc7e1103a7e66b32`。

![最高档抬臂的正面对比，左侧 Z6，右侧 Z7](../../reviews/wardrobe-Z7/front.png)

## 怎样查看

从仓库根目录运行下列命令，打开 [本机对照页](http://127.0.0.1:8097/studies/wardrobe-Z7/)。两个模型共用相机、缩放和灯光。网页复用 Z6 与 Z3 的相机控制、渲染模块和材质。

```sh
python3 -m http.server 8097 --directory studio/characters/silver --bind 127.0.0.1
```

1. 在「正面」拖动右臂滑杆，从垂臂到最高，看腋窝弧线和袖山斜褶。切到「白模」排除花纹影响。
2. 选「腋下仰视」检查内弧，转到「后斜」看袖根在肩胛一侧的过渡。切「拉伸」看布边的相对伸长，橙红色接近或超过 30%。
3. 切「整装」看肩章和发束，再切「去遮挡」复核同一区域。此页聚焦右臂，披风和头发保持静止。风场和独立构件检查保留在 [Z6 预览](../wardrobe-Z6/index.html)。
4. Blender 里选中 `Silver | FK`，拖动自定义属性 `Z7 Lift`。两份 GLB 均内置 `Z7 Shoulder fitting` 动作，配合骨骼旋转和四个校正形态键。独立使用时需要同时播放这两类通道。

## 各机位分别观察什么

所有截图左边为 Z6，右边为 Z7。以下是同机位下的目视判断。

| 机位 | 观察结果 |
| --- | --- |
| [正面](../../reviews/wardrobe-Z7/front.png) · [白模](../../reviews/wardrobe-Z7/clay.png) | 抬到最高时，腋下由平直转为连续弧线。袖山前侧出现短斜褶。 |
| [前斜垂臂](../../reviews/wardrobe-Z7/rest.png) · [半抬](../../reviews/wardrobe-Z7/half.png) · [最高](../../reviews/wardrobe-Z7/slant.png) | 初始褶量较浅，随抬臂逐渐加深，褶尖收在袖窿附近。 |
| [正侧](../../reviews/wardrobe-Z7/outer.png) · [肩顶俯视](../../reviews/wardrobe-Z7/high.png) | 肩峰保持圆度，袖山外侧仍有轻微起伏。 |
| [后斜](../../reviews/wardrobe-Z7/back.png) · [背面](../../reviews/wardrobe-Z7/rear.png) | 后腋的窄尖折展开，张力分散到袖管和侧背。 |
| [腋下仰视](../../reviews/wardrobe-Z7/low.png) · [腋下后仰](../../reviews/wardrobe-Z7/inner.png) | 下缘不再出现长直段，后袖有一条随抬臂出现的斜褶。 |
| [抬臂全景](../../reviews/wardrobe-Z7/reach.png) · [整装近景](../../reviews/wardrobe-Z7/dress.png) · [半身](../../reviews/wardrobe-Z7/portrait.png) | 检查袖口落点、肩章、发束和整体比例。 |

## 求解和检查

原假设是袖根权重过渡太窄，抬臂后应能在腋下测到局部拉伸峰值。固定 Z6 的锁骨 4°、上臂 22° 和衣身机位后，在右腋外层取 7,753 条布边。以每版自己的垂臂长度为基准，伸长率等于当前长度除以垂臂长度再减一。只取外层四边面边界，排除内衬厚度和三角形对角线。

| 抬臂滑杆 | Z6 最大伸长 | Z7 最大伸长 | Z7 第 98 百分位 |
| --- | ---: | ---: | ---: |
| 25% | 26.0% | 6.5% | 2.6% |
| 50% | 65.8% | 10.1% | 6.3% |
| 75% | 111.9% | 10.2% | 9.3% |
| 100% | 161.0% | 13.3% | 10.0% |

![对照页的布边伸长率](../../reviews/wardrobe-Z7/strain.png)

- 对垂臂和四个抬臂姿势进行准静态求解。用布边和斜向约束控制拉伸与剪切，用弯曲正则项和局部褶脊引导保留袖山的造型。领口、翻领、袖口和肩章下方有固定区域。将外层的转向传给内衬，拟合上臂权重，再把剩余位移与法线写入姿势校正键。
- 初次求解时，最高档出现肩章底座压入袖山的问题。扩大底座下面的固定区后，按滑杆每 5% 复查一次。21 档均未检出肩袖区域非邻接三角面自交，检查所及的 138 个邻近图元中，头发、披风、肩章、领巾、胸饰及手套均未检出与该区域相交。
- 重开 Blender 工程并读回 GLB，21 档外套顶点的最大坐标偏差为 0.00000258 模型单位以内。固定裁片拓扑，用同一批布边复测。数据文件中的边长比为最小值、中位数、第 98 百分位及最大值。
- 这是指定动作范围内的造型校正。褶脊位置含人工引导，未标定真实布料参数。检查不含过头抬臂、左臂带披风大幅活动、与风场叠加或有意缝入衣身的滚边及袖箍。

## 复现

使用 Python 3.12、NumPy 2.5.5、SciPy 1.18.1 和 Blender 5.3.1。在本目录运行以下命令，重建结果输出到独立目录。验证脚本以本目录下的两份 GLB 为参照。

```sh
out=$(mktemp -d)
python3 -B bake.py "$out"
cmp "$out/Silver-Coat-Z7.glb" Silver-Coat-Z7.glb
cmp "$out/Silver-DRESS-Z7.glb" Silver-DRESS-Z7.glb
blender -b --factory-startup --disable-autoexec --python-exit-code 1 ../wardrobe-Z6/Silver-Z6.blend -P author.py -- "$out"
blender -b --factory-startup --disable-autoexec --python-exit-code 1 "$out/Silver-Z7.blend" -P verify.py -- "$out/metrics.json"
```

制作研究版保留在 Silver 分支，未接入正式角色包。
