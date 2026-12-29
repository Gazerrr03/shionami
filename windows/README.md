# 在 Windows 上运行潮间

这是**加在项目外侧的一层适配**：所有 Windows 相关的东西都收在这个目录里，macOS 原来那套
（`启动潮间.command` + `scripts/setup-models.sh`）的启动入口保持不变，仍然照常工作；模型脚本默认同样不下载 Qwen3.5-4B。

## 快速开始

1. 装 [Node.js 24 LTS](https://nodejs.org/)（最低 22.19）。安装时保持「Add to PATH」勾选。
2. 双击 `windows\启动潮间.cmd`，保持窗口开着。
3. 浏览器在本机打开。装好地图会进入風待町，未安装时进入小屋。关掉网页不会关掉服务，停止请在窗口里按 `Control + C`。

首次运行会自动：装依赖（`npm ci`）→ 下载本机语音/识别模型（约 2.8 GB，默认不含 Qwen 对话权重）→ 构建前端 → 起服务。
第二次开始只做增量检查，几秒就进屋子。

默认下载的模型（与根目录 README 的「本机模型清单」对应，仅跳过默认本地对话模型 Qwen3.5-4B）：
Zipformer CTC 识别、MeloTTS 朗读、Paraformer 备用识别、Qwen3-TTS 中文朗读（mlx 权重，放在 `%USERPROFILE%\.cache\huggingface\hub\`）、GPT-SoVITS v2 日语权重（放在 `.local/speech/gpt-sovits/weights/`）。
Qwen3-TTS 和 GPT-SoVITS 是开发版实验权重，未接入默认服务端；要本地对话请用云端 `DEEPSEEK_API_KEY`，或显式设置 `COMPANION_SIZE=2b` 额外装 2B 权重。

与 macOS 版的差别只在「跑起来」这一层：启动入口、平台相关的 llama.cpp 二进制、浏览器打开方式。
屋子里的画面、对话、语音、故事存档逻辑完全共用同一份代码，`.local/` 里的存档也能在两端互相带。

## 在电脑显卡上运行風待町

装好 Node.js 后，拉取 `main` 并双击 [启动PCVR.cmd](启动PCVR.cmd)。首次启动会从 [GitHub Release](https://github.com/Gazerrr03/shionami/releases/tag/kazemachi-9fa05a710e96) 下载约 275 MiB 的地图包，校验 SHA-256，解压到临时目录，确认版本和运行文件后再安装到 `.work/kaze/town/`。地图和本机 VR 缓存合计约 1.5 GiB，另需预留依赖和上述语音模型的空间。

网络中断后重新双击即可续传。已有地图会直接复用，启动器不会覆盖制作中的文件。若本地地图残缺，请关闭旧游戏服务，备份并移走 `.work/kaze/town/` 后重新双击。普通游戏和「连接 Quest」入口不会主动下载地图。

- 双击 [启动潮间.cmd](启动潮间.cmd) 在电脑上用键鼠游玩。加 `--home` 可直接进小屋。
- 要让电脑绘制 VR，先按 [Meta Horizon Link 或 Air Link 设置指南](https://www.meta.com/help/quest/509273027107091/) 连上头显。双击 [启动PCVR.cmd](启动PCVR.cmd)，在**电脑浏览器**的 [風待町页面](http://127.0.0.1:5173/?town=1&vista=1&quality=pc) 点 VR。需要电脑浏览器能通过当前 XR 运行时提供沉浸式 WebXR。没有 VR 按钮时先检查头显连接和浏览器的 `navigator.xr?.isSessionSupported('immersive-vr')` 结果。可在 Windows 任务管理器的 GPU 引擎列核对浏览器用的是哪块显卡。
- 首次建议用 USB 3 数据线。在 Meta Horizon Link 里将 Meta 设为当前 OpenXR 运行时，启动头显里的 Link，再在电脑 Chrome 打开上述页面。PCVR 档保留鲸鱼娘完整网格，立体街树延伸到 166 米，使用运行时推荐的每眼分辨率。若显示「PC · 未检测到 VR」，检查 Link、OpenXR 和浏览器权限后刷新。
- 「启动PCVR」每次校验地图内容，并为当前地图准备独立缓存。若窗口提示版本不匹配，请先用 Control + C 关闭旧游戏服务，再重开此入口。不要把两版地图叠在一个目录中。
- 无线使用 Air Link 时，先用网线让电脑直连路由器，头显在同一房间连接 5 GHz 或 6 GHz 无线网。尽量避开中继和大流量下载，先用动态码率。先在同一路线比较有线、无线和电脑镜像，区分电脑绘制压力与无线传输抖动。
- 双击 [连接Quest.cmd](连接Quest.cmd) 会让 Quest 浏览器向电脑请求资源和对话，渲染仍在头显上。即使有 USB 线和独显，打开头显里的 `localhost:5174` 也属于这种模式。
- 只想先检查画面可运行 `windows\启动PCVR.cmd --skip-models`。它只跳过缺失模型的下载。语音与对话仍需本机安装或配置。

### 复测画面与操作

1. 进入 VR 后在腕表「设置 → 画面检测」核对「PC 原精度 · Vista」、双眼模式和每眼像素。退出 VR 后，桌面腕表保留上次采样。出现「均衡」时检查在哪台设备上打开了页面。
2. 保持画质不变。若运行时支持，先测 90 Hz，再以 72 Hz 作对照。每轮同地点转头、侧移、点腕表、近看眼睛、伸手接触、同时开麦说话，分别记录卡顿、远景跳变、操作延迟。请同时查看运行时性能面板里应用原生帧率和补帧状态。
3. 腕表显示最近约一秒内应用回调的 FPS 和帧间隔 P95、P99。估算漏帧按当前刷新率与每两个回调的间隔推算，显示这一采样段的数量。系统菜单、会话中断和切换刷新率会重置计数。浏览器未提供刷新率时留作未知。该数据无法测量编码、传输、解码、合成或动作到显示的总延迟。[有线 Link 也有编解码环节](https://developers.meta.com/vr/blog/how-does-oculus-link-work-the-architecture-pipeline-and-aadt-explained/)。
4. 另外可以对照 [ALVR 的 USB 模式](https://github.com/alvr-org/ALVR/wiki/ALVR-wired-setup-%28ALVR-over-USB%29) 与 SteamVR。更换运行时后要单独核对麦克风、手柄和手部追踪是否同时提供给浏览器。

## 支持情况

| 能力 | 状态 | 说明 |
| --- | --- | --- |
| 本机浏览器（Chrome） | 支持 | 与 Mac 相同，WebGL 2 需要新一点的显卡驱动 |
| 同一 Wi-Fi 用手机 / Quest 打开 | 支持 | 需要 openssl 签自签名证书；Git for Windows 自带的那份会被自动找到 |
| 进屋子说话、语音合成 | 支持 | `sherpa-onnx` 有 Windows x64 预编译包，模型与 Mac 完全相同 |
| Quest 3 USB 转发 | 实验性 | 需要 adb（Android SDK platform-tools）；找不到时会提示用 Chrome 手动转发 |
| `studio/`、Blender、ffmpeg 美术流水线 | 未适配 | 那套脚本是给 macOS 做素材的，与「玩小屋」无关，没有动 |
| `启动潮间.command` / `连接Quest.command` | 不适用 | zsh 脚本，Windows 上请用本目录的 `.cmd` |

## 命令行选项

`windows\启动潮间.cmd` 会把不认识的参数原样交给 `server/start.mjs`：

```bat
windows\启动潮间.cmd --lan          :: 开启同一 Wi-Fi 连接（8443 端口，会弹防火墙授权）
windows\启动潮间.cmd --no-open      :: 不自动打开浏览器
windows\启动潮间.cmd --skip-models  :: 这次不下载模型（先用云端或只看屋子）
set PORT=5199 && windows\启动潮间.cmd
set COMPANION_SIZE=2b && node windows\setup-models.mjs   :: 额外下载 2B 对话权重（默认不下载 Qwen 4B）
```

模型是分开装的，也可以单独补：

```bat
node windows\setup-models.mjs --check          :: 只体检，不下载
node windows\setup-models.mjs --only=speech    :: 只补语音模型
node windows\setup-models.mjs --only=llama     :: 只补 llama.cpp + 权重
```

## 不想用 Launcher 时的手动等价命令

```bat
npm ci --no-fund --no-audit
node windows\setup-models.mjs
npm run build
node --env-file-if-exists=.env server/start.mjs
```

也就是说：**只要 `dist/` 和 `.local/` 存在，`node server/start.mjs` 本身在 Windows 上就能跑**，
这一层适配主要解决「首次安装、下模型、开浏览器」这些平台差异。

## 这一层动了原项目的哪里

只动了 `server/model.mjs` 三处，且都带 `process.platform === 'win32'` 判断，macOS 走的分支逐字节不变：

1. `LLAMA_SERVER` 常量：Windows 用 `llama-server.exe`，其他平台仍是 `llama-server`。
2. 启动本地模型的 `spawn()` 用上面的常量。
3. 传给 llama-server 的环境变量：Windows 额外给 `USERPROFILE / TEMP / TMP / SystemRoot` 等；
   **仍然不传任何云端密钥**（原文件的注释要求）。

`devices.mjs` 里「按 en*/wl*/eth* 找网卡」的 macOS 假设没有改，改由本层在启动时探测 Windows 网卡
并写入它本来就支持的 `LAN_IP` 环境变量。

## 卸载（完全回到原样）

```bat
rmdir /s /q windows
git checkout -- server/model.mjs
```

删掉后不留下任何 npm script、依赖或配置改动：`package.json`、`package-lock.json` 都没碰。

## 排错

- **端口被占用**：提示「本地端口已占用」，先关掉上一个潮间窗口，或 `set PORT=5199` 换端口。
  自动打开浏览器用的也是新端口。
- **模型下载失败**：脚本会对 GitHub 资源自动切到 `gh-proxy.com` / `ghproxy.net` 镜像；
  Hugging Face 资源优先走 `hf-mirror.com`；权重来自 modelscope。都失败时保留 `.part` 文件，重跑会断点续传。
- **同一 Wi-Fi 打不开**：确认是在专用网络而不是公用网络，允许 Node 通过防火墙的 8443 端口；
  `--lan` 启动后窗口会打印配对地址和配对码。
- **对话不可用或很慢**：默认不下载本地对话权重，需在 `.env` 配置 `DEEPSEEK_API_KEY` 走云端；
  或显式 `set COMPANION_SIZE=2b` 后重跑模型脚本补 2B 权重（纯 CPU 上仍偏慢）。
- **中文显示成乱码**：`.cmd` 里已经 `chcp 65001`；如果仍乱码，说明终端用的不是支持 UTF-8 的字体。
