#include "LLSession.h"
#include "LLPlayUI.h"
#include "Editor.h"
#include "Editor/EditorEngine.h"
#include "Engine/GameViewportClient.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/GameModeBase.h"
#include "Engine/World.h"
#include "Misc/PackageName.h"
#include "Settings/LevelEditorPlaySettings.h"
#include "PlayInEditorDataTypes.h"
#include "Misc/ConfigCacheIni.h"
#include "DrawDebugHelpers.h"
#include "Components/DynamicMeshComponent.h"
#include "Framework/Application/SlateApplication.h"
#include "Containers/Ticker.h"

void FLLSession::SetMode(int Index)
{
    auto& Flag=RunConfig.Flag(Index);
    Flag=!Flag;
    ApplySettings();
}

void FLLSession::AnchorStart(AActor* Surface)
{
    StartAnchor={};
    auto* Block=Cast<ALLBlock>(Surface);
    if(!Block || Block->Shape.IsLandscape())return;
    StartAnchor.Id=Block->Shape.Id;
    StartAnchor.Local=Block->GetActorTransform().InverseTransformPosition(Spawn);
    StartAnchor.RelativeYaw=SpawnLook.Yaw-Block->GetActorRotation().Yaw;
    StartAnchor.Height=Block->Shape.Height;
    StartAnchor.bTop=!Block->Shape.Cells && (Block->Shape.bRamp ||
        FMath::IsNearlyEqual(StartAnchor.Local.Z,StartAnchor.Height,1.));
    StartAnchor.Support=Block;
}

void FLLSession::FollowStart(UWorld* World)
{
    if(!StartAnchor.Id.IsValid() || !World)return;
    auto* Block=StartAnchor.Support.Get();
    if(!Block || Block->GetWorld()!=World || Block->Shape.Id!=StartAnchor.Id || Block->IsActorBeingDestroyed())
    {
        Block=FLLCommands::Find(World,StartAnchor.Id);
        StartAnchor.Support=Block;
        if(!Block)return;
    }
    auto Local=StartAnchor.Local;
    if(StartAnchor.bTop && StartAnchor.Height>.001)Local.Z*=Block->Shape.Height/StartAnchor.Height;
    Spawn=Block->GetActorTransform().TransformPosition(Local);
    SpawnLook.Yaw=FRotator::NormalizeAxis(StartAnchor.RelativeYaw+Block->GetActorRotation().Yaw);
}

bool FLLSession::ChooseStart(bool bAllowFallback)
{
    auto* World=Current();
    if(!World)return false;
    FollowStart(World);
    auto Probe=[&](FVector Candidate,ALLBlock* Actor)
    {
        FHitResult Floor;
        if(!World->LineTraceSingleByChannel(Floor,Candidate+FVector(0,0,35),Candidate-FVector(0,0,350),ECC_Visibility) ||
            Floor.ImpactNormal.Z<.65 || (Actor && Floor.GetActor()!=Actor))return false;
        if(World->OverlapBlockingTestByChannel(Floor.ImpactPoint+FVector(0,0,92),FQuat::Identity,ECC_Pawn,
            FCollisionShape::MakeCapsule(34,88)))return false;
        Spawn=Floor.ImpactPoint;
        AnchorStart(Floor.GetActor());
        return true;
    };
    if(Probe(Spawn,nullptr))return true;
    if(!bAllowFallback || bSpawnMarked)return false;
    auto State=Design();
    TArray<FGuid> Order;
    State.GetKeys(Order);
    Order.Sort([&](FGuid A,FGuid B)
    {
        if(A==Chosen || B==Chosen)return A==Chosen && B!=Chosen;
        return FVector::DistSquared2D(State[A].Pose.GetLocation(),Spawn)<FVector::DistSquared2D(State[B].Pose.GetLocation(),Spawn);
    });
    for(auto Id:Order)
    {
        auto* Actor=FLLCommands::Find(World,Id);
        if(!Actor)continue;
        const auto Bounds=Actor->GetComponentsBoundingBox();
        if(!Bounds.IsValid || FMath::Min(Bounds.GetSize().X,Bounds.GetSize().Y)<70.)continue;
        for(double X:{.5,.25,.75})for(double Y:{.5,.25,.75})
        {
            FVector Top=Bounds.Min+Bounds.GetSize()*FVector(X,Y,1.);
            if(Probe(Top,Actor))return true;
        }
    }
    return false;
}

