[CmdletBinding()]
param(
    [ValidateSet('Studio','Demo','Build','Check','Editor','Verify')]
    [string]$Action='Studio',
    [string]$EngineRoot,
    [string]$AssetPack,
    [ValidatePattern('^[0-9A-Fa-f]{32}$')]
    [string]$ResumeDraft,
    [ValidatePattern('^/Game/\w+(?:/\w+)*$')]
    [string]$Map
)
$ErrorActionPreference='Stop'
$root = Split-Path $PSScriptRoot -Parent
$project = Join-Path $root 'Whitebox.uproject'
. "$PSScriptRoot\Environment.ps1"
. "$PSScriptRoot\Import-ALS4.ps1"
Initialize-Whitebox $root $EngineRoot
$engine = Join-Path $env:UE59_ROOT 'Engine'
$saved = Join-Path $root 'Saved'
$ubt = "$engine\Binaries\DotNET\UnrealBuildTool\UnrealBuildTool.dll"
$dotnet = Get-ChildItem -Path "$engine\Binaries\ThirdParty\DotNet\*\win-x64\dotnet.exe" -File |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$dotnet) { throw 'UE bundled .NET not found. Check the engine installation.' }
foreach ($file in @($project,$ubt,"$root\Plugins\LiveLayout\LiveLayout.uplugin","$engine\Content\Maps\Entry.umap",
        "$engine\Binaries\Win64\UnrealEditor-Cmd.exe","$root\Plugins\LiveLayout\Resources\Examples\DoubleLoop.json")) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing $file" }
}
if ($Map -and !(Test-Path -LiteralPath ("$root\Content\"+$Map.Substring(6)+'.umap'))) { throw "Missing map $Map" }
if ($ResumeDraft -and $Action -ne 'Studio') { throw 'Use -ResumeDraft with -Action Studio.' }
if ($Action -eq 'Verify' -and $root.Replace('\','/') -notlike '*/Saved/Temp/*') {
    throw 'For verification use a disposable clone under Saved/Temp.'
}
Write-Host "Whitebox Editor | $env:UE59_ROOT"
if ($Action -eq 'Check') {
    Write-Host "UBT: $ubt"
    Write-Host "Python: $(Find-WhiteboxPython)"
    Write-Host 'Run -Action Build to verify the Visual C++ compiler and Windows SDK.'
    return
}
$active = Get-CimInstance Win32_Process -Filter "name='UnrealEditor.exe' OR name='UnrealEditor-Cmd.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Replace('/','\').IndexOf($project,[StringComparison]::OrdinalIgnoreCase) -ge 0 }
if ($active) { throw 'This project is already open. Switch to it, or close it before rebuilding.' }
Import-WhiteboxALS $root $AssetPack
Push-Location -LiteralPath $root
try {
    & $dotnet.FullName $ubt WhiteboxEditor Win64 Development "-Project=$project" -NoHotReloadFromIDE -WaitMutex -NoUBA "-UBATraceOutputFile=$saved\Logs\Build.uba" "-Log=$saved\Logs\Build.log" "-UbaRootDir=$saved\UBA" -MaxParallelActions=5
    if ($LASTEXITCODE) { throw "Build failed. Check MSVC, Windows SDK and $saved\Logs\Build.log" }
    if ($Action -eq 'Build') { return }
    if ($Action -eq 'Verify') {
        $python = Find-WhiteboxPython
        & $python -B -X utf8 "$root\Tests\LiveLayout\VerifyCodex.py"
        if ($LASTEXITCODE) { throw 'Codex boundary tests failed.' }
        & $python -B -X utf8 "$root\Tests\LiveLayout\VerifyQuickBuild.py"
        if ($LASTEXITCODE) { throw 'Whitebox editor verification failed.' }
        return
    }
    if (!$Map) { $Map='/Engine/Maps/Entry' }
    $options = @($project,$Map,'-nosplash','-NoLiveCoding','-dx11','-NoSharedDDC','-NoZenAutoLaunch',
        '-DDC=(ProjectPak,EnginePak=InstalledEnginePak,Local)',"-LocalDataCachePath=$saved\DDC",
        "-UserDir=$root","-abslog=$saved\Logs\$Action.log")
    if ($Action -ne 'Editor') {
        $options += '-LiveLayoutStudio'
        if ($Action -eq 'Demo') { $options += '-LiveLayoutDoubleLoop' }
        elseif ($ResumeDraft) { $options += "-LLResumeDraft=$ResumeDraft" }
        else { $options += '-WhiteboxStart' }
    }
    $quoted = @($options | ForEach-Object { '"' + $_ + '"' }) -join ' '
    Start-Process -FilePath "$engine\Binaries\Win64\UnrealEditor.exe" -ArgumentList $quoted -WorkingDirectory $root
} finally { Pop-Location }
