# 城市编辑器 · LiveLayout 5.9

这个分支独立维护 Windows 版城市编辑器源码。工作台支持道路绘制、街坊识别、地块划分、片区生成、沿街建筑装配和单栋精修。项目使用 UE 5.9，并提供可独立启动的本地网页界面。

## 启动工作台

在 E 盘单独检出 `city-editor` 分支，避免与游戏工程共用工作目录。打开 PowerShell，按实际安装位置设置 `UE59_ROOT`。

```powershell
git clone --branch city-editor --single-branch https://github.com/Gazerrr03/shionami.git E:\CityEditor
Set-Location E:\CityEditor
$env:UE59_ROOT = 'E:\epic game\UE_5.9'
.\Scripts\Workbench.ps1 -Action Check
.\Start-City-Home.cmd
```

双击 `Start-City.cmd` 可以直接进入道路编辑。项目和草稿保存在本机 `Saved/CityPlanning`，示例工程为 `CityPhase1Test`。需要编译原生几何模块时，安装 Visual Studio 2022 C++ 构建工具和 Windows SDK。没有原生模块时，规划服务可以使用 Python 计算。

只运行网页工作台时，可用 64 位 Python 3.13 启动本机服务。旧建筑识别等功能还需要 Node.js。

```powershell
python -B -X utf8 Scripts/LevelControl/city_server.py --open --project roads
```

## 代码位置

| 目录 | 内容 |
| --- | --- |
| `Scripts/LevelControl/CityPlanning` | 工程存储、道路与地块计算、建筑装配、预览服务 |
| `Scripts/LevelControl/Web/City` | 工作台页面、视口和交互工具 |
| `Source`、`Plugins/LiveLayout` | UE 运行模块、几何计算、PCG 与编辑器插件 |
| `Content/Python`、`ArtSource` | UE 自动化、构件导入、材质和贴图处理脚本 |
| `Tests/CityEditor` | 离线测试与独立 UE 预览工具 |

## 资源范围

这里保留构件键名、尺寸、端口、装配规则和少量文本测试样例。Hudson 的 143 种构件可用于离线计算装配方案。仓库不提供构件模型、贴图、UE 材质包、地图、Blender 母件、网页预烘焙网格、编译结果或本机存档。

道路与规划编辑可以独立运行。资产库、写实渲染、Hudson 街区实景和完整 UE 验收需要另行恢复配套资源。应按原目录放回 `Content/AI_layout`、`Content/LevelControl/BuildLibrary`、`library/kits`、`ArtSource` 下的资源与校验清单，以及对应的网页预览数据。UE 工程配置中的地图路径仍指向配套资源包。在资源齐备前，优先用上面的工作台入口。

## 导入依赖和离线测试

模型与道路文件导入可分别运行 `Scripts/Install-Massing.ps1` 和 `Scripts/Install-RoadVectors.ps1`。后者会检查前者，需要 Node.js 和 npm。依赖安装在本机 `Saved/Tools`。使用工作台的 UE 本地构建工具时，按 `Scripts/BuildTools/LocalPaths.ps1` 中的路径和校验值准备 Mono.Cecil 0.11.5。

```powershell
python -B -X utf8 -m unittest discover -s Tests/CityEditor -p "test_city_phase*.py"
python -B -X utf8 Tests/CityEditor/test_hudson_templates.py
```

完整工程检查 `Tests/VerifyOffline.py` 还会核对 UE 资源文件，需要先恢复资源包。
