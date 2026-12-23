#include "StudioExport.h"

#include "HAL/PlatformFile.h"
#include "HAL/PlatformFileManager.h"
#include "HAL/PlatformProcess.h"
#include "Misc/Paths.h"

namespace
{
// 目标项目位于已打包程序之外，不能把导入器从本程序的 Pak 内解析出来。
FString FindStudioReceiver(IPlatformFile& Disk)
{
    FString Root = FPlatformMisc::GetEnvironmentVariable(TEXT("LL59_STUDIO_PROJECT"));
    const bool bConfigured = !Root.IsEmpty();
    if (!bConfigured) Root = FPlatformProcess::BaseDir();
    Root = FPaths::ConvertRelativePathToFull(Root);
    FPaths::NormalizeDirectoryName(Root);
    for (int32 Depth = 0; Depth < 10 && Root.Len() > 2; ++Depth)
    {
        if (Disk.FileExists(*(Root / TEXT("Content/Python/studio_receiver.py"))) &&
            Disk.FileExists(*(Root / TEXT("Scripts/LevelControl/studio_export.ps1"))))
        {
            return Root;
        }
        if (bConfigured) break;
        Root = FPaths::GetPath(Root);
    }
    return FString();
}
}

bool FStudioExport::Send(const FString& AbsoluteFile, FString& Feedback)
{
    IPlatformFile* Disk = &FPlatformFileManager::Get().GetPlatformFile();
    while (Disk->GetLowerLevel()) Disk = Disk->GetLowerLevel();
    const FString Root = FindStudioReceiver(*Disk);
    if (Root.IsEmpty())
    {
        Feedback = TEXT("已保留导出包。请用 LL59_STUDIO_PROJECT 指定装有接收器的 UE 工程目录。");
        return false;
    }
    const FString Queue = Root / TEXT("Saved/StudioImport/Inbox");
    const FString Request = FGuid::NewGuid().ToString(EGuidFormats::Digits).ToLower();
    const FString Pending = Queue / (Request + TEXT(".part"));
    const FString Ready = Queue / (Request + TEXT(".json"));
    const int64 Size = Disk->FileSize(*AbsoluteFile);
    if (Size <= 0 || Size > 32 * 1024 * 1024 || !Disk->CreateDirectoryTree(*Queue) ||
        !Disk->CopyFile(*Pending, *AbsoluteFile) || !Disk->MoveFile(*Ready, *Pending))
    {
        Disk->DeleteFile(*Pending);
        Feedback = TEXT("无法投递白盒包，请检查目标目录权限及 32 MB 大小上限。原文件已保留。");
        return false;
    }

    // 已开工程直接接收。冷启动由开发工程处理，不把引擎路径或编译工具编入应用。
    const FString Heartbeat = Root / TEXT("Saved/StudioImport/receiver.live");
    const double Age = (FDateTime::UtcNow() - Disk->GetTimeStamp(*Heartbeat)).GetTotalSeconds();
    if (Age < 0 || Age > 8)
    {
        const FString Script = Root / TEXT("Scripts/LevelControl/studio_export.ps1");
        const FString Args = FString::Printf(TEXT("-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"%s\" -Request %s"), *Script, *Request);
        const FString PowerShell = FPlatformMisc::GetEnvironmentVariable(TEXT("SystemRoot")) /
            TEXT("System32/WindowsPowerShell/v1.0/powershell.exe");
        FProcHandle Process = FPlatformProcess::CreateProc(*PowerShell, *Args, true, true, true, nullptr, 0, *Root, nullptr);
        if (Process.IsValid()) FPlatformProcess::CloseProc(Process);
        Feedback = TEXT("导出包已排队。请在目标 UE 工程确认导入，未弹出时请打开或重启该工程。");
    }
    else
    {
        Feedback = TEXT("已送达目标工程，请在 UE 中核对当前关卡并确认导入。");
    }
    return true;
}
