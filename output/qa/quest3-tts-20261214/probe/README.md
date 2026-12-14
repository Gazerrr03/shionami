# 语音探针和测试参数

[主报告](../README.md) · [逐包数据](../measurements.json)

这是脱离游戏的单进程测试。使用 Android NDK r27d、CMake 3.31.6、Ninja 1.11.1、C++17、ARM64、API 31、Release、静态 C++ 运行库。源码来自 [qwentts.cpp](https://github.com/ServeurpersoCom/qwentts.cpp/tree/5916bf7c79dbb4e66fc059cdc507a79a23a28bb4) 与 [GGML](https://github.com/ServeurpersoCom/ggml/tree/cc5df49a6b878db2b68b9a7b45976e279594627d)。模型来自 [Qwen3-TTS GGUF](https://huggingface.co/Serveurperso/Qwen3-TTS-GGUF/tree/b7ee2e8c7459c3bea99da23e3d178125a7d1713c)。以测量文件里的提交标识和 SHA-256 为准。归档源码构建时自动生成的版本字符串会读取外层游戏仓库的提交号，因此未采用该字符串。

## 复现实验的约定

- 在临时构建目录中，将 qwentts.cpp 解包到 qwen，GGML 解包到 ggml。两个 cpp 测试入口、audio.h 和 qwen 文件夹同级。把 [targets.cmake](targets.cmake) 的目标定义加入 qwen 的顶层 CMakeLists.txt。GGML_SOURCE_DIR 指向 ggml 的绝对路径。
- 默认组使用上游源码。短句 CPU 组对干净的 qwen 源码应用 [cpu.patch](cpu.patch)。播放组和最后的 GPU 实验单独从干净源码应用 [android.patch](android.patch)，其中额外把文字嵌入表放在 CPU。仅 GPU 混合试验设置 MATE_CPU_TALKER=1。两个补丁不能叠加。
- 设置 ANDROID_ABI=arm64-v8a、ANDROID_PLATFORM=android-31、ANDROID_STL=c++_static、GGML_CPU_ARM_ARCH=armv8.2-a+dotprod+fp16。C、C++ 同样指定 -march=armv8.2-a+dotprod+fp16。关闭动态库、GGML_NATIVE、OpenMP、BLAS、按需加载后端。仅 GPU 构建打开 GGML_VULKAN。
- 运行目录内的 raw.pcm 与 padded.pcm 是同一参考声的 24 kHz 单声道小端 float32 数据，后者在末尾加 17280 个零采样。ref.txt 是对应原文。参考声与原文不随测试结果分发。合成种子固定为 27。
- 入口接收三个参数，依次为生成模型文件、音频编解码器文件和设备名称 CPU 或 Vulkan0。每个输入文件在一次进程里依次生成，记录使用进程内单调时钟。通过标准输入逐行读取编号、参考声处理方式、语言、生成帧上限和实际文本。默认 3 线程，4 线程组设置 MATE_BENCH_THREADS=4 并通过 taskset 3c 绑定核心 2–5。
- [probe.cpp](probe.cpp) 仅收取音频。[live.cpp](live.cpp) 配合 [audio.h](audio.h) 的 live 模式使用 AAudio 共享输出，应用内乘 0.35，未改变设备音量。时间戳从设备帧位置推算首个超过原始波形阈值的采样。测试没有采集麦克风。

| 输入文件 | 用途 |
| --- | --- |
| [core.txt](core.txt) | 默认组及两种量化的 4 线程对照。冷请求、预热后两种句长、两次取消与恢复 |
| [onlycache.txt](onlycache.txt) | 只减小缓存，保持 3 线程 |
| [contrast.txt](contrast.txt) | 参考声现场处理、预计算、不加尾部停顿、只用说话人特征和无参考对照。原始录音组首次使用该长度，包含建立解码状态的时间 |
| [awake.txt](awake.txt) | 唤醒后仅做合成 |
| [playback.txt](playback.txt) | 预热后现场生成并播放一次 |
| [vk.txt](vk.txt) | GPU 短预热和三个实验请求。输出未通过验证，不可用作试听 |

首个 cold 或 prime 不计入热机统计。首包后的取消从第一包回调后 100 毫秒开始计时，早期取消从请求开始后 100 毫秒开始计时。实际由推理线程轮询，取消延迟为预定取消时刻到合成函数退出的时间差。
