# 09A0 · 雪山玻璃温室

**已确认的设定**　这是一间建在雪山上的玻璃温室，长着很多紫罗兰藤，也是白银的画室。三种状态共用这间画室。原有的海与灯放进画布，房间里隔窗看到雪山。

**本轮试排**　白色拱肋、黄铜吊灯、木地板、蓝色圆毯与画具是试选。为统一比例，按人物身高约 1.86 米估计场景单位。温室内宽 7.2 米，长 10.5 米，拱顶约 4.65 米。花藤采用五瓣花与攀援枝条的幻想造型。雪松和远山为简化几何。

## 怎样看这一版

| 机位 | 观察问题 |
| --- | --- |
| entry · 入口 | 跨进门后，能否同时看见玻璃拱顶、雪山、白银和画布？ |
| side · 窗边 | 画架和高凳之间能否看清人物站姿？ |
| canvas · 画架 | 讨论海的颜色时，画上的灯与他的表情能否同时入画？ |
| meet · 近景 | 在约 1.65 米的交谈距离，窗棂和雪松会不会抢走注意力？ |
| flowers · 花藤 | 藤蔓的密度是否合适，抬头是否还能认出拱架和窗外山脊？ |

机位图按俯视投影标记镜头位置，扇形只表示朝向。使用 [06B](../expressions-06B/study.md) 第 1501 帧核对尺度。保留原姿势，没有设置对话动作或视线跟踪。初次测试侧面时，花盆挡住腿部，调整花盆、侧面机位与吊灯后再出图。近景只做构图评估。下一步可在相同画面测试 09A 的三种回答。

## 本地复现

Blender 4.5 LTS，使用独立进程和新的输出目录。在本目录执行下面的命令，前两行按实际路径填写。06B 副本不存在时，先用上面的 06B 说明恢复。

```sh
BLENDER="$HOME/Applications/Blender.app/Contents/MacOS/Blender"
DEST="$(mktemp -d)"
"$BLENDER" -t 8 -b --factory-startup --disable-autoexec ../expressions-06B/restored/Silver-Z7-F06B.blend --python-exit-code 1 -P build.py -- "$DEST" 1536 12 save entry canvas meet side flowers
python3 pack.py "$DEST" "$DEST/studio.html"
```

输出 Silver-09A0.blend、五幅 PNG 和可直接打开的 studio.html。gallery.html 是打包模板。预览页依赖静帧，编辑模型后需重新渲染并打包。检查脚本可在装好 Playwright 和 Chrome 的环境下从输出目录运行，使用 `node <脚本目录>/check.cjs studio.html`。在 Blender 中切换场景相机后按 F12 看透光效果，实体视图中的玻璃以线框显示。保留 06B 动作数据，工程播放范围限制在定格帧。未接入家园，未做实时性能、人物行走碰撞和手指接触测试。
