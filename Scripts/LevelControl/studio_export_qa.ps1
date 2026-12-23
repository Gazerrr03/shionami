# Independent UE 5.9 editor test. No source project binaries, scenes, startup scripts or user files.
[CmdletBinding()]
param([string]$EngineRoot = $env:UE59_ROOT)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
if ($project -notlike 'E:\*') { throw 'Use an E: project.' }
if (-not $EngineRoot) { $EngineRoot = 'E:\epic game\UE_5.9' }
$editor = Join-Path $EngineRoot 'Engine\Binaries\Win64\UnrealEditor-Cmd.exe'
$qa = Join-Path $project ('Saved\Temp\StudioImportQA-' + [Guid]::NewGuid().ToString('N').Substring(0,10))
$uproject = Join-Path $qa 'StudioImportQA.uproject'
$env:TEMP = $env:TMP = Join-Path $qa 'Saved\Temp'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:LL59_STUDIO_QA = $qa
$cache = Join-Path $qa 'Saved\DDC'
[Environment]::SetEnvironmentVariable('UE-LocalDataCachePath',$cache,'Process')
foreach ($folder in @($env:TEMP,$cache,"$qa\Content\Python","$qa\Config")) {
    [IO.Directory]::CreateDirectory($folder) | Out-Null
}
Set-Content -LiteralPath $uproject -Encoding ascii -Value '{"FileVersion":3,"EngineAssociation":"5.9","Plugins":[{"Name":"PythonScriptPlugin","Enabled":true},{"Name":"GeometryScripting","Enabled":true},{"Name":"EditorScriptingUtilities","Enabled":true}]}'
Set-Content -LiteralPath "$qa\Config\DefaultEngine.ini" -Encoding ascii -Value @('[/Script/EngineSettings.GameMapsSettings]', 'EditorStartupMap=/Engine/Maps/Entry')
Copy-Item -Path "$project\Content\Python\studio_*.py" -Destination "$qa\Content\Python"
Copy-Item -LiteralPath "$PSScriptRoot\studio_export_qa.py" -Destination "$qa\Content\Python"
$test = "$qa\Content\Python\studio_export_qa.py".Replace('\','/')
$report = "$qa\Saved\studio-report.json"
$arguments = @($uproject,'/Engine/Maps/Entry','-unattended','-nop4','-nosplash','-nosound','-NoSharedDDC','-NoZenAutoLaunch',
    '-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)','-DDC-ForceMemoryCache',"-LocalDataCachePath=$cache",
    '-NoLiveCoding','-NoAnalytics','-NoCrashDialog','-NoSourceControl','-nullrhi',"-UserDir=$qa","-abslog=$qa\Saved\qa.log",
    '-ini:EditorPerProjectUserSettings:[/Script/ModelContextProtocol.ModelContextProtocolSettings]:bAutoStartServer=False',
    ('-ExecCmds=py "' + $test + '"'))
Write-Output $qa
& $editor @arguments *> "$qa\Saved\console.log"
if (-not (Test-Path -LiteralPath $report)) { throw "No report. See $qa\Saved\qa.log." }
Get-Content -LiteralPath $report -Encoding UTF8
if ($LASTEXITCODE -ne 0 -or (Get-Content -LiteralPath $report -Raw -Encoding UTF8 | ConvertFrom-Json).status -ne 'PASS') {
    throw "UE test failed. See $qa\Saved\qa.log."
}
