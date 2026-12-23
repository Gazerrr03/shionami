# 传递给当前工程内随插件分发的离屏入口。使用引擎自带 Python，中文参数无需另装依赖。
$root = (Resolve-Path -LiteralPath "$PSScriptRoot\..\..").Path
$engineRoot = if($env:UE59_ROOT){$env:UE59_ROOT}else{'E:\epic game\UE_5.9'}
$python = Join-Path $engineRoot 'Engine\Binaries\ThirdParty\Python3\3.13\Win64\python.exe'
$helper = Join-Path $root 'Plugins\LiveLayout\Resources\Assistant\quick_build.py'
if($root -notlike 'E:\*'){throw '此工程的临时文件需放在 E 盘'}
$priorTemp=$env:TEMP
$priorTmp=$env:TMP
$utf8=[Text.UTF8Encoding]::new($false)
$prior=[Console]::OutputEncoding
try {
    $env:TEMP=$env:TMP=Join-Path $root 'Saved\Temp'
    [Console]::OutputEncoding=$utf8
    $OutputEncoding=$utf8
    if($MyInvocation.ExpectingInput) {
        $input | & $python -I -B -X utf8 $helper --project "$root\LiveLayout59.uproject" --engine $engineRoot @args
    } else {
        & $python -I -B -X utf8 $helper --project "$root\LiveLayout59.uproject" --engine $engineRoot @args
    }
    $code=$LASTEXITCODE
} finally {
    $env:TEMP=$priorTemp
    $env:TMP=$priorTmp
    [Console]::OutputEncoding=$prior
}
exit $code
