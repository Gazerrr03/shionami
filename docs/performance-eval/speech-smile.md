# 说话中忍笑 · #80

普通模式输入「试演忍笑表情」， Mate会用「我才没笑。」试演一次。只登记为[点名草稿](../../src/game/expression-samples.json)，没有加入自动选择库。聊天内容、内心感受和表演强度之间的关系仍由上层决定。试演固定以 smile 为基础神态，持续 2.8 秒，便于单独看动作。

## 先盲看

从仓库根目录运行，需要 Chrome 和带 libx264 的 FFmpeg。可用环境变量 FFMPEG 指向可用的二进制文件。每次选新目录。

```sh
mkdir -p .work
node --experimental-strip-types tests/browser/speech-smile.mjs .work/speech-smile
open .work/speech-smile/index.html
```

每组 3 秒，左至右是正面、72° 侧面、24 cm 近景。先分别看 A、B、C，暂停记下何时看懂、误读或看不出变化。然后勾选无口型对照，下载记录，最后再看同目录 key.json 中按 A、B、C 排列的 order。每次生成都会随机排序。真人记录尚空，请保留原话、版本、样本字母、秒数和当时看的机位。视频、对照表和观众记录留在本机。

- 三段带声片共用公开定稿 whale-zh-v1 的 6.8 至 9.6 秒，取自[声音清单](../../assets/mates/whale-01/voices/whale-zh-v1/voice.json)。这段朗读和游戏试演的台词不同。用真实 PCM 计算 lipTrack，按 Body 的开口和圆口平滑参数以 60 Hz 采样，30 fps 输出，最后留 0.2 秒。无口型片完全省略 speech。带声的闭唇帧仍传 speech。
- [受控回放](../../tests/fixtures/speech-smile.mjs)固定基础笑意 1、同一次眨眼、头部姿势和三台相机。serious 收住嘴角并调整眉，held 保持抿嘴，release 使用完整草稿。三者结束时都归还基础神态。前两种仅作离线对照。游戏中实际播放时，基础笑意随心情和动作平滑变化，普通静息目标为 0.22。
- 实看记录（已知答案）　开口时抿嘴线会消失，0.4–0.7 秒主要靠下眼睑和眉形辨认。约 1.5–1.85 秒，角色左侧即正面画面右侧嘴角先抬，近景最清楚，侧面较难分辨。约 2.27 秒双侧笑意和笑眼同时清楚。近景大圆口有细小的深色角点，未见明显唇面翻折。以上为桌面抽帧观察，未做真人盲评、听辨或 Quest 验收。

## 哪些路径能到达

[草稿播放器](../../src/game/deepseek-performance.ts)按拍给出意图。suppress 只缩小当帧的笑意，pinch 和 slipL 中间留了一个两者都为零的拍点。放开后不额外加笑，不缓存旧神态。中途变意时上层调用 settle() 收掉尚未播出的拍点，打断调用 release() 同时使旧令牌失效。仅改变基础笑意不会自动取消剩余编排。上一轮的延迟复位也只在原轮仍有效时执行。

- 与 #81 的接点是 [occupied](../../src/game/performance.mjs) 和 layerFace。suppress、pinch、slipL 属于 corners，squint、happyLids 属于 lids，worry 属于 brows，puff、cheekRaise 属于 cheeks。各部位可分别让位。保留原有触摸、眨眼及发音入口。最终由 mixLips 化解抿嘴与普通微笑、Lip.Tense 的几何冲突，避免开口时重新带回旧笑。
- 小屋实测路径为点名指令 → 字幕起播 → rehearse → Body → Face 和 Head | Line。浏览器回归读取抿嘴、单边抬起和放开三阶段。音频起播回调用替身测过，真实波形另在独立 Chrome 回放中经过同一播放器、layerFace 和 DeepSeek.face.apply。没有在小屋中跑真实 TTS。草稿不依赖耳鳍。关闭局部表现用 ?acting=off。
- 原始形变直接插值、镜像和两边同时漏笑仅是几何压力测试。草稿不写原始权重，不走镜像和双侧漏笑。播放器历史里的动作采样不能证明最终嘴角或观众读法。

## 几何复核

基线 da55aa5，Face V4+，46 项主脸和 32 项描线，交付 GLB SHA-256 为 `c48404bab180ce556f02e709a1ad44a0f11520bd86b0936f645c464222090107`。模型未改。

1. 按[制作说明](../../studio/quest3/deepseek/face/README.md)从已核对的 hair-v2 副本重建 V4。Blender 5.2.1 在 [B2、B3](../../studio/quest3/deepseek/face/v4-poses.json) 间每 1% 取样，经 76ad2f5 的 composeDeepSeekFace 和 validate_geometry.py 的 check_pose 检查。静默直插在 55%–86% 自交，共 32/101。先松后抬、直插加开口 0.35 圆口 0.20 权重 1、基线混合器静默直插均为 0/101。
2. [交付网格测试](../../tests/face-v5-1-geometry.test.mjs)直接读取 GLB。原始直插同样命中 32 帧。新发现普通笑意 0.16 或 Lip.Tense 0.2 各遇到 Lip.Pinch 0.3 也能自交。保留原始反例，合成后分别扫过抿嘴全程。
3. 完整草稿 7 段各 101 点，弱强两档，静默、固定口型、满开圆口三种输入，共 4,242 点。三组对照及五个打断时刻各 180 帧，两档笑意，有无口型共 5,760 帧。均未检出 952 个口唇和口腔三角面的非相邻自交、唇缘交叉、190 个口腔内面或 32 个装饰面翻折。嘴角装饰线按设计穿过皮肤显隐，只检查朝向并复看画面。采样不保证任意组合、所有连续时刻或头显效果。

```sh
node --experimental-strip-types --test tests/deepseek-face.test.mjs tests/deepseek-performance.test.mjs
node --experimental-strip-types --test tests/speech-smile.test.mjs tests/face-v5-1-geometry.test.mjs
npm run build && npm run test:expressions
```
