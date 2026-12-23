#include "LLSession.h"
#include "Editor.h"
#include "EditorViewportClient.h"
#include "AssetEditorModeManager.h"
#include "PreviewScene.h"
#include "SEditorViewport.h"
#include "Slate/SceneViewport.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "Components/DynamicMeshComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "DrawDebugHelpers.h"
#include "Widgets/Layout/SBox.h"
#include "UObject/Package.h"

namespace
{
/** 场景先于视口创建，晚于视口销毁，编辑模式和物理场景均不与宿主共享。 */
struct FLLDraftScene
{
    FPreviewScene Space;
    TSharedPtr<FAssetEditorModeManager> Modes=MakeShared<FAssetEditorModeManager>();
    FLLDraftScene():Space(FPreviewScene::ConstructionValues()
        .SetCreatePhysicsScene(true).ShouldSimulatePhysics(false).SetTransactional(false)
        .SetLightBrightness(6.7f).SetSkyBrightness(1.3f))
    {
        Space.SetLightDirection(FRotator(-54,-31,0));
        if(Space.DirectionalLight)Space.DirectionalLight->SetForwardShadingPriority(2);
        // 没有环境贴图的预览场景也能辨认背光面的边界。
        auto Fill=[&](FRotator Facing,float Power)
        {
            auto* Lamp=NewObject<UDirectionalLightComponent>(GetTransientPackage(),NAME_None,RF_Transient);
            Lamp->SetMobility(EComponentMobility::Movable);
            Lamp->SetLightColor(FLinearColor(.8f,.89f,1.f));
            Lamp->SetIntensity(Power);
            Lamp->SetCastShadows(false);
            Lamp->SetForwardShadingPriority(0);
            Space.AddComponent(Lamp,FTransform(Facing));
        };
        Fill(FRotator(-18,105,0),1.8f);
        Fill(FRotator(24,-150,0),1.25f);
        Modes->SetPreviewScene(&Space);
    }
};

class FLLDraftClient final : private FLLDraftScene, public FEditorViewportClient
{
public:
    explicit FLLDraftClient(TWeakPtr<SEditorViewport> Owner)
        : FLLDraftScene(), FEditorViewportClient(Modes.Get(),&Space,Owner)
    {
        SetRealtime(true);
        EngineShowFlags.SetGrid(false);
        EngineShowFlags.SetSelectionOutline(false);
        SetViewMode(VMI_Lit);
        ExposureSettings.bFixed=true;
        ExposureSettings.FixedEV100=.25f;
    }
    virtual FLinearColor GetBackgroundColor() const override { return FLinearColor(.825f,.90f,.954f,1); }
};
}

/** 仅作独立渲染，输入仍由工作台画布统一接收。 */
class SLLDraftViewport final : public SEditorViewport
{
public:
    SLATE_BEGIN_ARGS(SLLDraftViewport) {} SLATE_END_ARGS()
    void Construct(const FArguments&) { SEditorViewport::Construct(SEditorViewport::FArguments()); }
    virtual TSharedRef<FEditorViewportClient> MakeEditorViewportClient() override
    {
        return MakeShared<FLLDraftClient>(SharedThis(this));
    }
};

FEditorViewportClient& FLLSession::ClientForTools() const
{
    if (IsDraft() && !bPositioning) return *DraftSurface->GetViewportClient();
    return View.Pin()->GetAssetViewportClient();
}
FViewport* FLLSession::ViewportForTools() const
{
    if (IsDraft() && !bPositioning) return DraftSurface->GetSceneViewport().Get();
    return View.Pin()->GetActiveViewport();
}

