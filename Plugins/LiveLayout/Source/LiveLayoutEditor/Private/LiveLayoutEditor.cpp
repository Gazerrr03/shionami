#include "LLSession.h"
#include "Camera/CameraActor.h"
#include "Editor.h"
#include "EditorViewportClient.h"
#include "LevelEditor.h"
#include "SLevelViewport.h"
#include "ToolMenus.h"
#include "EngineUtils.h"
#include "Engine/World.h"
#include "Framework/Application/SlateApplication.h"
#include "HAL/IConsoleManager.h"
#include "Misc/CommandLine.h"
#include "Misc/ConfigCacheIni.h"
#include "Widgets/SViewport.h"

class FLiveLayoutEditor final : public IModuleInterface
{
    FLLSession Studio;
    virtual void StartupModule() override { if (!IsRunningCommandlet()) Studio.Startup(); }
    virtual void ShutdownModule() override { if (!IsRunningCommandlet()) Studio.Shutdown(); }
};
IMPLEMENT_MODULE(FLiveLayoutEditor, LiveLayoutEditor)

void FLLSession::Startup()
{
    bOpen = FParse::Param(FCommandLine::Get(), TEXT("LiveLayoutStudio"));
    bStartupCourse=bOpen && FParse::Param(FCommandLine::Get(),TEXT("LiveLayoutDoubleLoop"));
    const auto Directory=FPaths::ConvertRelativePathToFull(FPaths::ProjectDir());
    const bool PortableQA=FApp::IsUnattended() && FParse::Param(FCommandLine::Get(),TEXT("LLPortability")) &&
        (Directory.EndsWith(TEXT("/Saved/Temp/LLBPQA/")) || Directory.EndsWith(TEXT("/Saved/Temp/LLCppQA/")) ||
         Directory.EndsWith(TEXT("/Saved/Temp/LLSourceQA/")) || Directory.EndsWith(TEXT("/Saved/Temp/LLLiteQA/")) ||
         (FString(FApp::GetProjectName())==TEXT("Whitebox") && FParse::Param(FCommandLine::Get(),TEXT("RenderOffscreen")) &&
          Directory.Contains(TEXT("/Saved/Temp/"))));
    bQA = bOpen && FApp::IsUnattended() && FParse::Param(FCommandLine::Get(), TEXT("LLStudioQA")) &&
        FPaths::ConvertRelativePathToFull(FPaths::ProjectDir()).Contains(TEXT("/Saved/Temp/LLStudioQA/"));
    if (PortableQA) {bQA=true;Suite=TEXT("Harness");}
    else if (bQA) FParse::Value(FCommandLine::Get(), TEXT("LLSuite="),Suite);
    if(!bQA && bOpen)FParse::Value(FCommandLine::Get(),TEXT("LLResumeDraft="),StartupDraft);
    UToolMenus::RegisterStartupCallback(FSimpleMulticastDelegate::FDelegate::CreateRaw(this, &FLLSession::MakeMenu));
    Console = IConsoleManager::Get().RegisterConsoleCommand(TEXT("LiveLayout.Open"), TEXT("进入白盒工作区"),
        FConsoleCommandDelegate::CreateLambda([this] { bOpen = true; }));
    Ticker = FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateRaw(this, &FLLSession::Tick));
    EndHandle = FEditorDelegates::EndPIE.AddRaw(this, &FLLSession::FinishPIE);
    WorldHandle = FWorldDelegates::OnWorldInitializedActors.AddRaw(this, &FLLSession::PreparePlayWorld);
    CleanupHandle=FWorldDelegates::OnWorldCleanup.AddLambda([this](UWorld* W,bool,bool)
    {
        EditorLight.Clear(W);PlayLight.Clear(W);
    });
    // 编辑器模块卸载晚于 UObject 清理，提前释放预览场景及模式管理器。
    FCoreDelegates::OnEnginePreExit.AddRaw(this,&FLLSession::Close);
    LoadUserSettings();
    Flow.Start(*this);
    Codex.Load(*this);
    if(!bQA && bOpen)Quick.Start();
}

