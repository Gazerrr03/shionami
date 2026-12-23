# Developer project only. Called after an explicit export from the packaged application.
[CmdletBinding()]
param([Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{32}$')][string]$Request)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$queue = Join-Path $project 'Saved\StudioImport'
$package = Join-Path $queue "Inbox\$Request.json"
if (-not (Test-Path -LiteralPath $package -PathType Leaf)) { return }
$log = Join-Path $queue "$Request.launch.log"
try {
    $targets = @(Get-ChildItem -LiteralPath $project -File -Filter '*.uproject')
    if ($targets.Count -ne 1) { throw 'Expected one project in the receiver directory.' }
    $file = $targets[0].FullName
    $engineRoot = if ($env:UE59_ROOT) { $env:UE59_ROOT } else { 'E:\epic game\UE_5.9' }
    $editor = Join-Path $engineRoot 'Engine\Binaries\Win64\UnrealEditor.exe'
    $active = Get-CimInstance Win32_Process -Filter "Name='UnrealEditor.exe'" |
        Where-Object { $_.CommandLine -and ($_.CommandLine.Replace('/','\').IndexOf($file,[StringComparison]::OrdinalIgnoreCase) -ge 0) }
    if ($active) {
        Set-Content -LiteralPath $log -Value 'Target is already open. If missing the receiver, restart the target after saving.'
        return
    }
    if (-not (Test-Path -LiteralPath $editor -PathType Leaf)) { throw 'Set UE59_ROOT or start the target manually.' }
    $env:TEMP = $env:TMP = Join-Path $project 'Saved\Temp'
    $env:PYTHONDONTWRITEBYTECODE = '1'
    $cache = Join-Path $project 'Saved\DDC'
    foreach ($folder in @($env:TEMP,$cache)) { [IO.Directory]::CreateDirectory($folder) | Out-Null }
    [Environment]::SetEnvironmentVariable('UE-LocalDataCachePath',$cache,'Process')
    $arguments = @(('"' + $file + '"'), '-nosplash','-NoSharedDDC','-NoZenAutoLaunch',
        '-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)','-DDC-ForceMemoryCache',
        ('-LocalDataCachePath="' + $cache + '"'),('-UserDir="' + $project + '"'))
    # This editor is explicitly requested by the user and needs to be interactive.
    Start-Process -FilePath $editor -ArgumentList $arguments -WorkingDirectory $project
    Set-Content -LiteralPath $log -Value 'Opening target for review.'
} catch {
    Set-Content -LiteralPath $log -Value $_.Exception.Message
    exit 1
}
