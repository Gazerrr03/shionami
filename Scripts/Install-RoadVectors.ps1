[CmdletBinding()]
param([string]$EngineRoot = $env:UE59_ROOT)
$ErrorActionPreference = 'Stop'
$project = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
if ($project -notlike 'E:\*') { throw 'The project must be on E:.' }
if (-not $EngineRoot) { $EngineRoot = 'E:\epic game\UE_5.9' }
$python = Join-Path $EngineRoot 'Engine\Binaries\ThirdParty\Python3\3.13\Win64\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'UE 5.9 CPython 3.13 Win64 was not found.' }
$root = Join-Path $project 'Saved\Tools\RoadVectors'
$target = Join-Path $root 'py313'
$requirements = Join-Path $PSScriptRoot 'LevelControl\road-vector-requirements-win64.txt'
$mass = Join-Path $project 'Saved\Tools\Massing\py313'
& (Join-Path $PSScriptRoot 'Install-Massing.ps1') -EngineRoot $EngineRoot
$oldTemp, $oldTmp, $oldTmpDir = $env:TEMP, $env:TMP, $env:TMPDIR
try {
    $env:TEMP = $env:TMP = $env:TMPDIR = Join-Path $project 'Saved\Temp'
    [IO.Directory]::CreateDirectory($env:TEMP) | Out-Null
    [IO.Directory]::CreateDirectory($root) | Out-Null
    $dwg = Join-Path $root 'dwg'
    $module = Join-Path $dwg 'node_modules\@mlightcad\libredwg-web'
    $hashes = @{
        'dist\libredwg-web.js' = '4C80CC1CC044E874502A0CCAA185D856F79FD6840FB2D4126A29C2ACFB3BD41A'
        'wasm\libredwg-web.js' = 'D8149B65FD46A9D453323EFE4C8DF31423F0CBFE0AA34C80518D369213396545'
        'wasm\libredwg-web.wasm' = '87D8D3D09F749BB1B3A21836206167B493209CDC431603B933F9F1B3A2B937F8'
    }
    function Test-LayoutDwgParser {
        foreach ($key in $hashes.Keys) {
            $file = Join-Path $module $key
            if (-not (Test-Path -LiteralPath $file -PathType Leaf) -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $hashes[$key]) { return $false }
        }
        return $true
    }
    if (-not (Test-LayoutDwgParser)) {
        [IO.Directory]::CreateDirectory($dwg) | Out-Null
        & npm.cmd install --prefix $dwg --cache "$root\npm-cache" --ignore-scripts --no-audit --no-fund --no-package-lock --no-save '@mlightcad/libredwg-web@0.9.11'
        if ($LASTEXITCODE -ne 0 -or -not (Test-LayoutDwgParser)) { throw 'DWG parser verification failed.' }
    }
    Write-Output 'Local DWG parser ready.'
    $check = 'import sys;sys.path.insert(0,sys.argv[1]);sys.path.insert(1,sys.argv[3]);import ezdxf,shapefile,defusedxml,svgelements;import importlib.metadata as m;assert all(m.version(t.split("==")[0])==t.split("==")[1].split()[0] for t in open(sys.argv[2],encoding="utf-8-sig") if "==" in t);print("Local road tools ready.")'
    if (Test-Path -LiteralPath $target -PathType Container) {
        $check | & $python -I -B -X utf8 - $target $requirements $mass
        if ($LASTEXITCODE -eq 0) { return }
    }
    & $python -I -B -m pip --isolated --disable-pip-version-check --cache-dir "$root\cache" install --index-url https://pypi.org/simple --only-binary :all: --no-deps --require-hashes --no-compile --upgrade --target $target --report "$root\deps.json" -r $requirements
    if ($LASTEXITCODE -ne 0) { throw 'Could not install project-local road tools.' }
    $check | & $python -I -B -X utf8 - $target $requirements $mass
    if ($LASTEXITCODE -ne 0) { throw 'Road vector tools verification failed.' }
} finally {
    $env:TEMP, $env:TMP, $env:TMPDIR = $oldTemp, $oldTmp, $oldTmpDir
}
