# 仅改变本项目 Saved 下 UBT 副本的用户设置路径和引擎定位，安装目录只读。
param([string]$EngineRoot, [string]$WorkspaceTools)
$ErrorActionPreference='Stop'
$tfm = if ($PSVersionTable.PSEdition -eq "Core") { "netstandard2.0" } else { "net40" }
$cecil = Join-Path $PSScriptRoot "Cecil\lib\$tfm\Mono.Cecil.dll"
$assemblyPath = Join-Path $WorkspaceTools 'UBT\EpicGames.Build.dll'
if ([IO.Path]::GetFullPath($assemblyPath) -notlike 'E:\*\Saved\BuildTools\UBT\EpicGames.Build.dll') { throw 'Expected E: project-local UBT' }
$expected = if ($tfm -eq "net40") { "71C8B01208AB37A5164F5BACD69054899DB9FC00F2DA87DBD07DC1EE40FC06A8" } else { "9C2908709DA6761E9B5B9D4D46102D65851145BAC987787D6C5A05FFE5689487" }
if ((Get-FileHash -LiteralPath $cecil -Algorithm SHA256).Hash -ne $expected) { throw 'Cecil checksum mismatch.' }
[void][Reflection.Assembly]::Load([IO.File]::ReadAllBytes($cecil))
$stream=[IO.MemoryStream]::new([IO.File]::ReadAllBytes($assemblyPath))
$resolver=[Mono.Cecil.DefaultAssemblyResolver]::new()
$resolver.AddSearchDirectory((Join-Path $workspaceTools 'UBT'))
$runtime = Get-ChildItem "$EngineRoot\Engine\Binaries\ThirdParty\DotNet\*\win-x64\shared\Microsoft.NETCore.App\*" -Directory |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($runtime) { $resolver.AddSearchDirectory($runtime.FullName) }
$parameters=[Mono.Cecil.ReaderParameters]::new();$parameters.AssemblyResolver=$resolver
$assembly=[Mono.Cecil.AssemblyDefinition]::ReadAssembly($stream,$parameters)
try {
    $module=$assembly.MainModule
    $type=$module.Types | Where-Object FullName -eq 'UnrealBuildBase.Unreal'
    foreach($entry in @(@('GetUserSettingDirectory',(Join-Path $workspaceTools 'UserData')),@('FindRootDirectory',$EngineRoot))) {
        $method=$type.Methods | Where-Object Name -eq $entry[0]
        if(@($method).Count -ne 1){throw 'Unexpected EpicGames.Build layout; do not patch.'}
        $ctor=[Mono.Cecil.MethodReference]::new('.ctor',$module.TypeSystem.Void,$method.ReturnType)
        $ctor.HasThis=$true;$ctor.Parameters.Add([Mono.Cecil.ParameterDefinition]::new($module.TypeSystem.String))
        $method.Body.ExceptionHandlers.Clear();$method.Body.Variables.Clear();$method.Body.Instructions.Clear()
        $il=$method.Body.GetILProcessor()
        $il.Append([Mono.Cecil.Cil.Instruction]::Create([Mono.Cecil.Cil.OpCodes]::Ldstr,[string]$entry[1]))
        $il.Append([Mono.Cecil.Cil.Instruction]::Create([Mono.Cecil.Cil.OpCodes]::Newobj,$ctor))
        $il.Append([Mono.Cecil.Cil.Instruction]::Create([Mono.Cecil.Cil.OpCodes]::Ret))
    }
    $assembly.Write($assemblyPath)
} finally {$assembly.Dispose();$stream.Dispose()}
Write-Output "Task-local UBT trace/settings redirected to $workspaceTools\UserData"