void FLLSession::StartPlay()
{
    if (bPlaying || Busy() || !Level.IsValid() || !View.IsValid() || GEditor->IsPlaySessionRequestQueued()) return;
    if (bPositioning || bPressed) {Report(TEXT("请先结束绘制或返回草案"));return;}
    if (IsDraft() && !FPackageName::DoesPackageExist(TEXT("/Engine/Maps/Entry")))
    {Report(TEXT("引擎空场不可用，草案未落位"));return;}
    if (bConfirmTool) {Report(TEXT("请先确认实体预览"));return;}
    if (!Points.IsEmpty()) { Report(TEXT("请先完成轮廓，或按 Esc 取消")); return; }
    if (!ChooseStart(true))
    {
        Report(TEXT("起点下没有地面或空间不足，请用「试跑起点」点选平台顶部"));
        return;
    }
    Codex.bOpen=false;Codex.Picker=FLLCodex::EPicker::None;
    Native.CancelCompare();
    Base = FLLCommands::Snapshot(Current());
    if (!IsDraft() && Landscape.Selected)
    {
        FString Reason;
        if(!Landscape.Refresh(Level.Get(),Reason)) {Base.Reset();Report(Reason);return;}
        Base.Add(Landscape.Selected->Shape.Id,Landscape.Selected.GetValue());
    }
    Live = Base;
    History.Reset();PlayRedo.Reset();
    Keys.Reset();
    Tool(ELLTool::Pick);
    FRequestPlaySessionParams Params;
    PlaySettings.Reset(DuplicateObject<ULevelEditorPlaySettings>(GetDefault<ULevelEditorPlaySettings>(),GetTransientPackage()));
    PlaySettings->SetPlayNumberOfClients(1);
    PlaySettings->SetPlayNetMode(EPlayNetMode::PIE_Standalone);
    PlaySettings->GameGetsMouseControl = true;
    Params.EditorPlaySettings = PlaySettings.Get();
    Params.DestinationSlateViewport = View;
    if(IsDraft())
    {
        // 只复制引擎自带的空场。临时视口、宿主 Actor 和蓝图都不参加本次 PIE。
        Params.GlobalMapOverride=TEXT("/Engine/Maps/Entry.Entry");
        Params.GameModeOverride=AGameModeBase::StaticClass();
    }
    Params.StartLocation = Spawn + FVector(0,0,94);
    Params.StartRotation = SpawnLook;
    Params.bAllowOnlineSubsystem = false;
    RequestTime = FPlatformTime::Seconds();
    bPlaying = true;
    Panel->SetVisibility(EVisibility::Collapsed);
    GEditor->RequestPlaySession(Params);
}

/** 将草案参数重建到专用 PIE 世界。拒绝任何尝试对宿主或普通 PIE 播放执行此初始化的调用。 */
bool FLLSession::SeedDraft(UWorld* W)
{
    if(!IsDraft() || !bPlaying || !GEditor || !W || W!=GEditor->PlayWorld || W->WorldType!=EWorldType::PIE ||
        UWorld::RemovePIEPrefix(W->GetOutermost()->GetName())!=TEXT("/Engine/Maps/Entry") ||
        W==Level.Get() || W==DraftWorld.Get() || Base.IsEmpty() || !FLLCommands::Snapshot(W).IsEmpty())return false;
    FActorSpawnParameters Params;
    Params.ObjectFlags=RF_Transient;
    Params.SpawnCollisionHandlingOverride=ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
    for(auto& Pair:Base)
    {
        if(Pair.Value.Shape.IsLandscape())return false;
        auto* Block=W->SpawnActor<ALLBlock>(ALLBlock::StaticClass(),Pair.Value.Pose,Params);
        if(!Block || !Block->ApplyShape(Pair.Value.Shape))return false;
    }
    return FLLCommands::Changes(Base,FLLCommands::Snapshot(W)).IsEmpty();
}

