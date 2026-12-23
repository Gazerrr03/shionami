# Whitebox Editor

在 UE 5.9 内搭白盒、试跑和现场修改。这个分支包含可直接构建的最小工程、LiveLayout 0.5.6 插件源码、观察边界工作区和双环高堡示例。工程独立于主分支和城市编辑器。

## 第一次运行

使用 Windows 64 位、Unreal Engine 5.9、Visual Studio 2022 的 C++ 游戏开发工具或相应 Build Tools，以及 Windows SDK。已验证的组合为 UE 5.9.0 构建 61469031、MSVC 14.44 和 Windows SDK 10.0.22621。建议使用较短的本地路径。

```powershell
git clone --single-branch --branch whitebox-editor https://github.com/Gazerrr03/shionami.git WhiteboxEditor
cd WhiteboxEditor
.\Start-Whitebox-Editor.cmd
```

- **直接搭建**。双击 `Start-Whitebox-Editor.cmd`，启动器自动查找 UE、编译模块并进入空白草案。第一次编译需要几分钟。自定义安装路径可将 `UE59_ROOT` 指向包含 `Engine` 的 UE 5.9 根目录。
- **先体验一圈**。双击 `Start-DoubleLoop.cmd` 打开 310 件白盒、27 个分段的双环高堡。按 **F6** 试跑，按 **F7** 自动跑图。用 WASD 或空格接管，按 **Tab** 在跑图和现场编辑间切换。结束试跑后可以采纳或放弃改动。
- **更新**。关闭此工程，执行 `git pull --ff-only`，再次双击启动。启动器自动增量编译。日志位于 `Saved/Logs`。

## 从白盒到 UE

1. 在空白草案中画平台、拉伸、切割、开洞或编辑地形。也可选「插入跑图样例」。在平台顶面拖出试跑起点与朝向。
2. **Shift** 冲刺，**空格** 跳跃，靠近台沿抓边后用 **A / D** 横移转角，用 **W** 或空格翻上。**V** 切换人称，**B** 换肩，**K** 记卡点，**T** 重跑。按 **I** 切换白盒、尺寸网格和分类分色。
3. **Ctrl+S** 暂存草案。重开后可先退出空草案，在「文件 → 管理草案」取回同一工程与地图的暂存。需要交给 UE 时，选「定位放入 → 确认放入」。从默认空场景首次保存关卡时选工程自己的 `/Game/` 路径。深化页可预览并发布静态网格。
4. 「文件 → 返回 UE」恢复 UE 工作区。从「工具 → LiveLayout · 关卡白盒」再次进入。移植到其他工程时复制 `Plugins/LiveLayout` 的源码、描述文件和 Resources，重新编译目标工程的 Editor 目标。

个人草案、试跑记录和对话保存在本机。这个代码分支默认忽略本机 Content、编译结果、临时文件和第三方资源。交接关卡时请在团队工程单独保存地图和引用资产。

## 角色与 AI

- **直接拉取**即可使用白盒人偶。移动、跳跃、挂边、横移、转角、翻上、现场编辑和自动跑图都由插件实现。
- **ALS 4** 支持已有的兼容 [Advanced Locomotion System V4](https://www.fab.com/listings/ef9651a4-fb55-4866-a2d9-1b38b028f9c7) 资源。安装到工程的 `Content/AdvancedLocomotionV4` 后自动识别。已有团队的 LiveLayout 0.5.6 Source 或 Win64 压缩包时，也可将原包放在工程根目录再启动，启动器只导入通过 SHA-256 校验的 44 个资源。试跑左上角显示实际角色。原版模型与动画遵循获取时的授权条件，公开分支不含这些源资产。
- **Codex** 文字指令需要本机登录的 Codex CLI。回车打开快速搭建，模型、强度和执行时间在输入区调整。绿框新建、黄框调整、红框删除，整批确认。试跑期间可用 **/** 输入。未登录也可以手搭、粘贴 JSON 和跑图。
- **UE MCP** 可选。优先使用快速编辑，已启用的原生工具可以承接支持范围内的 UE 操作。界面标出实际执行路径。插件不会自动连接其他工程的 MCP。

## 脚本与验证

在工程根目录运行。使用引擎自带 Python，离屏测试仍需要可渲染的显卡。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Scripts\Workbench.ps1 -Action Check
powershell -NoProfile -ExecutionPolicy Bypass -File .\Scripts\Workbench.ps1 -Action Build
powershell -NoProfile -ExecutionPolicy Bypass -File .\Scripts\LevelControl\QuickBuild.ps1 --input Plugins/LiveLayout/Resources/Examples/QuickRun.json --run --compact
```

示例新建三个平台，验证一次跳跃和一次攀爬。回执包括草案编号、版本、落点与卡点。可用 `-Action Studio -ResumeDraft <草案编号>` 在启动时取回。指定已有地图使用 `-Map /Game/Maps/YourLevel`。

完整回归仅用于路径包含 `Saved/Temp/` 的独立测试副本。在副本根目录执行 `powershell -NoProfile -ExecutionPolicy Bypass -File .\Scripts\Workbench.ps1 -Action Verify`。测试覆盖普通 UE 播放、两次现场修改、采纳与放弃、样例和空草案启动、离屏预览、版本派生以及不可达路线。Codex 接口测试使用模拟响应。

更多键位、跑图预设、建模、MCP 协作和深化步骤见[操作手册](Plugins/LiveLayout/README.md)。