void FLLSession::MakeMenu()
{
    FToolMenuOwnerScoped Owner(this);
    UToolMenu* Menu = UToolMenus::Get()->ExtendMenu("LevelEditor.MainMenu.Tools");
    Menu->FindOrAddSection("LiveLayout").AddMenuEntry("LiveLayoutOpen", FText::FromString(TEXT("LiveLayout · 关卡白盒")),
        FText::FromString(TEXT("进入沉浸式白盒搭建和试跑")), FSlateIcon(),
        FUIAction(FExecuteAction::CreateLambda([this] { bOpen = true; })));
}

void FLLSession::Shutdown()
{
    FCoreDelegates::OnEnginePreExit.RemoveAll(this);
    Agent.Close();
    Flow.Shutdown();
    FTSTicker::GetCoreTicker().RemoveTicker(Ticker);
    FEditorDelegates::EndPIE.Remove(EndHandle);
    FWorldDelegates::OnWorldInitializedActors.Remove(WorldHandle);
    FWorldDelegates::OnWorldCleanup.Remove(CleanupHandle);
    UToolMenus::UnRegisterStartupCallback(this);
    UToolMenus::UnregisterOwner(this);
    if (Console) IConsoleManager::Get().UnregisterConsoleObject(Console);
    Close();
}

void FLLSession::Open()
{
    if (!GEditor || GEditor->PlayWorld || !FSlateApplication::IsInitialized()) return;
    auto V = FModuleManager::LoadModuleChecked<FLevelEditorModule>("LevelEditor").GetFirstActiveLevelViewport();
    UWorld* W = GEditor->GetEditorWorldContext().World();
    if (!V || !W || !V->GetActiveViewport() || V->GetActiveViewport()->GetSizeXY().X < 100 || !W->GetCurrentLevel()) return;
    if (bQA && Suite!=TEXT("Harness") && W->GetOutermost()->GetName() != TEXT("/Game/AI_layout/level/NewMap")) return;
    FEditorViewportClient& Client = V->GetAssetViewportClient();
    if (!Client.IsPerspective()) return;
    if (bQA)QAOpened=FPlatformTime::Seconds();
    View = V;
    LevelView = V;
    Level = W;
    Layer = W->GetCurrentLevel();
    EditorLight.Apply(W,LightMode);
    bOpen = false;
    OldLocation = Client.GetViewLocation();
    OldRotation = Client.GetViewRotation();
    bImmersive = V->IsImmersive();
    bRealtime = Client.IsRealtime();
    bGameView = Client.IsInGameView();
    if (!bImmersive) V->MakeImmersive(true, false);
    bRestoreToolbar = V->IsViewportToolbarVisible();
    if (bRestoreToolbar) V->ToggleViewportToolbarVisibility();
    Client.SetRealtime(true);
    Client.SetGameView(true);
    FHitResult Hit;
    FCollisionQueryParams TraceParams;
    for (TActorIterator<ALLBlock> It(W); It; ++It) TraceParams.AddIgnoredActor(*It);
    Ground = W->LineTraceSingleByChannel(Hit, FVector(0,0,5000), FVector(0,0,-5000), ECC_Visibility, TraceParams) ? Hit.ImpactPoint.Z : 0.;
    bSpawnMarked=false;StartAnchor={};
    Spawn = FVector(-650,0,Ground);
    SpawnLook=FRotator(-12,0,0);
    Home();
    ListDrafts();RestoreStart();
    Codex.LoadHistory(*this);
    RunReport.Load(Level.Get());
    Panel = Layout();
    V->AddOverlayWidget(Panel.ToSharedRef(), 200);
    OpenReview();
    if (!bPending && !IsDraft()) ResumeDraft();
    if (!bQA && !bPending && !IsDraft() && !bStartupCourse && StartupDraft.IsEmpty() &&
        !Quick.Headless() && W->GetOutermost()->GetName()==TEXT("/Engine/Maps/Entry") &&
        FParse::Param(FCommandLine::Get(),TEXT("WhiteboxStart")) && Design().IsEmpty())
        BeginDraft();
    if (EditSurface.IsValid()) FSlateApplication::Get().SetKeyboardFocus(EditSurface.Pin());
    UE_LOG(LogTemp, Display, TEXT("LiveLayout opened %s Ground=%.1f QA=%d"), *W->GetName(), Ground, bQA);
}

