[CmdletBinding()]
param([string]$EngineRoot = $env:UE59_ROOT)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
if ($project -notlike 'E:\*') { throw 'The project must be on E:.' }
if (-not $EngineRoot) { $EngineRoot = 'E:\epic game\UE_5.9' }
$python = Join-Path $EngineRoot 'Engine\Binaries\ThirdParty\Python3\3.13\Win64\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'UE 5.9 CPython 3.13 Win64 was not found.' }
$root = Join-Path $project 'Saved\Tools\Massing'
$target = Join-Path $root 'py313'
$requirements = Join-Path $PSScriptRoot 'LevelControl\massing-requirements-win64.txt'
$oldTemp, $oldTmp, $oldTmpDir = $env:TEMP, $env:TMP, $env:TMPDIR
try {
    $env:TEMP = $env:TMP = $env:TMPDIR = Join-Path $project 'Saved\Temp'
    [IO.Directory]::CreateDirectory($env:TEMP) | Out-Null
    [IO.Directory]::CreateDirectory($root) | Out-Null
    $check = 'import sys;sys.path.insert(0,sys.argv[1]);import numpy,shapely,rhino3dm,mapbox_earcut,trimesh;import importlib.metadata as m;assert all(m.version(t.split("==")[0])==t.split("==")[1].split()[0] for t in open(sys.argv[2],encoding="utf-8-sig") if "==" in t);print("Local massing tools ready.")'
    if (Test-Path -LiteralPath $target -PathType Container) {
        $check | & $python -I -B -X utf8 - $target $requirements
        if ($LASTEXITCODE -eq 0) { return }
    }
    & $python -I -B -m pip --isolated --disable-pip-version-check --cache-dir "$root\cache" install --index-url https://pypi.org/simple --only-binary :all: --no-deps --require-hashes --no-compile --upgrade --target $target --report "$root\deps.json" -r $requirements
    if ($LASTEXITCODE -ne 0) { throw 'Could not install project-local massing tools.' }
    $check | & $python -I -B -X utf8 - $target $requirements
    if ($LASTEXITCODE -ne 0) { throw 'Massing tools verification failed.' }
} finally {
    $env:TEMP, $env:TMP, $env:TMPDIR = $oldTemp, $oldTmp, $oldTmpDir
}