void FLLSession::BeginDraft()
{
    if (!CanEditNow() || IsDraft() || !DraftSlot || bPlaying || !View.IsValid()) return;
    auto Preview=SNew(SLLDraftViewport);
    UWorld* World=Preview->GetViewportClient()->GetPreviewScene()->GetWorld();
    if (!World || World->WorldType!=EWorldType::EditorPreview || World==Level.Get())
    {
        Report(TEXT("无法打开隔离的草案空间"));
        return;
    }
    CancelGesture();
    bSpawnBeforeDraft=bSpawnMarked;LookBeforeDraft=SpawnLook;
    PreviousAnchor=StartAnchor;StartAnchor={};
    BeforeDraftFocus=Focus; BeforeDraftSpawn=Spawn; BeforeDraftSelection=Chosen;
    BeforeDraftDistance=Distance; BeforeDraftGround=Ground;
    BeforeDraftLoc=ClientForTools().GetViewLocation();
    BeforeDraftRot=ClientForTools().GetViewRotation();
    bDraftDirty=false;
    StashFile.Reset();DiscardDeadline=0.;
    DraftMap=FLLRecords::Identity(Level.Get());
    Pilot.Custom.Reset();
    DraftSurface=Preview;
    DraftWorld=World;
    DraftSlot->SetContent(Preview);
    DraftSlot->SetVisibility(EVisibility::HitTestInvisible);
    Ground=0.; Spawn=FVector::ZeroVector;bSpawnMarked=false;SpawnLook=FRotator(-12,0,0);
    bPositionChosen=bPositioning=bOnPlane=false;
    Chosen.Invalidate();
    Desk.Left=FLLWorkspace::EDock::Tools;Desk.bRunTab=false;Desk.LastRead=0;
    Page=ELLPage::Build;
    Home(); Tool(ELLTool::Box);
    Report(TEXT("草案独立于关卡，定位并确认后才会放入"));
}

void FLLSession::FlushDraftLines()
{
    ClientForTools().Invalidate(false,false);
    if (auto* World=DraftWorld.Get())
        World->FlushLineBatchers({UWorld::ELineBatcherType::World,UWorld::ELineBatcherType::Foreground});
}

void FLLSession::UndoDraft(bool bRedo)
{
    if (!IsDraft() || bPlaying || bPositioning) return;
    auto& Src=bRedo?DraftRedo:DraftUndo;
    auto& Dst=bRedo?DraftUndo:DraftRedo;
    if (Src.IsEmpty()) {Report(TEXT("草案没有更多历史记录"));return;}
    auto Before=Design();
    FString Why;
    if (!FLLCommands::Commit(Current(),Before,Src.Last(),Why,nullptr,true)) {Report(Why);return;}
    Flow.ManualChange(Before,Src.Last());
    Dst.Add(MoveTemp(Before)); Src.Pop();
    bDraftDirty=true;DiscardDeadline=0.;
    if (!Selected()) Chosen.Invalidate();
}

void FLLSession::DropDraft()
{
    if (!DraftSurface) return;
    CancelGesture();
    DraftSlot->SetContent(SNullWidget::NullWidget);
    DraftSlot->SetVisibility(EVisibility::Collapsed);
    DraftWorld.Reset(); DraftSurface.Reset();
    McpQueue.Draft.Reset();
    Pilot.Custom.Reset();
    Course={};DraftProblems={};
    DraftUndo.Reset(); DraftRedo.Reset();
    bDraftDirty=false;DiscardDeadline=0.;StashFile.Reset();DraftMap.Reset();
    bPositioning=bPositionChosen=bOnPlane=false;
    bSpawnMarked=bSpawnBeforeDraft;SpawnLook=LookBeforeDraft;
    StartAnchor=PreviousAnchor;PreviousAnchor={};
    Ground=BeforeDraftGround; Spawn=BeforeDraftSpawn; Focus=BeforeDraftFocus;
    Distance=BeforeDraftDistance; Chosen=BeforeDraftSelection;
    if (!IsEngineExitRequested() && View.IsValid())
    {
        ClientForTools().SetViewLocation(BeforeDraftLoc);
        ClientForTools().SetViewRotation(BeforeDraftRot);
        ClientForTools().Invalidate();
    }
    Desk.Left=FLLWorkspace::EDock::Tools;Desk.bRunTab=false;Desk.LastRead=0;
    Page=ELLPage::Build;Tool(ELLTool::Pick);
    Report(TEXT("已回到宿主关卡"));
}