void FLLSession::Possess(UWorld* W)
{
    auto* PC = W->GetFirstPlayerController();
    if (!PC || !PC->IsLocalController() || !W->GetGameViewport())
    {
        if (FPlatformTime::Seconds() - RequestTime > 20.) { Report(TEXT("找不到本地玩家")); GEditor->RequestEndPlayMap(); }
        return;
    }
    FActorSpawnParameters Params;
    Params.ObjectFlags = RF_Transient;
    Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
    UClass* SelectedClass=RunnerClass.IsNull()?ALLPlayCharacter::StaticClass():RunnerClass.TryLoadClass<ALLPlayCharacter>();
    if (!SelectedClass || SelectedClass->HasAnyClassFlags(CLASS_Abstract|CLASS_Deprecated))
    {
        Report(TEXT("当前角色不可用，请在跑图设置中选择兼容的角色"));
        GEditor->RequestEndPlayMap();return;
    }
    FString Error;
    if(IsDraft() && !SeedDraft(W))
    {
        UE_LOG(LogTemp,Warning,TEXT("LiveLayout draft world rejected %s"),*W->GetOutermost()->GetName());
        Report(TEXT("无法还原独立试跑空间，已保留草案"));GEditor->RequestEndPlayMap();return;
    }
    if (!IsDraft() && !Landscape.Install(W,Error)) {Report(Error); GEditor->RequestEndPlayMap();return;}
    PlayLight.Apply(W,LightMode);
    const auto Entry=Pilot.bActive?Pilot.Entry:Spawn;
    const auto Heading=Pilot.bActive?Pilot.Heading:SpawnLook;
    auto* Pawn = W->SpawnActor<ALLPlayCharacter>(SelectedClass,Entry+FVector(0,0,94),FRotator(0,Heading.Yaw,0),Params);
    if (!Pawn) { GEditor->RequestEndPlayMap(); return; }
    if (APawn* Old = PC->GetPawn())
    {
        Old->SetActorEnableCollision(false);
        Old->SetActorHiddenInGame(true);
        Old->DisableInput(PC);
    }
    PC->Possess(Pawn);
    PC->SetViewTarget(Pawn);
    PC->SetControlRotation(Heading);
    PC->SetInputMode(FInputModeGameOnly());
    PC->bShowMouseCursor = false;
    Walker = Pawn;
    Pawn->SetWalkingInput(true);
    Pawn->ConfigureRun(RunConfig);
    Pawn->ConfigureCamera(Lens);
    Course.ResetGuide();
    RunReport.Open(Level.Get(),Live);
    RunReport.Report->SetBoolField(TEXT("draft"),IsDraft());
    Issues().Save(RunReport.Report.ToSharedRef());
    // 首帧已允许输入时也要留下动作起点，避免一进入就起跳的尝试只记到落地。
    RunReport.Observe(Pawn);
    PlayPanel = LLPlayUI(W->GetGameViewport(),EditSurface,Hud());
    PlayPanel->SetVisibility(EVisibility::HitTestInvisible);
    W->GetGameViewport()->AddViewportWidgetContent(PlayPanel.ToSharedRef(), 200);
    NoticeTime = 0.;
    UE_LOG(LogTemp, Display, TEXT("LiveLayout play ALS=%d count=%d"), Pawn->HasALS(), FLLCommands::Snapshot(W).Num());
}