void FLLSession::ReturnToUE()
{
    if (bPending) { Report(TEXT("请先核对试跑修改，采纳或放弃后再返回 UE")); return; }
    if (bPlaying || GEditor->PlayWorld || GEditor->IsPlaySessionRequestQueued())
    { Report(TEXT("请先结束试跑，再返回 UE")); return; }
    if (Flow.Running() || Agent.Waiting())
    { Report(TEXT("请先停止搭建任务，或等待助手完成后再返回 UE")); return; }
    if (bPressed || bConfirmTool || !Points.IsEmpty())
    { Report(TEXT("请先完成当前操作，或按 Esc 取消操作后再返回 UE")); return; }
    const bool bDraft=IsDraft();
    if (bDraft && !PauseDraft()) return;
    auto Active=LevelView.Pin();
    Close();
    if (Active && FSlateApplication::IsInitialized())
        if (auto Widget=Active->GetViewportWidget().Pin())
            FSlateApplication::Get().SetKeyboardFocus(Widget,EFocusCause::SetDirectly);
    UE_LOG(LogTemp,Display,TEXT("LiveLayout returned to UE draft=%d"),bDraft);
}

void FLLSession::Close()
{
    Materials.Reset();MaterialStage=0;
    PlayChat.Hide(*this,true);
    bStartupCourse=false;
    Codex.bOpen=Codex.bContext=false;Codex.Picker=FLLCodex::EPicker::None;
    Codex.Question.Reset();Codex.Draft.Reset();Codex.Note.Reset();
    bReturnRequested=false;
    FLLCommands::SetWorkspaceSelection(nullptr, FGuid());
    bOpen = false;
    Agent.Close();
    EditorLight.Clear();PlayLight.Clear();
    LightMode=0;
    Native.Clear(); Native.Selection.Empty(); Landscape.Reset();
    Flow.Reset();
    if (DraftSurface)
    {
        if (bDraftDirty && !bPending && !bPlaying) StashDraft(true);
        DropDraft();
    }
    McpQueue=FLLMcpQueue();
    Pilot=FLLPilot();
    if(!Quick.Headless())Quick=FLLQuick();
    DraftFiles.Reset();
    if (auto V = View.Pin(); V && Panel)
    {
        V->RemoveOverlayWidget(Panel.ToSharedRef());
        if (!IsEngineExitRequested() && V->GetActiveViewport() && !bPlaying)
        {
            auto& C = V->GetAssetViewportClient();
            C.SetViewLocation(OldLocation);
            C.SetViewRotation(OldRotation);
            C.SetGameView(bGameView);
            C.SetRealtime(bRealtime);
            if (auto Active = LevelView.Pin(); Active && bRestoreToolbar != Active->IsViewportToolbarVisible())
                Active->ToggleViewportToolbarVisibility();
            if (!bImmersive && V->IsImmersive()) V->MakeImmersive(false, false);
        }
    }
    Journal=FLLJournal();
    DraftSlot.Reset();
    Panel.Reset();
    Desk=FLLWorkspace();HostProblems={};DraftProblems={};
    View.Reset();
    LevelView.Reset();
    Level.Reset();
    Layer.Reset();
    Chosen.Invalidate();
    Keys.Reset();
    Notice.Reset(); NoticeTime=0.;
    Points.Reset();
    CancelGesture(); CancelStroke();
    Page=ELLPage::Build;
    bOnPlane=false;
    Mode=ELLTool::Box;
    bPressed = bPending = false;
    Base.Reset(); Live.Reset(); History.Reset();PlayRedo.Reset();SelectedCache.Reset();StartAnchor={};
}

