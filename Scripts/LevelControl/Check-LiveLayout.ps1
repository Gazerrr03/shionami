# 此脚本只读取本地分发包、UE 和可选的目标项目。不会解包、启动 UE 或改项目设置。
[CmdletBinding()]
param(
    [ValidateSet("Win64","Source","Lite")][string]$Variant="Win64",
    [string]$EngineRoot=$env:UE59_ROOT,
    [string]$ProjectFile,
    [string]$PackageFolder,
    [switch]$Installed
)
$ErrorActionPreference='Stop'

function Read-LiveLayoutJson([string]$Path) {
    if(!(Test-Path -LiteralPath $Path -PathType Leaf)) {throw "缺少文件 $Path"}
    return (Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json)
}

# Windows PowerShell 5.1 在绑定脚本形参时可能尚未设置 PSScriptRoot。
if ([string]::IsNullOrWhiteSpace($PackageFolder)) { $PackageFolder=$PSScriptRoot }
$folder=(Resolve-Path -LiteralPath $PackageFolder).Path
$manifest=Read-LiveLayoutJson (Join-Path $folder "LiveLayout.json")
$archive=$manifest.archives.$Variant
if (!$archive -or $archive.file -notmatch '^LiveLayout-[0-9a-zA-Z.-]+\.zip$') {throw '无效的版本清单'}
$path=Join-Path $folder $archive.file
if((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $archive.sha256) {throw "包摘要不符，不能使用 $path"}

$project=$null
$root=$null
if($Installed -and !$ProjectFile) {throw '核对已安装目录时请提供 -ProjectFile 项目路径'}
if($ProjectFile) {
    $projectPath=(Resolve-Path -LiteralPath $ProjectFile).Path
    if ([IO.Path]::GetExtension($projectPath) -ine '.uproject') {throw '请指向 .uproject 文件'}
    $project=Read-LiveLayoutJson $projectPath
    $root=Join-Path (Split-Path -Parent $projectPath) "Plugins\LiveLayout"
    if ($project.EngineAssociation -match '^\d+\.\d+' -and $project.EngineAssociation -notmatch '^5\.9([.]|$)') {
        throw "目标项目关联的引擎版本不符 $($project.EngineAssociation)"
    }
    foreach($item in $project.Plugins) {
        if ($item.Name -in @('LiveLayout','GeometryProcessing','ToolsetRegistry') -and $item.Enabled -eq $false) {
            throw "目标工程显式禁用了 $($item.Name)，请先在目标工程核对插件选择"
        }
    }
    if (!$Installed -and (Test-Path -LiteralPath $root)) {Write-Warning '项目中已有同名目录，升级前请先备份并避免混装'}
    if ($Variant -eq 'Source' -and !$project.Modules) {Write-Warning '源码包需要 C++ 工具链和构建目标。纯蓝图项目建议使用 Win64 预编译包'}
}

$verifiedEngine=$false
if($EngineRoot) {
    $engine=Join-Path (Resolve-Path -LiteralPath $EngineRoot).Path "Engine"
    $version=Read-LiveLayoutJson (Join-Path $engine "Build\Build.version")
    $modules=Read-LiveLayoutJson (Join-Path $engine "Binaries\Win64\UnrealEditor.modules")
    $versionText="$($version.MajorVersion).$($version.MinorVersion).$($version.PatchVersion)"
    if ($versionText -ne $manifest.engine) {throw "需要 UE $($manifest.engine)，选择的引擎为 $versionText"}
    if ($modules.BuildId -ne $manifest.build) {
        if ($Variant -ne 'Source') {throw "预编译模块需要 BuildId $($manifest.build)，当前为 $($modules.BuildId)"}
        Write-Warning '引擎构建号不同，需用目标项目重新编译并验证'
    }
    foreach($relative in @('Runtime\GeometryProcessing\GeometryProcessing.uplugin','Experimental\ToolsetRegistry\ToolsetRegistry.uplugin')) {
        if (!(Test-Path -LiteralPath (Join-Path "$engine\Plugins" $relative) -PathType Leaf)) {throw "未找到引擎依赖 $relative"}
    }
    $verifiedEngine=$true
} else {Write-Warning '未指定 -EngineRoot，本次不核对本机 UE 构建号'}

$expected=@{}
foreach ($kv in $manifest.files.psobject.Properties) {
    if (($Variant -eq 'Source' -and $kv.Name.StartsWith('Binaries/')) -or
        ($Variant -eq 'Lite' -and $kv.Name.StartsWith('Content/'))) {continue}
    $expected[$kv.Name]=$kv.Value
}
$files=@{}
$bytes=[long]0
$sizeLimit=512MB
$assets=0
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead($path)
$sha=[Security.Cryptography.SHA256]::Create()
try {
    foreach($entry in $zip.Entries) {
        $name=$entry.FullName
        if(!$name.StartsWith("LiveLayout/") -or $name -match '(^|/)\.{1,2}(/|$)|[:\\]|//|/$') {throw "无效相对路径 $name"}
        $key=$name.Substring(11)
        $bytes+=$entry.Length
        if(!$expected.ContainsKey($key) -or $files.ContainsKey($key) -or $bytes -gt $sizeLimit) {throw "非预期的包内容 $name"}
        $files[$key]=$true
        if($key.EndsWith('.uasset')) {$assets++}
        $stream=$entry.Open()
        try {$hash=[BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','')}
        finally {$stream.Dispose()}
        if ($hash -ne $expected[$key]) {throw "文件摘要不匹配 $key"}
        if ($Installed) {
            $file=Join-Path $root $key
            if (!(Test-Path -LiteralPath $file -PathType Leaf) -or (Get-FileHash -LiteralPath $file).Hash -ne $hash) {
                throw "安装内容不同 $key"
            }
        }
    }
    if ($files.Count -ne $expected.Count) {throw '压缩包缺文件'}
    $reader=[IO.StreamReader]::new($zip.GetEntry("LiveLayout/LiveLayout.uplugin").Open())
    try {$plugin=$reader.ReadToEnd() | ConvertFrom-Json}
    finally {$reader.Dispose()}
    if(!$plugin.CanContainContent -or $plugin.VersionName -ne $manifest.version -or
       (($plugin.Modules.Name | Sort-Object) -join ',') -ne 'LiveLayoutEditor,LiveLayoutRuntime,LiveLayoutToolsets') {throw '插件版本或模块清单不匹配'}
    if($Variant -ne 'Source') {
        $reader=[IO.StreamReader]::new($zip.GetEntry("LiveLayout/Binaries/Win64/UnrealEditor.modules").Open())
        try {$binary=$reader.ReadToEnd() | ConvertFrom-Json}
        finally {$reader.Dispose()}
        if($binary.BuildId -ne $manifest.build) {throw '包内构建号不符'}
        foreach($module in $plugin.Modules) {
            $dll=$binary.Modules.($module.Name)
            if(!$dll -or !$files.ContainsKey("Binaries/Win64/$dll")) {throw "缺少模块 $($module.Name)"}
        }
    }
    if(($Variant -eq 'Lite' -and $assets -gt 0) -or ($Variant -ne 'Lite' -and $assets -lt 1)) {throw '角色资源与版本不符'}
    if ($Installed -and $Variant -eq 'Lite' -and (Test-Path -LiteralPath (Join-Path $root 'Content\ALS4'))) {
        throw '轻量版目录残留其他版本角色资源'
    }
} finally {$sha.Dispose();$zip.Dispose()}
[pscustomobject]@{
    Result='PASS'; Version=$manifest.version; Variant=$Variant; Files=$files.Count; Assets=$assets
    Engine=$manifest.engine; BuildId=$manifest.build; MatchedEngine=$verifiedEngine
    CheckedProject=[bool]$project; CheckedInstallation=[bool]$Installed; Archive=$path
}