void FLLSession::PositionDraft()
{
    if (!IsDraft() || Busy()) return;
    if (Design().IsEmpty() && McpQueue.Draft.IsEmpty()) {Report(TEXT("请先搭建一件白盒"));return;}
    CancelGesture();
    bPositioning=!bPositioning;
    bPositionChosen=false;
    if (bPositioning)
    {
        DraftFocus=Focus; DraftDistance=Distance;
        Focus=BeforeDraftFocus; Distance=BeforeDraftDistance;
    }
    else {Focus=DraftFocus; Distance=DraftDistance;}
    DraftSlot->SetVisibility(bPositioning?EVisibility::Collapsed:EVisibility::HitTestInvisible);
    Report(bPositioning?TEXT("点击地面预览落位，按回车写入关卡"):TEXT("继续搭建草案"));
}

/** 落位只在宿主绘制轮廓，不产生碰撞或占位 Actor。 */
void FLLSession::DrawDraftPosition()
{
    if (!bPositionChosen || !Level.IsValid()) return;
    ClientForTools().Invalidate(false,false);
    for (auto& Pair:Design())
    {
        const auto& Item=Pair.Value;
        const auto& Contour=Item.Shape.Points;
        const FBox2D B(Contour);
        auto At=[&](FVector2D P,bool bTop)
        {
            const double Z=Item.Shape.bRamp?(P.Y-B.Min.Y)/FMath::Max(B.GetSize().Y,.01):1.;
            return DraftTarget+Item.Pose.TransformPosition(FVector(P,bTop?Z*Item.Shape.Height:0.));
        };
        for (int32 I=0; I<Contour.Num(); ++I)
        {
            const auto P=Contour[I], Q=Contour[(I+1)%Contour.Num()];
            for (bool T:{false,true})
                DrawDebugLine(Level.Get(),At(P,T),At(Q,T),FColor::Yellow,false,-1,1,2);
            DrawDebugLine(Level.Get(),At(P,true),At(P,false),FColor::Yellow,false,-1,1,1);
        }
    }
}

void FLLSession::CommitDraft()
{
    if (!IsDraft() || Busy() || !bPositioning || !bPositionChosen)
    {Report(TEXT("请先定位并点击一个落位点"));return;}
    const auto Before=FLLCommands::Snapshot(Level.Get());
    auto After=Before;
    for (auto& Pair:Design())
    {
        if (After.Contains(Pair.Key)) {Report(TEXT("目标已有同一身份的白盒，已停止放置"));return;}
        Pair.Value.Pose.AddToTranslation(DraftTarget);
        After.Add(Pair.Key,MoveTemp(Pair.Value));
    }
    FString Why;
    if (After.Num()!=Before.Num() && !FLLCommands::Commit(Level.Get(),Before,After,Why)) {Report(Why);return;}
    McpQueue.Promote(*this,MoveTemp(McpQueue.Draft),DraftTarget);
    auto PlacedRoute=Pilot.Custom;
    for(auto& Goal:PlacedRoute)Goal.Target+=DraftTarget;
    FollowStart(DraftWorld.Get());const auto NewAnchor=StartAnchor;
    const auto NewSpawn=Spawn+DraftTarget;
    const auto NewLook=SpawnLook; const bool Marked=bSpawnMarked;
    const auto NewSelection=Chosen;
    DropDraft();
    Pilot.Custom=MoveTemp(PlacedRoute);
    StartAnchor=NewAnchor;
    Chosen=NewSelection; Spawn=NewSpawn;SpawnLook=NewLook;bSpawnMarked=Marked;
    Focus=DraftTarget+FVector(0,0,60);
    Navigate(FVector2D::ZeroVector,false,0.);
    Report(TEXT("草案已放入，可整体撤销。按 F6 试跑"));
}

