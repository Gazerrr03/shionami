# Shared by the launcher and headless tools. Requires Windows PowerShell 5.1+.
function Find-WhiteboxEngine([string]$Requested) {
    $roots = @()
    if ($Requested) {
        $roots += $Requested
    } else {
        if ($env:UE59_ROOT) { $roots += $env:UE59_ROOT }
        $installed = Get-ItemProperty 'HKLM:\SOFTWARE\EpicGames\Unreal Engine\5.9' -ErrorAction SilentlyContinue
        if ($installed) { $roots += $installed.InstalledDirectory }
        $launcher = Join-Path $env:ProgramData 'Epic\UnrealEngineLauncher\LauncherInstalled.dat'
        if (Test-Path -LiteralPath $launcher) {
            try {
                $apps = (Get-Content -Raw -Encoding UTF8 -LiteralPath $launcher | ConvertFrom-Json).InstallationList
                $roots += @($apps | Where-Object AppName -eq 'UE_5.9' | ForEach-Object { $_.InstallLocation })
            } catch { Write-Warning "Could not read the Epic installation list." }
        }
        $roots += "$env:ProgramFiles\Epic Games\UE_5.9"
        $registered = Get-ItemProperty 'HKCU:\SOFTWARE\Epic Games\Unreal Engine\Builds' -ErrorAction SilentlyContinue
        if ($registered) {
            $roots += @($registered.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' } | ForEach-Object { $_.Value })
        }
    }
    foreach ($path in $roots) {
        if (!$path) { continue }
        $engine = Join-Path $path 'Engine'
        if (!(Test-Path -LiteralPath "$engine\Build\Build.version")) { continue }
        $v = Get-Content -Raw -Encoding UTF8 -LiteralPath "$engine\Build\Build.version" | ConvertFrom-Json
        if ($v.MajorVersion -eq 5 -and $v.MinorVersion -eq 9 -and
            (Test-Path -LiteralPath "$engine\Binaries\Win64\UnrealEditor.exe")) {
            return (Get-Item -LiteralPath $path).FullName
        }
    }
    throw 'UE 5.9 not found. Set UE59_ROOT to the folder containing Engine or pass -EngineRoot.'
}

function Initialize-Whitebox([string]$Root, [string]$Requested) {
    $env:UE59_ROOT = Find-WhiteboxEngine $Requested
    $env:TMP = $env:TEMP = "$Root\Saved\Temp"
    $env:DOTNET_CLI_HOME = "$Root\Saved\DotNet"
    $env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
    $env:DOTNET_NOLOGO = '1'
    $env:PYTHONDONTWRITEBYTECODE = '1'
    [Environment]::SetEnvironmentVariable('UE-LocalDataCachePath', "$Root\Saved\DDC", 'Process')
    foreach ($dir in @($env:TMP,$env:DOTNET_CLI_HOME,"$Root\Saved\Logs","$Root\Saved\DDC")) {
        [IO.Directory]::CreateDirectory($dir) | Out-Null
    }
}

function Find-WhiteboxPython {
    $python = Get-ChildItem -Path "$env:UE59_ROOT\Engine\Binaries\ThirdParty\Python3\*\Win64\python.exe" -File |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (!$python) { throw 'Python is missing from the UE 5.9 installation.' }
    return $python.FullName
}