void FLLSession::UpdatePlay()
{
    if (!Walker.IsValid() || PlayChat.Open() || (bQA && !UsesQAController() && !Pilot.bActive)) return;
    auto* PC = Cast<APlayerController>(Walker->GetController());
    if (!PC || !Current() || PC->GetWorld() != GEditor->PlayWorld) return;
    auto Down = [PC](const FKey& K){ return PC->IsInputKeyDown(K); };
    auto Press = [&](const FKey& K)
    {
        const bool Held = Keys.Contains(K);
        if (Down(K)) { Keys.Add(K); return !Held; }
        Keys.Remove(K);
        return PC->WasInputKeyJustPressed(K) && !Held;
    };
    float X=0,Y=0;
    PC->GetInputMouseDelta(X,Y);
    if (X || Y)
    {
        auto Rot = PC->GetControlRotation().GetNormalized();
        Rot.Yaw += X*.22f;
        Rot.Pitch = FMath::Clamp(Rot.Pitch + Y*.22f,-80.,75.);
        PC->SetControlRotation(Rot);
    }
    if (Press(EKeys::F6) || Press(EKeys::Escape)) { GEditor->RequestEndPlayMap(); return; }
    if(Press(EKeys::F7)){Pilot.Toggle(*this);return;}
    if(Press(EKeys::I))
    {
        ChooseMaterial((MaterialStage+1)%3);
        const TCHAR* Names[]={TEXT("白盒"),TEXT("尺寸网格"),TEXT("分类分色")};
        Report(MaterialStage?FString::Printf(TEXT("%s    主格 %d cm    小格 %d cm"),Names[MaterialStage],MajorCm,MajorCm/5):FString(Names[0]));
    }
    if(Pilot.bActive)
    {
        if(Down(EKeys::W) || Down(EKeys::S) || Down(EKeys::A) || Down(EKeys::D) || Down(EKeys::SpaceBar) ||
           Down(EKeys::Enter) || Down(EKeys::Tab) || Down(EKeys::Slash) || Down(EKeys::LeftControl))
            Pilot.Stop(*this,TEXT("stopped"),TEXT("已交还手动控制"));
        else {Pilot.Tick(*this);return;}
    }
    if (Press(EKeys::F3))PlayChat.bPinned=!PlayChat.bPinned;
    if (Press(EKeys::BackSpace))
    {
        auto* Pending=PlayChat.Planner.Viewed(*this);
        if(PlayChat.Waiting() || (Pending && !Pending->Final()))PlayChat.Cancel(*this);
    }
    if (Press(EKeys::Enter) || Press(EKeys::Slash))
    {
        const auto* Pending=PlayChat.Planner.Viewed(*this);
        if((Down(EKeys::LeftControl) || Down(EKeys::RightControl)) && Pending && !Pending->bDestructive &&
           Pending->State==LLFlow::EState::Preview)PlayChat.Approve(*this);
        else PlayChat.Show(*this);
        return;
    }
    if (Press(EKeys::Tab)) { FieldEdit(); return; }
    if (Press(EKeys::T)) { RestartRun(); return; }
    const bool bToggleGuide=Press(EKeys::M) && Course.Active();
    const bool bNextLine=Press(EKeys::N) && Course.SelectedRoute();
    if (bToggleGuide)Course.bGuide=!Course.bGuide;
    if (bNextLine)
    {
        const auto& Route=Course.Routes[(Course.RouteIndex+1)%Course.Routes.Num()];
        if(Course.UseRoute(Route.Name))Report(Route.Name+TEXT("    保持当前位置"));
    }
    if (bToggleGuide || bNextLine)RefreshDraftNotes();
    if (Press(EKeys::V)) FlipCamera(false);
    if (Press(EKeys::B)) FlipCamera(true);
    if (Press(EKeys::H)) Walker->ToggleCrouch();
    if (Press(EKeys::G)) Walker->StartRoll();
    if (Press(EKeys::P)) MarkStart();
    if (Press(EKeys::K)) NoteProblem();
    if (Press(EKeys::One)) SetMode(0);
    if (Press(EKeys::Two)) SetMode(1);
    if (Press(EKeys::Three)) SetMode(2);
    Walker->Drive(Down(EKeys::W)-Down(EKeys::S),Down(EKeys::D)-Down(EKeys::A), Press(EKeys::SpaceBar), Down(EKeys::LeftControl));

    FVector Start;
    FRotator Aim;
    PC->GetPlayerViewPoint(Start,Aim);
    FHitResult Hit;
    FCollisionQueryParams Query(SCENE_QUERY_STAT(LLPlayAim),true,Walker.Get());
    Current()->LineTraceSingleByChannel(Hit,Start,Start+Aim.Vector()*6000.,ECC_Visibility,Query);
    auto* Target = Cast<ALLBlock>(Hit.GetActor());
    Chosen = Target ? Target->Shape.Id : FGuid();
    const auto* Review=PlayChat.Planner.Viewed(*this);
    if (Target && !(Review && !Review->Final()) && !PlayChat.Planner.Waiting())
    {
        auto Bounds = Target->Mesh()->Bounds.GetBox();
        DrawDebugBox(Current(),Bounds.GetCenter(),Bounds.GetExtent(),FColor(250,177,32),false,-1,0,1.3f);
    }
    if (Press(EKeys::Z)) Edit(TEXT("undo"));
    if (Press(EKeys::E)) Edit(TEXT("up"));
    if (Press(EKeys::Q)) Edit(TEXT("down"));
    if (Press(EKeys::X)) Edit(TEXT("delete"));
    if (Press(EKeys::C)) Edit(TEXT("wide"));
    if (Press(EKeys::F)) Edit(TEXT("narrow"));
    if (Press(EKeys::R))
    {
        if (!Hit.bBlockingHit || Hit.ImpactNormal.Z < .65) { Report(TEXT("请将准星对准地面或平台顶面")); return; }
        auto NewItem = Box(Snap(Hit.ImpactPoint),200,200,Height);
        auto Next = Live;
        Next.Add(NewItem.Shape.Id,NewItem);
        if (Change(MoveTemp(Next),NewItem.Shape.Id)) Report(TEXT("已放置平台"));
    }
}

