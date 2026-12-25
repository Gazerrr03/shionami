# 鲸鱼娘 · 前襟试衣 15 · V6.1

这版保留了 14 C 的站立体型和 75% 尾长，重新裁剪白褶襟、深蓝束身片和前腰封，按布面角度重新安装两排金扣。15 版作为后续制作的基准。正式游戏使用从这套试衣导出的独立 GLB，沿用 Face V5.1 的表情与发音控制。原始 V5.1 骨架从 `sourceRevision` 的 Git 历史读取，当前 `assets/mates/whale-01/models/` 只保留正式运行模型 `avatar.glb`。

## 看成衣和动作

把 [whale-01-fitting-15-v6-1.html](studies/fitting-15-v6-1/whale-01-fitting-15-v6-1.html) 保存到本机并用支持 WebGL 2 和 DecompressionStream 的浏览器打开。页面包含模型、材质、动作、控制代码与许可，断网也能用。

1. 「新旧试衣」用相同机位对照 14 C 和 15。选「人台」「衣片」「原色」可逐层看轮廓。
2. 「回弹开关」两边穿同一件新上衣。选「小跳」和「下压」，再逐帧看回弹。腰封跟随躯干，白褶襟和两排扣跟随各自所在的布面。
3. 「承托强弱」左为轻承托，右为标准承托。小跳第 36 帧能看清两种回稳速度。转身、急停和自然站立也可以同帧比较。

排练室按四段动作预计算局部惯性和阻尼。换新动作后仍需检查衣片接触。此版本尚未在 Quest 上验证，也未接入正式对话和口型控制。

## 继续编辑

先将 [whale-01-fitting-15-v6-1.blend](studies/fitting-15-v6-1/whale-01-fitting-15-v6-1.blend) 复制到本地 `working/` 再改。Blender 工程用于修改灰模几何，保留 370 个网格、分层衣片和局部形变。场景自定义属性 `fit` 的 0、1、2 分别对应静止、腾空和落地下压。比较时骨架姿势固定。彩色材质和完整动态请在上面的离线页面查看。

[制作清单](character.json) 记录原始角色提交和两个基准文件的校验值。已在 Blender 5.2.1 回读三档几何，在 Chrome 离线比较 10 组画面并在 macOS WKWebView 检查操作。两份交付文件都能独立打开。

动作参考包含 ReActIdle 011（© 2025 RSAIT，MIT，许可随页面保留）及 CMU Graphics Lab Motion Capture Database。The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
