# 潮间的 VR 组件库

VR 组件库已并入 Mate 控制台的「VR 界面」标签。双击 [打开VR组件库.command](../../打开VR组件库.command)，或运行 `npm run ui:edit`，再访问[本机控制台](http://localhost:5190/#vr-ui)。游戏里的「控制与设置 → Mate 控制台」也能进入。首次缺少背景图时，会使用本机 Chrome 和一次性测试存档拍摄日落与夜晚。预览页和背景图留在本机，不进入游戏包。

## 调整液态玻璃

三条滑杆支持 0 到 100 的整数，右侧可直接输入百分比。50% 对应原版效果。透明度控制能透过多少场景光，模糊程度控制背景细节，边缘高光控制弧边的亮度。文字和按钮图标始终保持清晰。三个数值同步影响腕表和镜片字幕，字幕仍保留更窄的高光边。

调节只改变预览。「撤销调整」回到上次读取或应用的值，「恢复默认」将三个值调回 50%。确认后点「应用到游戏」。场景位置、示例台词、昼夜和组件开关只在预览里生效。

控制台只在 Mac 的回环地址监听，与游戏、局域网配对端口分开。点击应用后会写入 [public/vr-glass.json](../../public/vr-glass.json)，并更新已构建游戏的同名文件。以后重新构建也会保留。旧版游戏页面首次升级需刷新一次。进入 VR 后会立即读取，前台运行期间每隔约 1.5 秒检查一次。断开时保留最近一次成功读取的外观。保存成功表示本机文件已更新，头显上的反光和清晰度仍需实际查看。

只想离线预览时，运行 `npm run ui:vr`，打开[单文件预览](../../output/quest3/vr-ui/components.html)。如需保存，先启动本机控制台，再点「在本机控制台中打开」带入数值，检查后点「应用到游戏」。

在预览中换一句话，拖过亮窗和人物，再切换夜晚。先看能否一眼分清说话人和正文，再看高光。腕表用光标或轻触预览选中效果。预览运行实际组件，房间是静态截图，拖动、相对大小和按键仅供检查外观。

## 改哪里

| 需要调整 | 入口 | 保持不变的行为 |
| --- | --- | --- |
| 玻璃弧边、反射和明暗 | [liquidGlass.glsl](liquidGlass.glsl) 与 [liquidGlass.ts](liquidGlass.ts) | `controls` 用于操作，`reading` 收窄高光。两种样式共用同一材质逻辑，折射只作用于背景 |
| 字体、颜色、按钮 | [ink.ts](ink.ts) | 按钮的可点击范围来自腕表布局，改变圆角不改变命中范围 |
| 文字画布与尺寸 | [surface.ts](surface.ts) | 画布宽高用像素，空间宽度用米。墨迹改变后才调用 `update()` |
| 镜片字幕 | [caption.ts](caption.ts) | 右上角固定，最多四行。短句收边，不缩字号。人物不会挡字，瞬移时仍由黑幕盖住 |
| 等待气泡 | [replyBubbles.ts](replyBubbles.ts) | 动画支持减少动态。何时出现和如何跟随人物由 [thought.ts](../world/thought.ts) 决定 |

## 复用玻璃

每个场景在 [headset.ts](../world/headset.ts) 创建一次 `liquidGlass(world)`，所有面板共用它。普通面板挂在 `rig` 下，跟随视线的字幕挂在 `camera` 下。新增的固定面板可以照着[腕表](../world/watchFace.ts)绘制。

```ts
import { colors, text } from './ink.ts'

const hint = glass.panel('Hint', 560, 148, .36, 'reading')
world.rig.add(hint.mesh)
hint.mesh.position.set(0, 1.35, -.8)
text(hint.c, '麦克风已关闭', 280, 74, 44, colors.caption)
hint.update()
hint.mesh.visible = true
```

菜单行为和字幕开关留在 [panel.ts](../world/panel.ts)；腕表与 2D 界面共用的菜单项、开关定义在 [menu.ts](../app/menu.ts)。每帧排好位置后只调用一次 `glass.update`。两眼和可见面板共用一张 160 × 96 的背景图，快速移动时约每 90 毫秒刷新，稳定时约每 250 毫秒刷新，首次出现或改变面板高度时立即刷新。全部隐藏时停止取样。两个面板相距越远，每块分到的背景细节越少，文字精度不受影响。

## 回归检查

运行 `npm test` 检查换行、气泡、数值范围和写入失败回退。运行 `npm run build`、`npm run test:vr-ui` 检查模拟双眼、人物遮挡和同屏取样，并刷新两张背景图。`npm run test:glass` 使用独立游戏副本验证预览、应用、重载和恢复默认。再运行 `npm run ui:vr` 更新离线页。头显检查见[设备与验收](../../docs/设备与验收.md)。