void FLLSession::FinishPIE(bool)
{
    if (!bPlaying) return;
    if(Pilot.bActive)Pilot.Stop(*this,TEXT("stopped"),TEXT("试跑结束"));
    PlayChat.Hide(*this,true);
    if (bField)
    {
        Focus = SavedFocus;
        Distance = SavedDistance;
        FieldPanel.Reset();
        bField = false;
        bPressed = false;
        Points.Reset();
        Mode = ELLTool::Pick;
    }
    if (Walker.IsValid() && Walker->GetWorld() && Walker->GetWorld()->GetGameViewport() && PlayPanel)
        Walker->GetWorld()->GetGameViewport()->RemoveViewportWidgetContent(PlayPanel.ToSharedRef());
    PlayLight.Clear();
    RunReport.Finish();
    PlayPanel.Reset();
    PlaySettings.Reset();
    Walker.Reset();
    History.Reset();PlayRedo.Reset();
    Keys.Reset();
    if (bLocalRun) {bLocalRun=false;LoadUserSettings();}
    bPlaying = false;
    Desk.Popup=FLLWorkspace::EPopup::None;Desk.LastRead=0;
    bPending = !FLLCommands::Changes(Base,Live).IsEmpty();
    McpQueue.EndTrial(*this,true);
    if (Panel) Panel->SetVisibility(EVisibility::SelfHitTestInvisible);
    // UE 在 EndPIE 回调之后还会重置视口焦点，下一帧再接回白盒快捷键。
    if(Panel && !Quick.Headless())
        FTSTicker::GetCoreTicker().AddTicker(FTickerDelegate::CreateLambda([Surface=EditSurface](float)
        {
            auto Canvas=Surface.Pin();
            if(Canvas && GEditor && !GEditor->PlayWorld && FSlateApplication::IsInitialized() &&
                !FSlateApplication::Get().GetActiveModalWindow().IsValid())
                FSlateApplication::Get().SetKeyboardFocus(Canvas,EFocusCause::SetDirectly);
            return false;
        }));
    if (!bPending) { Base.Reset(); Live.Reset(); Journal.Resolve(); }
    else if (!PersistPlay(Base,Live)) Report(TEXT("恢复记录未能写入磁盘，请先在当前窗口处理"));
    NoticeTime = 0.;
}

void FLLSession::Accept(bool bKeep)
{
    Review(true,bKeep,false);
}

