# 只允许独立回归副本，当前项目及其他编辑器不参与。
param([string]$Run='Lift_'+(Get-Date -Format 'yyyyMMdd_HHmmss'),[string]$Scene='Tests\CityEditor\lift_tower.json',[switch]$Fixture,[switch]$OnlyLift,[switch]$WalkKeys)
$ErrorActionPreference='Stop'
$qa=(Get-Item -LiteralPath "$PSScriptRoot\..\..").FullName
if ($qa -ne "E:\AAA_UE\LiveLayout59_Local\QA\LL59_ExportQA_20261213" -or $Run -notmatch '^Lift_[A-Za-z0-9_]{1,30}$'){throw 'QA workspace or run name'}
if((Test-Path "$qa\Saved\CityEditor\$Run") -or (Get-CimInstance Win32_Process |Where-Object { $_.Name -like "UnrealEditor*.exe" -and $_.CommandLine -like "*LL59_ExportQA_20261213*" })){throw 'Run exists or editor busy'}
$env:LL_CITY_QA=$qa;$env:LL_CITY_RUN=$Run;$env:PYTHONDONTWRITEBYTECODE='1';$env:TEMP=$env:TMP=$env:TMPDIR="$qa\Saved\Temp"
Set-Location $qa
$env:ST_LIVELAYOUT_ROOT="$qa\Saved\LiveLayout\NewMap"
$backup="$qa\Saved\LiftQA\snapshots\$Run"
if(Test-Path -LiteralPath $backup){throw "Run reused"}
if(!$Fixture -and (!(Test-Path -LiteralPath $Scene -PathType Leaf) -or !(Resolve-Path -LiteralPath $Scene).Path.StartsWith("$qa\"))){throw "Expected isolated Scene.json"}
New-Item -ItemType Directory -Path $backup | Out-Null
Copy-Item -LiteralPath $env:ST_LIVELAYOUT_ROOT -Destination "$backup\NewMap" -Recurse
$editor='E:\epic game\UE_5.9\Engine\Binaries\Win64\UnrealEditor.exe'
$py='E:\epic game\UE_5.9\Engine\Binaries\ThirdParty\Python3\3.13\Win64\python.exe'
& $py -B "Scripts\LevelControl\live_layout.py" planning| Out-File "$backup\Planning.json" -Encoding utf8
$plan=Get-Content "$backup\Planning.json" -Encoding UTF8 -Raw |ConvertFrom-Json -Depth 100
if($plan.issues.Count -or $plan.moves.Count -or $plan.sketch.shapes.Count -or !$plan.scene.components.Count){throw "Unexpected QA baseline"}
$testpath=("$qa\Tests\CityEditor\lift_qa_ue.py").Replace('\','/')
$params=@("$qa\LiveLayout59.uproject",'-nosplash','-ini:EditorPerProjectUserSettings:[/Script/ModelContextProtocol.ModelContextProtocolSettings]:bAutoStartServer=False','-NoSharedDDC','-NoZenAutoLaunch','-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)','-DDC-ForceMemoryCache',"-LocalDataCachePath=$qa\Saved\DDC","-UserDir=$qa","-abslog=$qa\Saved\Logs\$Run.log",'-unattended','-nop4','-nosound','-NoLiveCoding','-NoAnalytics','-NoCrashDialog','-NoSourceControl','-NoAutoVersion','-NoTurnkey',"-UbaRootDir=$qa\Saved\UBA",'-NoAutoRecompile','/Game/AI_layout/level/NewMap','-RenderOffscreen','-dx11','-ResX=1700','-ResY=1060','-windowed','-NoVSync','-RainTraversalTest','-EnablePlugins=ControlRig,FullBodyIK,EnhancedInput,GeometryScripting',('-ExecCmds="py '+$testpath+'"'))
$p=Start-Process -FilePath $editor -ArgumentList $params -WindowStyle Hidden -PassThru -WorkingDirectory $qa
Write-Output "PID $($p.Id)"




$folder="$qa\Saved\CityEditor\$Run"
$timeout=(Get-Date).AddMinutes(3)
while(!(Test-Path -LiteralPath "$folder\ready.json")){
    if($p.HasExited -or (Get-Date) -gt $timeout){throw "QA startup failed"}
    Start-Sleep -Milliseconds 300
}
$params=@("-B","Tests\CityEditor\lift_qa.py",$Run)
if(!$Fixture){$params+=$Scene}
if($OnlyLift -and !$Fixture){$params+="--only-lift"}
if($WalkKeys -and !$Fixture){$params+="--walk-keys"}
& $py @params
$result=$LASTEXITCODE
if(!$p.WaitForExit(60000)){throw "QA shutdown timed out"}
foreach($n in 'scene.json','draft.json'){
    if((Get-FileHash "$backup\NewMap\$n").Hash -ne (Get-FileHash "$env:ST_LIVELAYOUT_ROOT\$n").Hash){throw "Unexpected change to $n"}
}
if($result -ne 0 -or !(Test-Path "$folder\exit.json")){throw "QA failed: $Run"}
Write-Output "PASS $folder"
