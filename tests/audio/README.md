# 虚拟麦克风测试

`arrival.wav` 是三句为测试编写的虚构台词。生成使用 [sherpa-onnx 的 Kokoro 多语种模型](https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html) 的 [int8 v1.1 包](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2)，声音编号 62，语速 1.07。没有采集真人麦克风或用户对话。测试只需要这段 WAV，无须安装生成模型。

1. 我今天加班到很晚。
2. 回到家，屋里安静得有点不习惯。
3. 你可以说了。

24 kHz 单声道，16 位 PCM。每句峰值归一到 0.84，前面分别插入 1.28、2.60、2.65 秒静音，末尾保留 6 秒静音。运行 `npm run test:listen -- --arrival` 可检查 Chrome 能否认出两句话、在停顿时保持倾听、等第三句后才送出一轮。运行 `npm run showcase -- Call` 会把同一条已知音轨按虚拟麦克风打开的时刻混入游戏录屏。对话回复、声音和动作来自当次运行。