void FLLSession::CheckDraft()
{
    if (Timer<.7f || QAFrames<5) return;
    auto* Host=Level.Get();
    int32 Executors=0;
    for (TActorIterator<AActor> It(Host);It;++It)
        Executors+=It->GetClass()->GetName()==TEXT("BP_NewMapLayoutExecutor_C");
    if (Executors!=1) return TestExit(false,TEXT("expected one executor"));
    if (Stage==0)
    {
        QAPeak=Host->GetOutermost()->IsDirty()?1.:0.;
        QABaseline=Design();
        BeginDraft();
        if (!IsDraft() || !Design().IsEmpty()) return TestExit(false,TEXT("isolated blank"));
    }
    else if (Stage==1 || Stage==3)
    {
        if (Stage==1) Capture(TEXT("12-empty"));
        Pointer(FVector2D(.42,.45),0); Pointer(FVector2D(.56,.52),1); Pointer(FVector2D(.56,.52),2);
        if (!Selected() || Selected()->GetWorld()==Host || Design().Num()!=1)
            return TestExit(false,TEXT("draft draw"));
        QABlock=Chosen;
        Edit(TEXT("undo"));
        if (!Design().IsEmpty()) return TestExit(false,TEXT("draft undo"));
        Edit(TEXT("redo"));
        if (!Design().Contains(QABlock)) return TestExit(false,TEXT("draft redo"));
        Chosen=QABlock;
        auto* Block=Selected();
        auto* Mesh=Block->Mesh();
        UE_LOG(LogTemp,Display,TEXT("LLQA draft bounds %s visible=%d registered=%d render=%d hidden=%d pose=%s"),
            *Mesh->Bounds.ToString(),Mesh->IsVisible(),Mesh->IsRegistered(),Mesh->IsRenderStateCreated(),Block->IsHiddenEd(),*Block->GetActorLocation().ToString());
        FHitResult Pick;
        auto High=Block->GetActorLocation()+FVector(0,0,500);
        if(!Current()->LineTraceSingleByChannel(Pick,High,High-FVector(0,0,600),ECC_Pawn) || Pick.GetActor()!=Block)
            return TestExit(false,TEXT("draft collision after undo redo"));
    }
    else if (Stage==2)
    {
        Capture(TEXT("13-draft"));
        if (!Selected() || !Selected()->Mesh()->IsVisible()) return TestExit(false,TEXT("draft actor visibility"));
        DropDraft();
        if (IsDraft() || !FLLCommands::Changes(Design(),QABaseline).IsEmpty() ||
            Host->GetOutermost()->IsDirty()!=(QAPeak>0.))
            return TestExit(false,TEXT("host changed on cancel"));
        BeginDraft();
    }
    else if (Stage==4)
    {
        PositionDraft();
        Pointer(FVector2D(.45,.51),0);
        if (!bPositionChosen || FLLCommands::Find(Host,QABlock)) return TestExit(false,TEXT("ghost placement"));
        QAStart=Design()[QABlock].Pose.GetLocation()+DraftTarget;
    }
    else if (Stage==5)
    {
        Capture(TEXT("14-position"));
        CommitDraft();
        auto* Placed=FLLCommands::Find(Host,QABlock);
        if (IsDraft() || !Placed || !Placed->GetActorLocation().Equals(QAStart,.1)) return TestExit(false,TEXT("explicit placement"));
        Edit(TEXT("undo"));
        if (FLLCommands::Find(Host,QABlock)) return TestExit(false,TEXT("undo draft transaction"));
        return TestExit(!bQABadImage,TEXT("preview draw / separate history / cancel clean / single executor / explicit placement undo"));
    }
    ++Stage; Timer=0; QAFrames=0;
}
