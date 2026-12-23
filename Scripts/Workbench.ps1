[CmdletBinding()]
param(
    [ValidateSet('Check','Build','Open','Studio','Verify','Replay','Whitebox','City','CityTest','CityBlocks','CityDistrict','CityRefine','CityScene','CityStudio','CityHudson','CityHudsonDistrict','CityHome','VerifyWhitebox','RainCrossing','ExportUE')]
    [string]$Action = 'Open',
    [string]$EngineRoot = $env:UE59_ROOT,
    [ValidatePattern('^[0-9A-Fa-f]{32}$')][string]$ResumeDraft,
    [switch]$DoubleLoop
)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$uproject = Join-Path $project 'LiveLayout59.uproject'
$version = (Get-Content -LiteralPath $uproject -Raw -Encoding UTF8 | ConvertFrom-Json).EngineAssociation
if ($project -notlike 'E:\*') { throw '请将整个工程放到 E 盘。' }
if (-not $EngineRoot) { $EngineRoot = "E:\epic game\UE_$version" }
$EngineRoot = [IO.Path]::GetFullPath($EngineRoot)
$engine = Join-Path $EngineRoot 'Engine'
$buildVersion = Join-Path $engine 'Build\Build.version'
$editor = Join-Path $engine 'Binaries\Win64\UnrealEditor.exe'
$source = Join-Path $engine 'Binaries\DotNET\UnrealBuildTool'
$python = Join-Path $engine 'Binaries\ThirdParty\Python3\3.13\Win64\python.exe'
if (-not (Test-Path -LiteralPath $python)) { $python = Join-Path $engine 'Binaries\ThirdParty\Python3\Win64\python.exe' }
foreach ($file in @($buildVersion,$editor,$python,(Join-Path $source 'UnrealBuildTool.dll'))) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
        throw "UE $version 文件不完整，缺少 $file 。请等安装完成，或通过 UE59_ROOT 指向完整的引擎目录。"
    }
}
$info = Get-Content -LiteralPath $buildVersion -Raw | ConvertFrom-Json
$found = "$($info.MajorVersion).$($info.MinorVersion)"
if ($found -ne $version) { throw "工程要求 UE $version，指定目录为 UE $found。" }
$dotnet = Get-ChildItem -Path "$engine\Binaries\ThirdParty\DotNet\*\win-x64\dotnet.exe" -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $dotnet) { throw "未找到 UE 自带的 .NET SDK。请核对 $engine\Binaries\ThirdParty\DotNet" }
Write-Host "LiveLayout59  |  UE $found.$($info.PatchVersion)  |  $project"
if ($Action -eq 'Check') { return }
if ($Action -in 'City','CityTest','CityBlocks','CityDistrict','CityRefine','CityScene','CityStudio','CityHudson','CityHudsonDistrict','CityHome') {
    $env:TEMP = $env:TMP = Join-Path $project 'Saved\Temp'
    [IO.Directory]::CreateDirectory($env:TEMP) | Out-Null
    $env:PYTHONDONTWRITEBYTECODE = '1'
    $env:PYTHONUTF8 = '1'
    $env:UE59_ROOT = $EngineRoot
    if ($Action -in 'CityHudson','CityHudsonDistrict') {
        $district = $Action -eq 'CityHudsonDistrict'
        $mode = if ($district) {'hudson-district'} else {'hudson'}
        & "$project\Tests\CityEditor\hudson_ue.ps1" -Demo -District:$district
        $cache = Join-Path $project 'Saved\Temp\HudsonPreview\hudson.bin'
        $exporter = Join-Path $project 'Scripts\LevelControl\hudson_preview.py'
        $blend = Join-Path $project 'library\kits\hudson\hudson.blend'
        $inputs = @($exporter,$blend,"$project\library\kits\hudson\catalog.json","$project\ArtSource\Hudson\UETextures\channels.json")
        $latest = Get-Item -LiteralPath $inputs | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
        if (!(Test-Path -LiteralPath $cache) -or (Get-Item -LiteralPath $cache).LastWriteTimeUtc -lt $latest.LastWriteTimeUtc) {
            $blender = if ($env:LL59_BLENDER53) { $env:LL59_BLENDER53 } else { 'E:\@workFlow\Blender 5.3\blender.exe' }
            & $blender --background --factory-startup --disable-autoexec --offline-mode $blend --python-exit-code 1 --python $exporter
            if ($LASTEXITCODE -or !(Test-Path -LiteralPath $cache)) {throw 'Web mesh export failed. The UE preview is independent.'}
        }
        & $python -B -X utf8 "$PSScriptRoot\LevelControl\city_server.py" --open --project $mode
        exit $LASTEXITCODE
    }
    $kernel = Join-Path $project 'Saved\CityPlanning\Bin\CityKernel.exe'
    $worker = Join-Path $project 'Source\CityKernel\Worker.cpp'
    if (!(Test-Path -LiteralPath $kernel) -or (Get-Item -LiteralPath $worker).LastWriteTimeUtc -gt (Get-Item -LiteralPath $kernel).LastWriteTimeUtc) {
        try { & "$PSScriptRoot\BuildCityKernel.ps1" -EngineRoot $EngineRoot }
        catch { Write-Warning "CityKernel build failed. Check the selected backend in the status bar. $_" }
    }
    if ($Action -in 'CityTest','CityBlocks','CityDistrict','CityRefine','CityScene','CityStudio') {
        $studio = $Action -eq 'CityStudio'
        $phase = if ($studio) { 'CityPhase7ArtUE' } else { 'CityPhase1UE' }
        $qa = Join-Path $project "Saved\Temp\$phase\LL59_ExportQA_River"
        $preview = Join-Path $project 'Tests\CityEditor\phase1_ue.ps1'
        if (!(Test-Path -LiteralPath "$qa\Content\AI_layout\level\CityPhase1Test.umap")) { & $preview -Studio:$studio -Art:$studio }
        $loaded = Get-CimInstance Win32_Process -Filter "Name='UnrealEditor.exe'" |
            Where-Object { $_.CommandLine -and $_.CommandLine.Replace('/','\').Contains("$qa\LiveLayout59.uproject") }
        if (!$loaded) { & $preview -Demo -Studio:$studio -Art:$studio }
        if ($Action -in 'CityDistrict','CityRefine','CityScene','CityStudio') {
            # Only wait for this host's live signal. Offline editing is still possible after timeout.
            $signal = Join-Path $qa 'Saved\Temp\CityPreview\ready.json'
            $deadline = [DateTime]::UtcNow.AddSeconds(60)
            do {
                try {
                    $ready = Get-Content -LiteralPath $signal -Raw -Encoding UTF8 -ErrorAction Stop | ConvertFrom-Json
                    $age = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() - $ready.at
                    if ($ready.ready -and (!$studio -or $ready.moduleEditing) -and ($Action -eq 'CityDistrict' -or $ready.detailEditing) -and $ready.districtEditing -and $ready.mapName -eq 'CityPhase1Test' -and $age -ge -1 -and $age -lt 4) { break }
                } catch {}
                Start-Sleep -Milliseconds 250
            } while ([DateTime]::UtcNow -lt $deadline)
        }
    }
    $cityMode = if ($Action -eq 'CityStudio') { 'studio-demo' } elseif ($Action -eq 'CityScene') { 'scene-demo' } elseif ($Action -eq 'CityHome') { 'home' } elseif ($Action -eq 'CityRefine') { 'refine-demo' } elseif ($Action -eq 'CityDistrict') { 'district-demo' } elseif ($Action -eq 'CityBlocks') { 'block-demo' } else { 'roads' }
    & $python -B -X utf8 "$PSScriptRoot\LevelControl\city_server.py" --open --project $cityMode
    exit $LASTEXITCODE
}
if ($Action -eq 'Whitebox') {
    $env:TEMP = $env:TMP = Join-Path $project 'Saved\Temp'
    [IO.Directory]::CreateDirectory($env:TEMP) | Out-Null
    & $python -B "$PSScriptRoot\LevelControl\whitebox_server.py" --open
    exit $LASTEXITCODE
}

$saved = Join-Path $project 'Saved'
$tools = Join-Path $saved 'BuildTools'
$logs = Join-Path $saved 'Logs'
$scene = Join-Path $saved 'LiveLayout\NewMap'
$cache = Join-Path $saved 'DDC'
$env:TEMP = Join-Path $saved 'Temp'
$env:TMP = $env:TEMP
$env:DOTNET_CLI_HOME = Join-Path $saved 'DotNet'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:UE_SKIP_UBT_SDK_SETUP = '1'
$env:ST_LIVELAYOUT_ROOT = $scene
$env:ST_LAYOUT_TEST_PLACEMENT = ''
[Environment]::SetEnvironmentVariable('UE-LocalDataCachePath',$cache,'Process')
foreach ($dir in @($logs,$tools,$scene,$cache,$env:TEMP,$env:DOTNET_CLI_HOME)) {
    [IO.Directory]::CreateDirectory($dir) | Out-Null
}
if ($Action -in @('Verify','VerifyWhitebox') -and (Test-Path -LiteralPath "$scene\scene.json")) {
    throw 'Verify 会写入示例，只能在无场景的测试副本中执行。'
}
if ($Action -eq 'VerifyWhitebox' -and (Get-ChildItem -LiteralPath $scene -File -Filter '*.json')) {
    throw 'VerifyWhitebox 只能在空白隔离副本中运行。'
}
if ($Action -eq 'RainCrossing' -and -not (Test-Path -LiteralPath "$scene\scene.json")) {
    throw '尚无 NewMap 存档。请在白盒工作台导入 Examples\RainCrossing.json 并预览确认。'
}
if ($Action -eq 'Replay' -and -not (Test-Path -LiteralPath "$scene\scene.json")) {
    throw 'Replay 需要先准备一个预设场景。'
}
$running = Get-CimInstance Win32_Process -Filter "name='UnrealEditor.exe' OR name='UnrealEditor-Cmd.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Replace('/','\').Contains($uproject) }
if ($running -and $Action -eq 'ExportUE') {
    # 工作台通过同一项目下有时效的请求唤醒 NewMap，复用当前编辑器。
    Write-Host 'LiveLayout59 | 正在联动已打开的 UE 编辑器'
    return
}
if ($running) { throw '本工程已在运行，切回已有窗口即可。重编前请关闭该工程。' }

Push-Location -LiteralPath $project
try {
    # 仅复制引擎的构建工具，使用工程内独立的设置和跟踪目录。
    $local = Join-Path $tools 'UBT'
    $ubt = Join-Path $local 'UnrealBuildTool.dll'
    $stamp = Join-Path $tools 'toolchain.txt'
    $key = "$EngineRoot|$($info.Changelist)|$((Get-FileHash -LiteralPath "$source\EpicGames.Build.dll").Hash)|$((Get-FileHash -LiteralPath "$PSScriptRoot\BuildTools\LocalPaths.ps1").Hash)"
    if (-not (Test-Path -LiteralPath $ubt) -or -not (Test-Path -LiteralPath $stamp) -or (Get-Content -LiteralPath $stamp -Raw).Trim() -ne $key) {
        [IO.Directory]::CreateDirectory($local) | Out-Null
        Get-ChildItem -LiteralPath $source -Force | Copy-Item -Destination $local -Recurse -Force
        & "$PSScriptRoot\BuildTools\LocalPaths.ps1" -EngineRoot $EngineRoot -WorkspaceTools $tools
        Set-Content -LiteralPath $stamp -Value $key -Encoding UTF8
    }
    & $dotnet.FullName $ubt LiveLayout59Editor Win64 Development "-Project=$uproject" -WaitMutex -NoHotReloadFromIDE -NoUBA "-Log=$logs\Build.log" "-UbaRootDir=$saved\UBA" -MaxParallelActions=5
    if ($LASTEXITCODE) { throw "构建未通过，请检查 $logs\Build.log" }
    if ($Action -eq 'Build') { return }
    # 仅主工程的实际冷启动可消费本次已核准的街具升级。运行中、测试副本和单独构建均不触发。
    if ($project -eq 'E:\AAA_UE\LiveLayout59' -and $Action -in @('Open','RainCrossing','ExportUE') -and
        (Test-Path -LiteralPath "$saved\CityV4\StreetLOD\Pending.json" -PathType Leaf)) {
        & $python -B -X utf8 "$PSScriptRoot\LevelControl\street_lod_release.py" consume --engine "$engine"
        if ($LASTEXITCODE -eq 3) {
            Write-Warning '街具版本或工作区状态已变化，本次保留当前模型。'
        } elseif ($LASTEXITCODE) {
            throw '街具发布未结束，请检查 Saved\CityV4\StreetLOD 中的备份及校验记录。'
        }
    }
    $arguments = @($uproject,'/Game/AI_layout/level/NewMap','-nosplash','-NoSharedDDC','-NoZenAutoLaunch',
        '-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)','-DDC-ForceMemoryCache',"-LocalDataCachePath=$cache","-UserDir=$project","-abslog=$logs\$Action.log")
    $district = Test-Path -LiteralPath (Join-Path $project 'Wuchang.level') -PathType Leaf
    if ($district -and $Action -in @('Open','ExportUE')) {
        $arguments += @('-dx12','-sm6','-NoLiveCoding','-ini:EditorPerProjectUserSettings:[/Script/ModelContextProtocol.ModelContextProtocolSettings]:bAutoStartServer=False')
    }
    if ($Action -eq 'ExportUE') {
        if (-not $district) { $arguments += @('-dx11','-NoLiveCoding') }
        if ($env:LL59_EXPORT_TEST -eq $project -and (Split-Path $project -Leaf) -match '^LL59_(Export|P1)QA_') {
            # 仅供独立验收副本，不在真实工程运行自动退出脚本。
            $scriptPath = "$project\Tests\CityEditor\export_qa_ue.py".Replace('\','/')
            # 隔离导出只走本工程文件通道，避免第二个编辑器占用交互工程的 MCP 端口。
            $arguments += @('-unattended','-nop4','-nosound','-NoAnalytics','-NoCrashDialog','-NoSourceControl',
                '-ini:EditorPerProjectUserSettings:[/Script/ModelContextProtocol.ModelContextProtocolSettings]:bAutoStartServer=False',
                '-RenderOffscreen','-ResX=1280','-ResY=720','-windowed',('-ExecCmds=py ' + $scriptPath))
            if ($env:LL59_STREET_WALK -eq '1' -and (Split-Path $project -Leaf) -match '^LL59_ExportQA_') {
                $arguments += '-RainTraversalTest'
            }
        }
        & $editor @arguments
        if ($LASTEXITCODE) { throw "UE 未正常启动，请检查 $logs\ExportUE.log" }
    } elseif ($Action -eq 'RainCrossing') {
        $scriptPath = "$project\ArtSource\RainCrossing\view_ue.py".Replace('\','/')
        $arguments += @('-dx11','-NoLiveCoding',('-ExecCmds=py ' + $scriptPath))
        & $editor @arguments
    } elseif ($Action -eq 'Studio') {
        $arguments += @('-LiveLayoutStudio','-dx11','-NoLiveCoding')
        if ($ResumeDraft) { $arguments += "-LLResumeDraft=$ResumeDraft" }
        elseif ($DoubleLoop) { $arguments += '-LiveLayoutDoubleLoop' }
        & $editor @arguments
    } elseif ($Action -eq 'Open') {
        & $editor @arguments
    } else {
        $test = if ($Action -eq 'Verify') { 'VerifyStandalone' } else { 'VerifyReplay' }
        $report = if ($Action -eq 'Verify') { 'standalone-verification.json' } else { 'replay-verification.json' }
        if ($Action -eq 'VerifyWhitebox') {
            $test = 'VerifyWhitebox'
            $report = 'whitebox-verification.json'
            $arguments += '-EnablePlugins=PCGPrimitives'
        }
        $scriptPath = "$project\Tests\$test.py".Replace('\','/')
        $startTime = [DateTime]::UtcNow
        $arguments += @('-unattended','-nop4','-nosound','-NoLiveCoding','-NoAnalytics','-NoCrashDialog','-NoSourceControl',
            '-RenderOffscreen','-dx11','-ResX=1280','-ResY=720','-windowed',('-ExecCmds=py ' + $scriptPath))
        & "$engine\Binaries\Win64\UnrealEditor-Cmd.exe" @arguments *> "$logs\$Action-console.log"
        if ($LASTEXITCODE -or -not (Test-Path -LiteralPath "$scene\$report") -or (Get-Item -LiteralPath "$scene\$report").LastWriteTimeUtc -lt $startTime) {
            throw "未生成本次验证报告。请检查 $logs\$Action.log"
        }
        $result = Get-Content -LiteralPath "$scene\$report" -Encoding UTF8 -Raw | ConvertFrom-Json
        if ($result.status -ne 'PASS') { throw "验证失败。请查看 $scene\$report" }
        Write-Host "PASS  $scene\$report"
    }
} finally {
    Pop-Location
}
