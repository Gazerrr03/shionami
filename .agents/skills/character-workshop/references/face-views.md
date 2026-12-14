# 同机位遮挡对照

在独立 Blender 进程运行。脚本会打开源文件，设置临时相机并输出静帧，不保存场景。使用 Blender 4.5 的 Cycles 或对应的 bpy 环境。选用没有相机切换干扰、适合方形直出且目标物不透明的场景。检查合成器和外部依赖是否会改变画面。

在工作目录准备 JSON。下面是示意，集合名、控制与尺寸应改为实际值。已有机位配方时优先复用。

```json
{
  "source": "portrait.blend",
  "frame": 1,
  "controls": {"Rig": {"Blink": 0.0, "Smile": 0.0}},
  "hide_collections": ["Hair"],
  "target": [0, 0, 1.6],
  "span": 0.32,
  "size": 768,
  "samples": 8,
  "views": [
    ["front", 0, 0, 0],
    ["right35", -35, 0, 0],
    ["left35", 35, 0, 0],
    ["portrait", 0, 0, 0.65]
  ]
}
```

- source 相对配方文件。可加 sha256 固定母版摘要。controls 是对象名到数值自定义属性的映射。没有这些属性时省略，先确认起始帧表情一致。
- target 是世界坐标，span 是目标平面上的横向宽度，均用场景单位。宽度要能容纳各角度下的头部。size 是方图边长像素数。
- 每行依次为唯一名称、方位角、仰角、透视距离。相机从世界 −Y 朝向目标，正角向 +X。正仰角从上方看。距离为 0 时用正交投影，正值按目标平面宽度设定透视焦距。位于目标前后的点仍有透视差。
- hide_collections 填需要隐藏的集合全名。检查对象是否同时链接到其他可见集合。确保两层输出确实发生预期变化。

在 Skill 目录执行，输出目录须为空或尚不存在。Blender 命令行的双横线分隔脚本参数。

```sh
blender -b --factory-startup --python-exit-code 1 -P scripts/face_views.py -- /path/to/recipe.json /path/to/review
```

也可以在匹配版本的 bpy 环境中执行 `python3 scripts/face_views.py recipe.json review`。

每个机位输出 full、clear 两张 JPEG。report.json 记录配方、来源摘要、相机矩阵与各文件摘要。逐对核对相机矩阵相同，人物表情不变，遮挡物确实消失。隐藏物体也会改变投影、反射和阴影，若需要定量归因，用同机位的几何射线或物件索引进一步区分。小面积特征对采样分辨率敏感。
