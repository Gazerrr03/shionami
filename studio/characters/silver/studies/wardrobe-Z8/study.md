# Z8 · 星纹礼服

从 [Z7 与 06B](../expressions-06B/study.md) 独立派生。Z7、Z8 对照采用相同灯光、相机、[09B1 肤色](../visit-09B/study.md) 和 1501 帧站姿。用 FIT 看试衣层，用 DRESS 看完整礼服。在画室里另比停笔抬眼的第 88 帧。

## 试穿取舍

- 保留身高、骨骼长度、肩宽与腿长。在衣下体块、银色试衣层、外套、腰带和饰件的静止空间使用同一套变形，在所有外套校正键上同步更新。腰部最大横向收束约 7%，腰线处位移上限 19 毫米。另给胸部增加少量前向体积，收薄中背，调整大腿前侧与小腿轮廓。肩关节不做额外外扩。
- 织物用 Blender 节点生成斜纹、细菱格与四角星，在原有颜色上叠加细小凹凸。第一轮的斜向投影把外套一侧拉成长线，第二轮在前中轴镜像，并减弱网格。袖内、侧缝和背部仍需检查拉伸。翻领、深色马甲、浅紫裤料和金属扣分别调整光泽与色调。
- 重新打开工程检查静止与点头时的外套和骨骼。两帧的外套均为 147438 个顶点，坐标有限。没有完成全动作网格碰撞、导出 GLB 或 Quest 性能验收。若进入实时渲染，星纹与微表面需要烘焙。不要直接沿用 Z7 的动态穿插结论。

## 复现

在本目录运行。MODEL 指向恢复好的 Silver-Z7-F06B.blend，PAINTING 指向 09A1 的 Painting.blend。OLD 指向 09B1 的视频帧目录，ART 指向 09B 的三张海景。为 DEST 选一个新目录。

```sh
"$BLENDER" -b -t 6 --factory-startup --disable-autoexec "$MODEL" --python-exit-code 1 -P tailor.py -- "$DEST" 1120 6 cut detail full fit side back save
"$BLENDER" -b --factory-startup --disable-autoexec "$DEST/Silver-Z8.blend" --python-exit-code 1 -P check.py
"$BLENDER" -b -t 7 --factory-startup --disable-autoexec "$PAINTING" --python-exit-code 1 -P ../visit-09B/visit.py -- "$DEST/seat" 960 warm=1 Z8 88 61 movie
python3 ../visit-09B/pack.py "$DEST/seat" "$DEST/Z8-试色.html" "$ART"
python3 gallery.py "$DEST" "$DEST" "$OLD" "$DEST/seat" "$DEST/Z8-对照.html"
node check.cjs "$DEST/Z8-对照.html"
```
