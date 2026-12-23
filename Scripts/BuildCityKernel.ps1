[CmdletBinding()]
param(
    [string] $EngineRoot = $env:UE59_ROOT,
    [string] $RapidJsonInclude,
    [string] $MsvcRoot,
    [string] $SdkRoot = "${env:ProgramFiles(x86)}\Windows Kits\10"
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if ($root -notlike 'E:\*') { throw 'Please build from the E: project workspace.' }
if (!$RapidJsonInclude) {
    if (!$EngineRoot) { $EngineRoot = 'E:\epic game\UE_5.9' }
    $RapidJsonInclude = Join-Path $EngineRoot 'Engine\Source\ThirdParty\RapidJSON\1.1.0'
}
if (!$MsvcRoot) {
    $vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
    $locations = @('E:\AAA_UE\Toolchains\VS2022BuildTools')
    if (Test-Path -LiteralPath $vswhere) {
        $locations += & $vswhere -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    }
    $MsvcRoot = $locations | ForEach-Object {
        Get-ChildItem -Directory -LiteralPath "$_\VC\Tools\MSVC" -ErrorAction SilentlyContinue
    } | Where-Object { Test-Path -LiteralPath "$($_.FullName)\bin\Hostx64\x64\cl.exe" } |
        Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (!$MsvcRoot) { throw 'MSVC x64 not found. Supply -MsvcRoot pointing to VC\Tools\MSVC\<version>.' }
$sdk = Get-ChildItem -Directory -LiteralPath "$SdkRoot\Include" |
    Where-Object { Test-Path -LiteralPath "$SdkRoot\Lib\$($_.Name)\um\x64\kernel32.lib" } |
    Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1 -ExpandProperty Name
if (!$sdk) { throw 'A Windows SDK with x64 libraries is required.' }
$tools = "$MsvcRoot\bin\Hostx64\x64"
$source = "$root\Source\CityKernel\Worker.cpp"
foreach ($file in @("$tools\cl.exe", "$RapidJsonInclude\rapidjson\document.h", $source)) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing build input: $file" }
}

# Build out of tree. No UBT, Unreal modules, project file edits or global environment changes.
$bin = Join-Path $root 'Saved\CityPlanning\Bin'
$scratch = Join-Path $root 'Saved\Temp\CityKernel'
foreach ($path in @($bin, $scratch)) { [IO.Directory]::CreateDirectory($path) | Out-Null }
$oldTemp, $oldTmp = $env:TEMP, $env:TMP
try {
    $env:TEMP = $env:TMP = $scratch
    $options = @('/nologo','/std:c++17','/utf-8','/EHsc','/permissive-','/W4','/O2','/MT','/DNDEBUG',
        "/I$RapidJsonInclude", "/I$MsvcRoot\include", "/I$SdkRoot\Include\$sdk\ucrt",
        "/I$SdkRoot\Include\$sdk\shared", "/I$SdkRoot\Include\$sdk\um",
        "/Fo$scratch\Worker.obj", "/Fe$scratch\CityKernel.exe", $source,
        '/link','/INCREMENTAL:NO', "/LIBPATH:$MsvcRoot\lib\x64",
        "/LIBPATH:$SdkRoot\Lib\$sdk\ucrt\x64", "/LIBPATH:$SdkRoot\Lib\$sdk\um\x64")
    & "$tools\cl.exe" @options
    if ($LASTEXITCODE -ne 0) { throw "CityKernel compile failed ($LASTEXITCODE)" }
    $result = '{"taskId":"build","op":"ping"}' | & "$scratch\CityKernel.exe" | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or !$result.ok -or $result.result.protocol -ne 'city-kernel/1') {
        throw 'CityKernel smoke test failed.'
    }
    Copy-Item -LiteralPath "$scratch\CityKernel.exe" -Destination "$bin\CityKernel.exe" -Force
    Write-Output "CityKernel ready: $bin\CityKernel.exe"
} finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
}