bool FLLSession::Tick(float Delta)
{
    if (!GEditor || IsEngineExitRequested()) return true;
    if (bQA && Suite==TEXT("Harness")) CheckHarness(Delta);
    if (PausedDraft && (!PausedDraft->Host.IsValid() || !PausedDraft->Layer.IsValid())) PausedDraft.Reset();
    if (!Panel && bOpen) Open();
    if (!Panel)
    {
        if (bQA && Suite==TEXT("ReturnUE") && Stage>0) CheckQA(Delta);
        return true;
    }
    bOpen = false;
    if (!Level.IsValid() || !View.IsValid() || GEditor->GetEditorWorldContext().World() != Level.Get() ||
        Level->GetCurrentLevel() != Layer.Get()) { Close(); return true; }
    if (bReturnRequested)
    {
        bReturnRequested=false;
        ReturnToUE();
        if (!Panel) return true;
    }
    RefreshWorkspace();
    UpdateMaterials();
    // 首次布置完成后才按实际可视区域取景。待审核修改优先，绝不自动覆盖或采纳。
    if(!StartupDraft.IsEmpty() && EditSurface.IsValid() && EditSurface.Pin()->GetCachedGeometry().GetLocalSize().X>100)
    {
        const int32 Index=DraftFiles.IndexOfByPredicate([this](const FString& File){return FPaths::GetBaseFilename(File)==StartupDraft;});
        StartupDraft.Reset();
        if(Index!=INDEX_NONE && !bPending && !IsDraft() && !bPlaying && !bPressed && Points.IsEmpty())
        {
            DraftIndex=Index;RestoreDraft();
            UE_LOG(LogTemp,Display,TEXT("LiveLayout restored startup draft=%d blocks=%d"),IsDraft(),Design().Num());
        }
        else Report(TEXT("未找到指定暂存，当前关卡已保留"));
    }
    if(bStartupCourse && EditSurface.IsValid() && EditSurface.Pin()->GetCachedGeometry().GetLocalSize().X>100)
    {
        bStartupCourse=false;
        if(!bPending && !IsDraft() && !bPlaying && !bPressed && Points.IsEmpty())
        {
            OpenCourse();
            UE_LOG(LogTemp,Display,TEXT("LiveLayout DoubleLoop startup draft=%d blocks=%d stops=%d"),
                   IsDraft(),Course.Names.Num(),Course.Stops.Num());
        }
    }
    Flow.Tick();
    Codex.Tick(*this);
    Agent.Tick(*this);
    if (bPlaying) PlayChat.Tick(*this);
    McpQueue.Tick(*this);
    if (!bPlaying || bField) if(auto Surface=(bField?FieldSurface:EditSurface).Pin())Surface->UpdateFlight(Delta);
    if (bPlaying)
    {
        if(Walker.IsValid() && !bField)
        {
            const auto PreviousRecoveries=RunReport.Recoveries;
            const auto PreviousLandings=RunReport.Completed;
            RunReport.Observe(Walker.Get());
            if (PreviousRecoveries!=RunReport.Recoveries)
            {
                Course.LastTime=-1.;
                Course.GuidePoint=INDEX_NONE;
                Report(TEXT("已返回安全站位    本次未计落地    T 重跑"));
            }
            else if (Course.Active() && Course.bGuide && PreviousLandings!=RunReport.Completed && RunReport.bLastLedgeAssist)
                Report(TEXT("抓边后翻上    T 重跑本段"));
            if(Course.Active())Course.Track(Walker.Get());
        }
        else if(bField)Course.LastTime=-1.;
        if (Walker.IsValid() && bField) Draw();
        else if (Walker.IsValid()) UpdatePlay();
        else if (GEditor->PlayWorld && GEditor->PlayWorld->HasBegunPlay()) Possess(GEditor->PlayWorld);
        else if (FPlatformTime::Seconds() - RequestTime > 20 && !GEditor->PlayWorld && !GEditor->IsPlaySessionRequestQueued())
        {
            FinishPIE(false);
            Report(TEXT("试跑没有启动，请检查关卡的播放设置"));
        }
    }
    else if (!GEditor->PlayWorld)
    {
        FLLCommands::SetWorkspaceSelection(Current(),Chosen);
        Draw();
    }
    McpQueue.Draw(*this);
    Quick.Tick(*this);
    if (bQA && Suite!=TEXT("Harness")) CheckQA(Delta);
    return true;
}

void FLLSession::Report(const FString& Message)
{
    Notice = Message;
    NoticeTime = FPlatformTime::Seconds() + 3.5;
    UE_LOG(LogTemp, Display, TEXT("LiveLayout | %s"), *Message);
}

void FLLSession::Home()
{
    if (auto V = View.Pin())
    {
        Focus = FVector(150,0,Ground + 60);
        Distance = 2750.;
        if (bField && FieldCamera.IsValid()) FieldCamera->SetActorRotation(FRotator(-36,32,0));
        else ClientForTools().SetViewRotation(FRotator(-36,32,0));
        Navigate(FVector2D::ZeroVector, false, 0.);
    }
}
