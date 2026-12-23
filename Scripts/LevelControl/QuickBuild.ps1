$ErrorActionPreference='Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
. "$root\Scripts\Environment.ps1"
Initialize-Whitebox $root $null
if (!(Test-Path -LiteralPath "$root\Plugins\LiveLayout\Binaries\Win64\UnrealEditor-LiveLayoutEditor.dll")) {
    throw 'First run Scripts\Workbench.ps1 -Action Build to build the editor.'
}
& (Find-WhiteboxPython) -I -B -X utf8 "$root\Plugins\LiveLayout\Resources\Assistant\quick_build.py" --project "$root\Whitebox.uproject" --engine $env:UE59_ROOT @args
exit $LASTEXITCODE
