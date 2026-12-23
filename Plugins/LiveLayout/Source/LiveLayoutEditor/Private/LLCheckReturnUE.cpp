#include "LLSession.h"
#include "Editor.h"
#include "EditorViewportClient.h"
#include "Engine/World.h"
#include "Framework/Application/SlateApplication.h"
#include "HAL/IConsoleManager.h"
#include "LevelEditor.h"
#include "SLevelViewport.h"
#include "UObject/Package.h"
#include "Widgets/SViewport.h"

void FLLSession::CheckReturnUE(TFunctionRef<bool(const TCHAR*)> Click)
{
    auto Fail=[this](const TCHAR* Reason)
    {
        Capture(TEXT("return-failure"));
        TestExit(false,FString::Printf(TEXT("ReturnUE stage=%d %s %s"),Stage,Reason,*Notice));
    };
    auto Next=[this]
    {
        UE_LOG(LogTemp,Display,TEXT("LLQA ReturnUE stage=%d panel=%d draft=%d"),Stage,IsOpen(),IsDraft());
        ++Stage; QAFrames=0; Timer=0.f;
    };
    auto* World=GEditor->GetEditorWorldContext().World();
    if (!World || World->GetOutermost()->GetName()!=TEXT("/Game/AI_layout/level/NewMap") ||
        !FLLCommands::Snapshot(World).IsEmpty()) return Fail(TEXT("changed host"));
    // 每个隔离进程只运行一个用例。
    static const bool bHostInitiallyDirty=World->GetOutermost()->IsDirty();
    if (bHostInitiallyDirty!=World->GetOutermost()->IsDirty()) return Fail(TEXT("host package dirtied"));
    auto& App=FSlateApplication::Get();
    switch(Stage)
    {
    case 0:
        if (Timer<1.f) return;
        QABaseline=Design();
        if (!Course.Active() || !IsDraft() || bDraftDirty || !DraftFiles.IsEmpty() || QABaseline.Num()!=310)
            return Fail(TEXT("clean startup"));
        break;
    case 1: case 4: case 6: case 9: case 12: case 15:
        if (Stage==1) Capture(TEXT("return-01-menu"));
        if (!Click(TEXT("LL.File.返回 UE"))) return Fail(TEXT("return menu click"));
        return Next();
    case 2: case 7: case 10: case 13: case 16:
    {
        auto V=FModuleManager::LoadModuleChecked<FLevelEditorModule>("LevelEditor").GetFirstActiveLevelViewport();
        if (IsOpen() || IsDraft() || DraftSurface || EditorLight.Active() || !V ||
            V->IsImmersive()!=bImmersive || V->IsViewportToolbarVisible()!=bRestoreToolbar)
            return Fail(TEXT("native viewport or toolbar not restored"));
        auto& Client=V->GetAssetViewportClient();
        if (Client.IsRealtime()!=bRealtime || Client.IsInGameView()!=bGameView ||
            !Client.GetViewLocation().Equals(OldLocation,.1) || !Client.GetViewRotation().Equals(OldRotation,.05))
            return Fail(TEXT("host camera or flags"));
        if (!V->GetViewportWidget().IsValid() || App.GetKeyboardFocusedWidget()!=V->GetViewportWidget().Pin())
            return Fail(TEXT("native viewport keyboard focus"));
        if (Stage==2)
        {
            Capture(TEXT("return-02-native"));
            Client.SetViewLocation(OldLocation+FVector(120,-90,80));
        }
        if (Stage==16)
        {
            if (PausedDraft) return Fail(TEXT("host exit retained draft"));
            return TestExit(!bQABadImage,TEXT("ReturnUE Slate exit x5, native focus, camera, clean/dirty/empty, write failure, undo, redo, host untouched"));
        }
        if (!IConsoleManager::Get().ProcessUserConsoleInput(TEXT("LiveLayout.Open"),*GLog,World))
            return Fail(TEXT("reopen command"));
        return Next();
    }
    case 3:
        if (!IsDraft() || !Course.Active() || !FLLCommands::Changes(QABaseline,Design()).IsEmpty() ||
            !DraftFiles.IsEmpty() || bDraftDirty || !bSpawnMarked || !StartAnchor.Support.IsValid())
            return Fail(TEXT("resuming clean course"));
        if (!SelectStop(1,true) || !SelectStop(1,false)) return Fail(TEXT("course stops"));
        QABlock=Chosen; QAStart=Spawn;
        SavedFocus=ClientForTools().GetViewLocation(); SavedLook=ClientForTools().GetViewRotation();
        Edit(TEXT("up")); QAEdited=Design();
        if (!bDraftDirty || FLLCommands::Changes(QABaseline,QAEdited).Num()!=1) return Fail(TEXT("edit block"));
        // 仅在隔离目录测试真实写入失败。日志是普通文件，不能用作草案父目录。
        StashFile=FPaths::ProjectLogDir()/TEXT("LLStudioQA.log")/TEXT("invalid.json");
        break;
    case 5:
        if (!IsOpen() || !IsDraft() || !bDraftDirty || PausedDraft || !Notice.Contains(TEXT("暂存失败")) ||
            !FLLCommands::Changes(QAEdited,Design()).IsEmpty()) return Fail(TEXT("failed save closed draft"));
        StashFile.Reset();
        Capture(TEXT("return-03-protected"));
        PositionDraft(); bPositionChosen=true;
        break;
    case 8:
        if (!IsDraft() || bPositioning || bPositionChosen || bDraftDirty || DraftFiles.Num()!=1 ||
            StashFile!=DraftFiles[0] || !Course.Active() || Course.Index!=2 || Chosen!=QABlock ||
            !Spawn.Equals(QAStart,.01) || !StartAnchor.Support.IsValid() || !FLLCommands::Changes(QAEdited,Design()).IsEmpty() ||
            !ClientForTools().GetViewLocation().Equals(SavedFocus,.1) || !ClientForTools().GetViewRotation().Equals(SavedLook,.05))
            return Fail(TEXT("resume camera, stop, selection, stash or blocks"));
        Capture(TEXT("return-04-resumed"));
        UndoDraft(false);
        if (!FLLCommands::Changes(QABaseline,Design()).IsEmpty()) return Fail(TEXT("undo after resume"));
        break;
    case 11:
        if (!IsDraft() || DraftFiles.Num()!=1 || StashFile!=DraftFiles[0]) return Fail(TEXT("duplicate stash"));
        UndoDraft(true);
        if (!FLLCommands::Changes(QAEdited,Design()).IsEmpty()) return Fail(TEXT("redo after resume"));
        DropDraft(); BeginDraft();
        break;
    case 14:
        if (!IsDraft() || !Design().IsEmpty() || DraftFiles.Num()!=1 || Course.Active()) return Fail(TEXT("empty draft"));
        DropDraft();
        break;
    default: return Fail(TEXT("unknown stage"));
    }
    if (!Click(TEXT("文件"))) return Fail(TEXT("file menu"));
    Next();
}