void FLLSession::SavePlay(const FLLState& Previous)
{
    RunReport.Changed(Live);
    Journal.Link(FLLCommands::Changes(Previous,Live));
    if(!PersistPlay(Base,Live))Report(TEXT("未能记录本局改动，请勿关闭工作区"));
}

bool FLLSession::PersistPlay(const FLLState& Previous,const FLLState& Next)
{
    if(IsDraft())
    {
        if(!Journal.Draft || !bPlaying)Journal.Draft=FLLCommands::Snapshot(DraftWorld.Get());
        FollowStart(DraftWorld.Get());
        Journal.DraftSpawn=Spawn;Journal.DraftLook=SpawnLook;Journal.bDraftMarked=bSpawnMarked;
        Journal.DraftNotes=MakeShared<FJsonObject>();
        WriteDraftNotes(Journal.DraftNotes.ToSharedRef());
    }
    return Journal.Save(Level.Get(),Previous,Next);
}

void FLLSession::RefreshDraftNotes()
{
    // 没有待复核的现场改动时不创建会话。普通关卡的卡点与草案始终分开。
    if(IsDraft() && (bPlaying || bPending) && Journal.Draft && !Journal.File.IsEmpty() &&
        !PersistPlay(Base,Live))Report(TEXT("未能更新草案的卡点和路线记录，请先在当前窗口处理"));
}

void FLLSession::OpenReview()
{
    FString Issue;
    if(IsDraft() || bPlaying)return;
    if (Journal.Restore(Level.Get(),Base,Live,Issue))
    {
        if(Journal.Draft)
        {
            BeginDraft();
            if(!IsDraft() || (!Journal.Draft->IsEmpty() && !FLLCommands::Commit(DraftWorld.Get(),{},Journal.Draft.GetValue(),Issue)))
            {
                Journal=FLLJournal();Base.Reset();Live.Reset();
                Report(TEXT("未能重建临时草案，恢复文件已保留"));return;
            }
            Spawn=Journal.DraftSpawn;SpawnLook=Journal.DraftLook;bSpawnMarked=Journal.bDraftMarked;
            bDraftDirty=true;
            ChooseStart(false);
            Action(EKeys::F,false);
            if(Journal.DraftNotes)ReadDraftNotes(Journal.DraftNotes.ToSharedRef());
        }
        bPending=true;
        Report(TEXT("找回未处理的现场修改，请核对后决定是否采纳"));
    }
    else if(!Issue.IsEmpty())Report(Issue);
}

void FLLSession::ReviewStep(int Direction)
{
    const auto Count=FLLCommands::Changes(Base,Live).Num();
    Journal.Row=Count ? (Journal.Row+Direction+Count)%Count : 0;
}

FString FLLSession::ReviewDetail() const
{
    if (!bPending || !Level.IsValid()) return FString();
    auto ItemIds=FLLCommands::Changes(Base,Live);
    if(ItemIds.IsEmpty())return FString();
    ItemIds.Sort();
    const int I=FMath::Clamp(Journal.Row,0,ItemIds.Num()-1);
    const auto Key=ItemIds[I];
    auto* A=FLLCommands::Find(Current(),Key);
    FLLItem CurrentItem;
    if(A)CurrentItem={A->Shape,A->GetActorTransform()};
    const auto* Prev=Base.Find(Key);
    if(Prev && Prev->Shape.IsLandscape() && Live.Contains(Key))
        return FString::Printf(TEXT("%d / %d    %s"),I+1,ItemIds.Num(),*FLLLandscape::Describe(*Prev,Live[Key]));
    const bool Changed=(A!=nullptr)!=(Prev!=nullptr) || (A && Prev && !CurrentItem.Same(*Prev));
    const auto* Next=Live.Find(Key);
    const FString* Name=Course.Names.Find(Key);
    FString Summary=Name?*Name+TEXT("  ·  "):FString();
    Summary+=FLLJournal::DescribeChange(Prev,Next);
    // 只关联被 K 射线命中的白盒。脚下记录没有稳定命中对象，不按位置猜测。
    const auto& Board=IsDraft()?DraftProblems:HostProblems;
    const FString Id=Key.ToString();
    int32 Related=0,First=INDEX_NONE;
    for(int32 N=0;N<Board.Items.Num();++N)
    {
        const auto Row=Board.Items[N]->AsObject();
        if(!Row || LLFlow::String(Row.ToSharedRef(),TEXT("block"))!=Id)continue;
        if(!Related || N==Board.Index)First=N;
        ++Related;
    }
    if(Related)Summary+=FString::Printf(TEXT("  ·  卡点 %02d"),First+1);
    if(Related>1)Summary+=FString::Printf(TEXT(" 等 %d 处"),Related);
    return FString::Printf(TEXT("%s\n%s    %d / %d    %s    联动 %d 件    %s\n\n基线    %s\n编辑    %s\n现场    %s"),
        *Summary,Journal.bRestored?TEXT("恢复记录"):TEXT("本局"),I+1,ItemIds.Num(),*Id.Left(8),Journal.Group(Base,Live).Num(),
        Changed?TEXT("编辑版已变化"):TEXT("基线一致"),*FLLJournal::Describe(Prev),
        *FLLJournal::Describe(A?&CurrentItem:nullptr),*FLLJournal::Describe(Next));
}

