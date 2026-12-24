# 09B · 岸上的那盏灯

承接 09A1。把动作与镜头固定，先验证玩家的选择能不能改变对白和眼前的画。试作采用本地视频片段和三张 Blender 画布渲染图，角色由现有骨架驱动。角色不会擅自从长辈切换到恋人或提督。

在画室轻唤他，或直接问「这幅画的海，是不是蓝得太重了？」。他停笔，等玩家回答。三个选项都可随时重试。

| 选择 | 可以观察什么 |
| --- | --- |
| 灯 | 试着压暗水面，提高灯的发光强度。切回原稿判断视线是否先落在灯上。 |
| 海 | 减弱灯光，水面向青蓝过渡。远山保留原来的蓝。 |
| 陪我看看 | 他点头后停下来，不追问，不自己选下一句。 |

在不同关系下比较同一种选择。长辈把判断交还给她，恋人愿意说出自己的感受，提督先考虑看画的目的。对白是原创试写。切换时取消上一次播放回调，清空试色和字幕，从写生重新开始。没有存档写入、外部请求、语音或自由对话。

## 复现

在本目录执行。输入为 [09A 的重建脚本](../rebuild-09A.py) 生成的 Painting.blend。BLENDER、PAINTING 和 DEST 分别指向 Blender 4.5 可执行文件、该工程和新的工作目录。

```sh
"$BLENDER" -t 7 -b --factory-startup --disable-autoexec "$PAINTING" --python-exit-code 1 -P visit.py -- "$DEST" 960 movie art
python3 pack.py "$DEST" "$DEST/visit.html"
node check.cjs "$DEST/visit.html"
```

打包依赖 FFmpeg。测试使用 Playwright 和 Chrome。脚本新渲染 45 到 110 帧，按写生、抬眼、点头和回到写生拆分。等待回答时定格，写生和低头复用部分逆序帧。点击时手腕位置可能出现小幅跳变。灯与海只做切镜试色，回到画室后仍保留原稿。下一步可根据试听或观看意见再决定是否加入呼吸、口型与持久化选色。

## 09B1 · 画室肤色

保持雪景、AgX、机位、衣料与角色动作。原皮肤使用顶点色加自发光，明暗受场景灯的影响很小。第 88 帧里，脸颊和白衬衫的亮度十分接近。仅调整面部材质，目标是保留白皙感，同时让脸能和衣领分开。

[complexion.py](complexion.py) 按双眼和唇部的相对位置在面部网格上写入独立的顶点色，叠加在已有表情色之上。取世界空间法线和固定窗光方向的点积，让低头时的受光变化。耳、颈沿用同一方向，唇线单独收深。它是为这个画室调的手绘阴影，换场景时需重新检查光向。

第 88 帧、960 × 540 渲染输出的局部 RGB 均值。以左上角为原点，坐标为每块的左上角。取样只代表指定区域。

| 位置 | 取样 | 09B | 09B1 |
| --- | --- | --- | --- |
| 面颊 | (612,208) 10×10 | 225 / 216 / 214 | 227 / 204 / 199 |
| 唇线 | (635,240) 10×3 | 223 / 205 / 202 | 221 / 185 / 181 |
| 颈部 | (634,267) 10×8 | 221 / 206 / 203 | 217 / 189 / 185 |
| 衬衫 | (619,386) 12×10 | 220 / 217 / 219 | 220 / 217 / 219 |
| 银发 | (622,136) 10×10 | 194 / 196 / 208 | 194 / 196 / 208 |

需先完成上面的 09B 复现。09B1 复用原稿和两张画布试色，默认不覆盖 09B。省略 warm 参数即可还原原材质。

```sh
"$BLENDER" -t 7 -b --factory-startup --disable-autoexec "$PAINTING" --python-exit-code 1 -P visit.py -- "$DEST/warm" 960 warm=1 movie
python3 pack.py "$DEST/warm" "$DEST/09B1.html" "$DEST"
node check.cjs "$DEST/09B1.html"
"$BLENDER" -b --factory-startup --disable-autoexec "$PAINTING" --python-exit-code 1 -P visit.py -- "$DEST/original" 1920 portrait 88 61 100
"$BLENDER" -b --factory-startup --disable-autoexec "$PAINTING" --python-exit-code 1 -P visit.py -- "$DEST/rose" 1920 portrait warm=1 88 61 100
python3 proof.py "$DEST" "$DEST/proof.html"
node proof.cjs "$DEST/proof.html" "$DEST/comparison.png"
```
