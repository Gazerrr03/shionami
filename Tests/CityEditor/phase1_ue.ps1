[CmdletBinding()]
param([switch]$Demo,[switch]$Build,[switch]$Studio,[switch]$BuildOnly,[switch]$Art)
$ErrorActionPreference = 'Stop'
$source = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
if ($Art) { $Studio = $true }
$base = if ($Art) { Join-Path $source 'Saved\Temp\CityPhase7ArtUE' } elseif ($Studio) { Join-Path $source 'Saved\Temp\CityPhase7UE' } else { Join-Path $source 'Saved\Temp\CityPhase1UE' }
$project = Join-Path $base 'LL59_ExportQA_River'
$uproject = Join-Path $project 'LiveLayout59.uproject'
$engine = if ($env:UE59_ROOT) { Join-Path $env:UE59_ROOT 'Engine' } else { 'E:\epic game\UE_5.9\Engine' }
$map = '/Game/AI_layout/level/CityPhase1Test'
$package = Join-Path $project 'Content\AI_layout\level\CityPhase1Test.umap'
if ($source -notlike 'E:\*' -or $project.Contains(' ') -or !(Test-Path -LiteralPath "$source\LiveLayout59.uproject")) {
    throw 'Expected a LiveLayout59 source workspace on E: without spaces'
}
if ((Test-Path -LiteralPath $base) -and (Get-Item -LiteralPath $base).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
    throw 'Unexpected QA base link'
}
if (!(Test-Path -LiteralPath $project)) {
    if ($Demo) { throw 'Run the offscreen test before launching the demo.' }
    New-Item -ItemType Directory -Path $project | Out-Null
    foreach ($dir in 'Config','Source','Scripts/BuildTools','Plugins/LiveLayout/Source','Plugins/LiveLayout/Resources','Plugins/LiveLayout/Content','Content/LevelControl','Content/Python','Scripts/LevelControl') {
        $dest = Join-Path $project $dir
        New-Item -ItemType Directory -Path $dest -Force | Out-Null
        Get-ChildItem -LiteralPath (Join-Path $source $dir) | Where-Object { $_.Name -notin '__pycache__','Web' } | Copy-Item -Destination $dest -Recurse
    }
    foreach ($file in 'LiveLayout59.uproject','Scripts/Workbench.ps1','Plugins/LiveLayout/LiveLayout.uplugin','Docs/城市形态/河岸街坊协议样例.json') {
        $dest = Join-Path $project $file
        New-Item -ItemType Directory -Path (Split-Path -Parent $dest) -Force | Out-Null
        Copy-Item -LiteralPath (Join-Path $source $file) -Destination $dest
    }
    $Build = $true
}
if (!(Test-Path -LiteralPath $uproject) -or (Get-Item -LiteralPath $project).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
    throw 'Invalid test host'
}
$running = Get-CimInstance Win32_Process -Filter "Name='UnrealEditor.exe' OR Name='UnrealEditor-Cmd.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Replace('/','\').Contains($uproject) }
if ($running) { throw 'This test host is already running.' }
if ($Studio -and !(Test-Path -LiteralPath $package)) {
    if ($Demo) { throw 'Run the independent Studio offscreen test first.' }
    # Only copy the verified test world, never an editor's Saved folder or a changed map.
    $hash = '6E3443254907781B782F7D9161C86C68F414B2587FED127ECF939F19D5006665'
    $original = Join-Path $source 'Saved\Temp\CityPhase1UE\LL59_ExportQA_River\Content\AI_layout\level\CityPhase1Test.umap'
    $backup = 'E:\AAA_UE\LiveLayout59_Local\Backups\CityPhase1Test\CityPhase1Test-pre-detail-20261220-100502.umap'
    $verified = @($original,$backup) | Where-Object {
        (Test-Path -LiteralPath $_ -PathType Leaf) -and (Get-FileHash -LiteralPath $_).Hash -eq $hash
    } | Select-Object -First 1
    if (!$verified) { throw 'A verified CityPhase1Test.umap is required for Studio' }
    [IO.Directory]::CreateDirectory((Split-Path -Parent $package)) | Out-Null
    [IO.File]::Copy($verified,$package,$false)
    if ((Get-FileHash -LiteralPath $package).Hash -ne $hash) { throw 'Studio QA map verification failed' }
}
$version = Get-Content -Raw -LiteralPath "$engine\Build\Build.version" | ConvertFrom-Json
if ($version.MajorVersion -ne 5 -or $version.MinorVersion -ne 9) { throw 'Expected Unreal Engine 5.9' }
$env:TEMP = $env:TMP = Join-Path $project 'Saved\Temp'
$logs = Join-Path $project 'Saved\Logs'
$cache = Join-Path $project 'Saved\DDC'
foreach ($dir in $env:TEMP,$logs,$cache,"$project\Tests\CityEditor") {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
}
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:CITY_PHASE1_UE = $project
$env:CITY_PHASE1_MODE = if ($Demo) { 'demo' } else { 'test' }
[Environment]::SetEnvironmentVariable('UE-LocalDataCachePath',$cache,'Process')
$scriptFile = Join-Path $project 'Tests\CityEditor\phase1_ue.py'
New-Item -ItemType Directory -Force -Path "$project\Scripts\LevelControl\CityPlanning" | Out-Null
foreach ($file in 'Tests/CityEditor/phase1_ue.py','Tests/CityEditor/phase1_ue_bridge.py','Tests/CityEditor/phase1_ue_studio.py','Tests/CityEditor/phase1_ue_art.py',
                  'Tests/CityEditor/phase1_ue_modules.py','Scripts/LevelControl/CityPlanning/kernel.py','Scripts/LevelControl/CityPlanning/__init__.py') {
    Copy-Item -LiteralPath (Join-Path $source $file) -Destination (Join-Path $project $file) -Force
}
if ($Art) {
    # 仅复制本工程的旧参数楼材质、形体及固定依赖。绝不复制关卡、整个 Content 或其他工程。
    $artfiles = @(
        'AI_layout/CityEditor/*.uasset','AI_layout/CityEditor/FacadePBR/*.uasset','AI_layout/CityEditor/InteriorPanel/*.uasset',
        'AI_layout/RainInteriors/T_InteriorAtlas.uasset','AI_layout/RainCrossing/Materials/MI_Rain_Wall.uasset',
        'AI_layout/City/T_City_Concrete.uasset','SenseiMaterials/Materials/M_BlendMaster.uasset',
        'SenseiMaterials/MaterialFunctions/MF_*.uasset','Chapter01_Rebuild/Textures/T_CH01_Brick_FourWay_*.uasset',
        'ST/Characters/Knight/Hair/T_Hair_ColorAlpha.uasset',
        'Fab/Megascans/Surfaces/Industrial_Brick_Ruin_Wall_Brick_Rough_03_vcwhagu/High/vcwhagu_tier_1/Textures/T_vcwhagu_4k_*.uasset'
    )
    foreach ($kind in 'Tile','Trim','Asphalt','Sidewalk','Paint') {
        $artfiles += "AI_layout/RainCrossing/Textures/T_Rain_${kind}_*.uasset"
    }
    foreach ($pattern in $artfiles) {
        $assets = @(Get-ChildItem -Path (Join-Path $source "Content/$pattern") -File)
        if (!$assets) { throw "Missing material source $pattern" }
        foreach ($asset in $assets) {
            $dest = Join-Path $project $asset.FullName.Substring($source.Length+1)
            if (!(Test-Path -LiteralPath $dest) -or (Get-FileHash -LiteralPath $dest).Hash -ne (Get-FileHash -LiteralPath $asset.FullName).Hash) {
                [IO.Directory]::CreateDirectory((Split-Path -Parent $dest)) | Out-Null
                Copy-Item -LiteralPath $asset.FullName -Destination $dest -Force
            }
        }
    }
    foreach ($file in 'city_finishes','gray_finishes','interior_finishes') {
        Copy-Item -LiteralPath "$source\Content\Python\$file.py" -Destination "$project\Content\Python" -Force
    }
}
# Only the isolated QA build gets this temporary component helper.
foreach ($name in 'CityRoadPreviewLibrary.h','CityRoadPreviewLibrary.cpp','CityTreePcgLibrary.h','CityTreePcgLibrary.cpp',
                  'CityFrontagePcg.h','CityFrontagePcg.cpp','CityDistrictPcg.h','CityDistrictPcg.cpp',
                  'CityHudsonPcg.h','CityHudsonPcg.cpp','CityParcelPcg.h','CityParcelPcg.cpp') {
    $original = if (!$name.StartsWith('CityRoadPreview')) { Join-Path $source "Source\CityDetailPCG\$name" }
                else { Join-Path $PSScriptRoot "RoadPreview\$name" }
    $dest = Join-Path $project "Source\LiveLayout59\LevelControl\$name"
    if (!(Test-Path -LiteralPath $dest) -or (Get-FileHash -LiteralPath $dest).Hash -ne (Get-FileHash -LiteralPath $original).Hash) {
        Copy-Item -LiteralPath $original -Destination $dest -Force
        $Build = $true
    }
}
$module = Join-Path $project 'Source\LiveLayout59\LiveLayout59.Build.cs'
$rules = [IO.File]::ReadAllText($module)
if (!$rules.Contains('"PCG"')) {
    if (!$rules.Contains('"GeometryFramework"')) { throw 'Unexpected QA module layout.' }
    [IO.File]::WriteAllText($module,$rules.Replace('"GeometryFramework"', '"GeometryFramework", "PCG"'))
    $Build = $true
}
if ($Build -or $BuildOnly) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$project\Scripts\Workbench.ps1" -Action Build
    if ($LASTEXITCODE) { throw 'Build failed' }
}
if ($BuildOnly) { return }
if (!$Demo) {
    # The offscreen check feeds actual PCG output to the same planning code as the web application.
    Copy-Item -LiteralPath "$source\Scripts\LevelControl\block_planning.py" -Destination "$project\Scripts\LevelControl" -Force
    foreach ($name in 'project','district','district_network','frontage','block_frontage','road_editor','road_blocks','roads','access','refinement','facade_modules') {
        $file = "Scripts\LevelControl\CityPlanning\$name.py"
        Copy-Item -LiteralPath (Join-Path $source $file) -Destination (Join-Path $project $file) -Force
    }
    Copy-Item -LiteralPath "$PSScriptRoot\phase1_ue_fixture.py" -Destination "$project\Tests\CityEditor" -Force
    $python = Join-Path $engine 'Binaries\ThirdParty\Python3\3.13\Win64\python.exe'
    if (!(Test-Path -LiteralPath $python)) { $python = Join-Path $engine 'Binaries\ThirdParty\Python3\Win64\python.exe' }
    & $python -B -X utf8 "$PSScriptRoot\phase1_ue_fixture.py" $project
    if ($LASTEXITCODE) { throw 'Cannot generate the independent frontage fixture.' }
}
$start = if (Test-Path -LiteralPath $package) { $map } else { '/Engine/Maps/Entry' }
if ($Demo -and $start -ne $map) { throw 'Run the offscreen test before launching the demo.' }
$opts = @($uproject, $start, '-nosplash', '-NoLiveCoding', '-NoSharedDDC', '-NoZenAutoLaunch', '-dx11', '-NoAnalytics',
    '-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)', '-DDC-ForceMemoryCache', "-LocalDataCachePath=$cache",
    "-UserDir=$project", "-abslog=$logs\Phase1-$env:CITY_PHASE1_MODE.log", '-nop4','-NoSourceControl',
    '-ini:EditorPerProjectUserSettings:[/Script/ModelContextProtocol.ModelContextProtocolSettings]:bAutoStartServer=False',
    ('-ExecCmds=py ' + $scriptFile.Replace('\','/')))
if ($Art) {
    # 和已打开的编辑器共存时限制新宿主的着色器工作进程，仅作用于本次启动。
    $opts = $opts[0..1] + @('-ini:Engine:[DevOptions.Shaders]:PercentageUnusedShaderCompilingThreads=85') + $opts[2..($opts.Length-1)]
}
if ($Demo) {
    $opts[-1] = '"' + $opts[-1] + '"'
    Start-Process -FilePath "$engine\Binaries\Win64\UnrealEditor.exe" -ArgumentList $opts -WorkingDirectory $project -PassThru
    return
}
$opts += @('-unattended','-NoCrashDialog','-nosound','-RenderOffscreen','-ResX=1440','-ResY=900','-windowed')
$time = [DateTime]::UtcNow
& "$engine\Binaries\Win64\UnrealEditor-Cmd.exe" @opts *> "$logs\Phase1-console.log"
$exitCode = $LASTEXITCODE
$path = Join-Path $env:TEMP 'phase1-test.json'
if ($exitCode -ne 0 -or !(Test-Path -LiteralPath $path) -or (Get-Item -LiteralPath $path).LastWriteTimeUtc -lt $time) {
    throw "Missing test result or editor exit $exitCode. Check $logs\Phase1-test.log"
}
$result = Get-Content -Raw -Encoding utf8 -LiteralPath $path | ConvertFrom-Json
$result | Add-Member -NotePropertyName editorProcessSeconds -NotePropertyValue ([math]::Round(([DateTime]::UtcNow-$time).TotalSeconds,2))
$result | ConvertTo-Json -Depth 8 | Set-Content -Encoding UTF8 -LiteralPath "$base\phase1-result.json"
if ($result.status -ne 'PASS') { throw $result.error }
Write-Output "PASS $base\phase1-result.json"