void FLLSession::Review(bool bAll,bool bApply,bool bRebase)
{
    if (!bPending || !Level.IsValid() || GEditor->PlayWorld || Level->GetCurrentLevel()!=Layer.Get()) return;
    FString Error;
    const auto ItemIds=bAll?FLLCommands::Changes(Base,Live):Journal.Group(Base,Live);
    const auto Now=FLLCommands::Snapshot(Current());
    FLLState Next;
    bool bNative=false;
    if (bApply) for(auto Key:ItemIds)
        if (Base.Contains(Key) && Base[Key].Shape.IsLandscape())
        {
            if(IsDraft() || ItemIds.Num()!=1 || !Live.Contains(Key) || bRebase)
            {Report(TEXT("地形必须单独采纳，请切到地形并选择「采纳这组现场版」"));return;}
            if(!FLLLandscape::Write(Level.Get(),Base[Key],Live[Key],Error)) {Report(Error);return;}
            if(Landscape.Selected)Landscape.Selected=Live[Key];
            bNative=true;
        }
    if (bApply && !bNative)
    {
        if (!FLLJournal::Plan(ItemIds,Base,Live,Now,Next,Error,bRebase)) {Report(Error);return;}
        if (!FLLCommands::Changes(Now,Next).IsEmpty())
        {
            if(!FLLCommands::Commit(Current(),Now,Next,Error)){Report(Error);return;}
            if(IsDraft())
            {
                if(DraftUndo.Num()>=64)DraftUndo.RemoveAt(0);
                DraftUndo.Add(Now);DraftRedo.Reset();bDraftDirty=true;DiscardDeadline=0.;
            }
        }
        if (!FLLCommands::Changes(Next,FLLCommands::Snapshot(Current())).IsEmpty())
        { Report(TEXT("场景读回结果不一致，保留恢复记录"));return; }
    }
    FLLState RemainingBase=Base, RemainingLive=Live;
    for(auto Key:ItemIds){RemainingBase.Remove(Key);RemainingLive.Remove(Key);}
    if (!PersistPlay(RemainingBase,RemainingLive)) {Report(TEXT("未能更新恢复记录，请核对目录的写权限"));return;}
    Base=MoveTemp(RemainingBase);Live=MoveTemp(RemainingLive);
    FLLRecords::Append(Level.Get(),bApply?TEXT("accepted"):TEXT("discarded"),FString::FromInt(ItemIds.Num()));
    Journal.Row=0;
    bPending=!FLLCommands::Changes(Base,Live).IsEmpty();
    McpQueue.EndTrial(*this,bApply);
    if (!bPending) { Base.Reset(); Live.Reset(); }
    Report(!bApply?TEXT("已保留编辑版"):IsDraft()?TEXT("已采纳到草案，可撤销。宿主关卡未变"):TEXT("已采纳到当前关卡 · 可撤销，保存后写入地图"));
    if (!bPending) OpenReview();
}
