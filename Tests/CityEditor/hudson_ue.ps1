[CmdletBinding()]
param([switch]$Demo,[switch]$PrepareOnly,[switch]$District,[switch]$SurfaceBuild)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$base = Join-Path $root 'Saved\Temp\CityHudsonUE'
if ($SurfaceBuild -and (!$District -or $Demo)) {throw 'Surface builds require an isolated offscreen district.'}
if ($District) { $base = Join-Path $root 'Saved\Temp\CityHudsonStreetUE' }
$qa = Join-Path $base 'LL59_ExportQA_River'
$warm = Join-Path $root 'Saved\Temp\CityPhase7ArtUE\LL59_ExportQA_River'
$engine = if ($env:UE59_ROOT) { Join-Path $env:UE59_ROOT 'Engine' } else { 'E:\epic game\UE_5.9\Engine' }
$spec = Get-Content -Raw -LiteralPath "$engine\Build\Build.version" | ConvertFrom-Json
if ($root -notlike 'E:\*' -or $qa.Contains(' ') -or $spec.MajorVersion -ne 5 -or $spec.MinorVersion -ne 9) {throw 'Expected the isolated E: UE 5.9 workspace.'}
foreach ($dir in @($base,$qa)) {
    if ((Test-Path -LiteralPath $dir) -and (Get-Item -LiteralPath $dir).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {throw 'Unexpected QA link'}
}
$uproject = "$qa\LiveLayout59.uproject"
$live = Get-CimInstance Win32_Process -Filter "Name='UnrealEditor.exe' OR Name='UnrealEditor-Cmd.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Replace('/','\').Contains($uproject) }
if ($live) {
    if ($Demo -and $live.Name -eq 'UnrealEditor.exe') { Write-Host 'Reusing the Hudson preview.'; return }
    throw 'This Hudson host is already in use.'
}
$env:TEMP = $env:TMP = "$qa\Saved\Temp"
$env:PYTHONDONTWRITEBYTECODE='1'
$io = "$qa\Saved\Temp\Hudson"
$logs = "$qa\Saved\Logs"
$cache = "$qa\Saved\DDC"
foreach ($dir in @($io,$logs,$cache,"$qa\Tests\CityEditor")) { [IO.Directory]::CreateDirectory($dir) | Out-Null }
$python = "$engine\Binaries\ThirdParty\Python3\3.13\Win64\python.exe"
Push-Location "$root\Scripts\LevelControl"
try {
    $solver = if ($District) {'CityPlanning.hudson_district'} else {'CityPlanning.hudson'}
    & $python -B -X utf8 -m $solver --out "$io\assembly.json"
    if ($LASTEXITCODE) {throw 'Invalid Hudson sources or assembly.'}
} finally {Pop-Location}
$module = "$warm\Binaries\Win64\UnrealEditor-LiveLayout59.dll"
$build = !(Test-Path -LiteralPath $module)
$files = @('CityHudsonPcg.cpp','CityHudsonPcg.h')
if ($District) { $files += @('CityParcelPcg.h','CityParcelPcg.cpp') }
foreach ($name in $files) {
    $src = "$root\Source\CityDetailPCG\$name"
    $copy = "$warm\Source\LiveLayout59\LevelControl\$name"
    if (!$build -and (!(Test-Path -LiteralPath $copy) -or (Get-FileHash -LiteralPath $src).Hash -ne (Get-FileHash -LiteralPath $copy).Hash -or
        (Get-Item -LiteralPath $module).LastWriteTimeUtc -lt (Get-Item -LiteralPath $copy).LastWriteTimeUtc)) { $build=$true }
}
if ($build) { & "$PSScriptRoot\phase1_ue.ps1" -Studio -Art -BuildOnly }
function Copy-HudsonPreviewFile([string]$From,[string]$Relative) {
    $a=Join-Path $From $Relative
    $b=Join-Path $qa $Relative
    if ((Test-Path -LiteralPath $b) -and (Get-FileHash -LiteralPath $a).Hash -eq (Get-FileHash -LiteralPath $b).Hash) {return}
    [IO.Directory]::CreateDirectory((Split-Path -Parent $b)) | Out-Null
    Copy-Item -LiteralPath $a -Destination $b -Force
}
# A fresh editor world, with the verified test map and prebuilt QA modules. Never copy another Saved folder.
$map = 'Content\AI_layout\level\CityPhase1Test.umap'
$expected = '6E3443254907781B782F7D9161C86C68F414B2587FED127ECF939F19D5006665'
if (!(Test-Path -LiteralPath "$qa\$map")) {
    $sources = @("$warm\$map",'E:\AAA_UE\LiveLayout59_Local\Backups\CityPhase1Test\CityPhase1Test-pre-detail-20261220-100502.umap')
    $verified = $sources | Where-Object { (Test-Path -LiteralPath $_ -PathType Leaf) -and (Get-FileHash -LiteralPath $_).Hash -eq $expected } | Select-Object -First 1
    if (!$verified) { throw 'A verified CityPhase1Test base map is required.' }
    [IO.Directory]::CreateDirectory((Split-Path -Parent "$qa\$map")) | Out-Null
    [IO.File]::Copy($verified,"$qa\$map",$false)
}
if ((Get-FileHash -LiteralPath "$qa\$map").Hash -ne $expected) { throw 'Hudson QA map was modified. Kept existing map.' }
foreach ($file in 'LiveLayout59.uproject','Plugins\LiveLayout\LiveLayout.uplugin') { Copy-HudsonPreviewFile $warm $file }
foreach ($dir in 'Binaries\Win64','Config','Plugins\LiveLayout\Binaries\Win64','Plugins\LiveLayout\Resources','Plugins\LiveLayout\Content','Content\LevelControl','Content\Python','Scripts\LevelControl') {
    Get-ChildItem -File -Recurse -LiteralPath "$warm\$dir" | Where-Object { $_.Extension -notin '.pdb','.pyc' } |
        ForEach-Object { Copy-HudsonPreviewFile $warm $_.FullName.Substring($warm.Length+1) }
}
$assets = @('AI_layout/Hudson/Meshes/SM_HD_*.uasset','AI_layout/Hudson/Materials/*.uasset','AI_layout/Hudson/Textures/*.uasset',
    'AI_layout/RainCrossing/Materials/M_Rain_Glazing.uasset','AI_layout/RainCrossing/Materials/MI_Rain_Asphalt.uasset',
    'AI_layout/RainCrossing/Textures/T_Rain_Asphalt_*.uasset','SenseiMaterials/Materials/M_BlendMaster.uasset',
    'SenseiMaterials/MaterialFunctions/MF_*.uasset','Chapter01_Rebuild/Textures/T_CH01_Brick_FourWay_*.uasset','ST/Characters/Knight/Hair/T_Hair_ColorAlpha.uasset')
if ($District) {
    $assets += @('AI_layout/RainCrossing/Materials/MI_Rain_Sidewalk.uasset','AI_layout/RainCrossing/Textures/T_Rain_Sidewalk_*.uasset')
    if ($SurfaceBuild) {
        foreach ($name in 'street_materials.py','road_projection.py','Textures\Brick_H.png') {
            Copy-HudsonPreviewFile $root "ArtSource\Hudson\$name"
        }
    } else {
        $assets += @('AI_layout/Hudson/StreetMaterials/*.uasset')
    }
    Copy-HudsonPreviewFile $root 'Tests\CityEditor\hudson_surface_ue.py'
    Copy-HudsonPreviewFile $root 'Scripts\LevelControl\CityPlanning\hudson_district.py'
}
foreach ($pattern in $assets) {
    $files = @(Get-ChildItem -File -Path "$root\Content\$pattern")
    if (!$files) {throw "Missing dependency $pattern"}
    foreach ($asset in $files) { Copy-HudsonPreviewFile $root $asset.FullName.Substring($root.Length+1) }
}
if ($PrepareOnly) {return}
$scriptName = if ($District) {'hudson_district_ue.py'} else {'hudson_ue.py'}
Copy-HudsonPreviewFile $root "Tests\CityEditor\$scriptName"
$env:HUDSON_QA = $qa
$mode = if ($Demo) {'demo'} else {'test'}
$env:HUDSON_MODE = $mode
$env:HUDSON_SURFACES = if ($SurfaceBuild) {'build'} else {'load'}
[Environment]::SetEnvironmentVariable('UE-LocalDataCachePath',$cache,'Process')
$opts = @($uproject,'/Game/AI_layout/level/CityPhase1Test','-nosplash','-NoLiveCoding','-NoSharedDDC','-NoZenAutoLaunch','-dx11','-NoAnalytics',
    '-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)','-DDC-ForceMemoryCache',"-LocalDataCachePath=$cache",
    "-UserDir=$qa","-abslog=$logs\Hudson-$mode.log",'-nop4','-NoSourceControl',
    '-ini:Engine:[DevOptions.Shaders]:PercentageUnusedShaderCompilingThreads=80',
    '-ini:EditorPerProjectUserSettings:[/Script/ModelContextProtocol.ModelContextProtocolSettings]:bAutoStartServer=False',
    ('-ExecCmds=py ' + "$qa\Tests\CityEditor\$scriptName".Replace('\','/')))
if ($Demo) {
    $opts[-1] = '"' + $opts[-1] + '"'
    Start-Process -FilePath "$engine\Binaries\Win64\UnrealEditor.exe" -ArgumentList $opts -WorkingDirectory $qa -PassThru
    return
}
$opts += @('-unattended','-NoCrashDialog','-nosound','-RenderOffscreen','-ResX=1600','-ResY=900','-windowed')
$start = [DateTime]::UtcNow
& "$engine\Binaries\Win64\UnrealEditor-Cmd.exe" @opts *> "$logs\Hudson-console.log"
$path = "$io\test.json"
if ($LASTEXITCODE -or !(Test-Path -LiteralPath $path) -or (Get-Item -LiteralPath $path).LastWriteTimeUtc -lt $start) { throw "Missing QA results. Check $logs\Hudson-test.log" }
$result = Get-Content -Encoding utf8 -Raw -LiteralPath $path | ConvertFrom-Json
if ($result.status -ne 'PASS') { throw $result.error }
Write-Host "PASS $path"
