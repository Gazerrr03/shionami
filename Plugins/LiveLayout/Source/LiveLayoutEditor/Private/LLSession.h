#pragma once

#include "CoreMinimal.h"
#include "LLCommands.h"
#include "LLModel.h"
#include "LLWorkspace.h"
#include "LLCourse.h"
#include "LLIssues.h"
#include "LLJournal.h"
#include "LLRunReport.h"
#include "LLWorkflow.h"
#include "LLAgent.h"
#include "LLCodex.h"
#include "LLQuick.h"
#include "LLPlayChat.h"
#include "LLMcpRoute.h"
#include "LLNative.h"
#include "LLLandscape.h"
#include "LLLighting.h"
#include "LLPlayCharacter.h"
#include "IAssetViewport.h"
#include "Widgets/SLeafWidget.h"

enum class ELLTool : uint8 { Pick, Box, Wall, Path, Ramp, Door, Cut, Spawn, Plane, Vertex, Edge, Stamp, Boolean, Terrain, Sculpt, Pull, Landscape };
enum class ELLPage : uint8 { Build, Model, Terrain, Play, Assistant, Finish };

/** 每次只绑定一个场景和一个视口，试玩差异不持有 PIE 世界的对象。 */
class FLLSession
{
public:
    void Startup();
    void Shutdown();
    void Open();
    void Close();
    /** 仅处理用户主动返回 UE 的请求，和切图、退出引擎分开。 */
    void ReturnToUE();
    bool bReturnRequested=false;
    bool Tick(float Delta);
    bool IsOpen() const { return Panel.IsValid(); }
    void FinishPIE(bool);
    void MakeMenu();
    void Home();
    void FrameBounds(const FBox& Bounds);
    void Sample();
    void OpenCourse();
    void CourseOverview();
    void FitCourseToViewport(FIntPoint Pixels);
    bool SelectStop(int32 Delta,bool bSetSpawn);
    void RestoreCourse(int32 Index);
    TSharedRef<SWidget> CourseTools();
    void CheckCourse();
    void CheckCourseTools();
    /** 三次独立启动，检查未决修改与路线、卡点共同恢复。 */
    void CheckCourseRecovery();
    /** 右环同局对照起跳提前、减速和移走落台。 */
    void CheckTakeoff();
    // 专用快捷方式只在首次打开时请求示例，不影响工具菜单重入或正常启动。
    bool bStartupCourse=false;
    FLLCourse Course;
    FLLCourseQA CourseQA;
    FLLIssueList HostProblems,DraftProblems;
    FLLIssueList& Issues(){return IsDraft()?DraftProblems:HostProblems;}
    void NoteProblem();
    void FocusProblem(int32 Shift);
    TSharedRef<SWidget> ProblemTools();
    void Edit(const FString& Command);
    void Tool(ELLTool Kind);
    void Action(FKey Key, bool Ctrl);
    void Pointer(const FVector2D& UV, int Phase);
    void Navigate(FVector2D Delta, bool Rotate, double Wheel);
    void Draw();
    void DrawModel();
    void SetPage(ELLPage Next);
    void TopView();
    void CancelGesture();
    void ModelPointer(const FVector& Start,const FVector& Direction,const FHitResult& Hit,int Phase,FVector2D UV);
    void Stamp();
    void Combine(ALLBlock* ToolActor);
    bool ConfirmStroke();
    void CancelStroke();
    TSharedRef<SWidget> ModelTools(bool Terrain);
    TSharedRef<SWidget> PageBox(ELLPage PageId,TSharedRef<SWidget> Content);
    TSharedRef<SWidget> NumberControl(FString Caption, TFunction<double()> Read,TFunction<void(double)> Write,double Low,double High);
    FLLState Design() const;
    /** 空白草案在独立 EditorPreview 世界中建造，只有显式落位会生成正式关卡 Actor。 */
    void BeginDraft();
    void DropDraft();
    /** 主动暂存为本机草案，同一工程和地图下才提供取回入口。 */
    void StashDraft(bool bClosing=false);
    bool WriteDraftSnapshot(const FLLState& State);
    bool PauseDraft();
    void ResumeDraft();
    void RestoreDraft();
    /** 本机草案与待复核的现场修改共用路线、分段与卡点记录。 */
    void WriteDraftNotes(const TSharedRef<FJsonObject>& Data);
    void ReadDraftNotes(const TSharedRef<FJsonObject>& Data);
    /** 改动现场几何之后新增的卡点也要写入本轮恢复文件。 */
    void RefreshDraftNotes();
    void AskDropDraft();
    void ListDrafts();
    FString DraftListLabel() const;
    void CheckStash();
    bool SaveStart();
    void RestoreStart();
    TArray<FString> DraftFiles,DraftDates;
    FString StashFile,DraftMap;
    double DiscardDeadline=0.;
    int32 DraftIndex=0;
    bool bDraftDirty=false;
    /** 暂离时释放预览世界。重入同一关卡才恢复这些值，不持有预览 Actor 或视口。 */
    struct FPausedDraft
    {
        TWeakObjectPtr<UWorld> Host;
        TWeakObjectPtr<ULevel> Layer;
        FString Map,File;
        FLLState Blocks;
        TArray<FLLState> Undo,Redo;
        TSharedPtr<FJsonObject> Start;
        FLLCourse Course;
        FLLIssueList Problems;
        FLLWorkspace Desk;
        FGuid Chosen;
        FVector Eye,Focus;
        FRotator Look;
        double Distance;
        ELLPage Page;
        ELLTool Tool;
        FTransform Plane;
        bool bOnPlane;
    };
    TUniquePtr<FPausedDraft> PausedDraft;
    void PositionDraft();
    void CommitDraft();
    void DrawDraftPosition();
    void UndoDraft(bool bRedo);
    void FlushDraftLines();
    void CheckDraft();
    bool IsDraft() const {return DraftWorld.IsValid();}
    FEditorViewportClient& ClientForTools() const;
    FViewport* ViewportForTools() const;
    TSharedPtr<class SBox> DraftSlot;
    TSharedPtr<class SLLDraftViewport> DraftSurface;
    TWeakObjectPtr<UWorld> DraftWorld;
    TArray<FLLState> DraftUndo,DraftRedo;
    bool bPositioning=false, bPositionChosen=false;
    FVector DraftTarget=FVector::ZeroVector,BeforeDraftFocus,BeforeDraftSpawn;
    FGuid BeforeDraftSelection;
    double BeforeDraftDistance=0.,BeforeDraftGround=0., DraftDistance=0.;
    FVector DraftFocus=FVector::ZeroVector;
    FRotator BeforeDraftRot=FRotator::ZeroRotator;
    FVector BeforeDraftLoc=FVector::ZeroVector;
    FTransform WorkingPlane() const;
    FVector PathPoint(FVector2D P) const;
    FLLItem DragItem() const;
    bool ProjectCursor(const FVector& Start, const FVector& Direction);
    void UpdateSketch(const FVector& Start,const FVector& Direction,FVector2D UV);
    void UpdateBrush(const FHitResult& Hit, int Phase);
    void ChooseTerrainBrush(ELLBrush Kind);
    void UndoModifier();
    FString ModelHint() const;
    bool CanEditNow() const {return !Busy() && (!bPlaying || bField);}
    ELLPage Page=ELLPage::Build;
    ELLSolid SolidOp=ELLSolid::Remove;
    ELLBrush BrushMode=ELLBrush::Raise;
    FTransform Plane=FTransform::Identity,GestureFrame=FTransform::Identity;
    FVector2D GestureUV=FVector2D::ZeroVector;
    bool bOnPlane=false, bThrough=true, bStrokeValid=false, bBrushHover=false;
    int32 PointIndex=0,TerrainCells=16;
    double BrushRadius=185., BrushPower=30., BrushZ=0., SliceTilt=0., ToolDepth=75.;
    FLLState StrokeBefore, StrokePreview;
    TArray<FVector> StrokeEdges;
    FString StrokeIssue;
    FGuid StrokeSubject;
    FVector BrushAt=FVector::ZeroVector, LastSample=FVector::ZeroVector;
    TOptional<FLLItem> DragStart;
    /** 布尔工具以单独的预览确认，两件合并始终为一个事务。 */
    bool bConfirmTool=false;
    /** 仅在没有明确标记且起点无效时，尝试在最近平台顶部寻找净空。 */
    bool ChooseStart(bool bAllowFallback);
    /** 起点跟随选定的白盒移动，存储局部位置和相对朝向，不往关卡添加 PlayerStart。 */
    struct FStartAnchor
    {
        FGuid Id;
        FVector Local=FVector::ZeroVector;
        double RelativeYaw=0.,Height=0.;
        bool bTop=false;
        TWeakObjectPtr<ALLBlock> Support;
    };
    FStartAnchor StartAnchor,PreviousAnchor;
    void AnchorStart(AActor* Surface);
    void FollowStart(UWorld* World);
    mutable TWeakObjectPtr<ALLBlock> SelectedCache;
    bool bSpawnMarked=false,bSpawnBeforeDraft=false;
    FRotator LookBeforeDraft=FRotator::ZeroRotator;
    void StartPlay();
    void Possess(UWorld* W);
    void UpdatePlay();
    /** 区分通过角色控制器输入的验收步骤与直接提供方向的试跑步骤。 */
    bool UsesQAController() const;
    void FieldEdit();
    void RestartRun();
    void Preset(int Index);
    void PreparePlayWorld(const struct FActorsInitializedParams& Args);
    void Accept(bool bKeep);
    void Review(bool bAll, bool bApply,bool bRebase);
    void SavePlay(const FLLState& Previous);
    bool PersistPlay(const FLLState& Previous,const FLLState& Next);
    bool SeedDraft(UWorld* W);
    void OpenReview();
    void ReviewStep(int Direction);
    FString ReviewDetail() const;
    FLLJournal Journal;
    void SetMode(int Index);
    void Report(const FString& Message);
    void CheckQA(float Delta);
    void CheckModel();
    void CheckSessions();
    void TestExit(bool Passed, const FString& Detail);
    FString Suite;
    void Capture(const FString& File);
    // 视口和界面分层。输入投影始终使用完整画布，折叠侧栏只调整控件布局。
    FLLWorkspace Desk;
    void RefreshWorkspace();
    void FocusCanvas();
    void Popup(FLLWorkspace::EPopup Next);
    void PerspectiveView();
    FRotator ViewAngle() const;
    FString LevelTitle() const;
    FString ToolTitle() const;
    FString DraftStatus() const;
    FString CountText() const;
    void SelectEntry(int32 Row);
    TSharedRef<SWidget> TopBar();
    TSharedRef<SWidget> BottomBar();
    TSharedRef<SWidget> Sidebar(bool Right);
    TSharedRef<SWidget> SceneList();
    TSharedRef<SWidget> BuildTools();
    TSharedRef<SWidget> DraftTools();
    TSharedRef<SWidget> Inspector();
    TSharedRef<SWidget> QuickRun();
    TSharedRef<SWidget> WorkView();
    TSharedRef<SWidget> DrawBar();
    TSharedRef<SWidget> ViewBar();
    TSharedRef<SWidget> Breadcrumb();
    TSharedRef<SWidget> Popups();
    TSharedRef<SWidget> ReviewDialog();
    TSharedRef<SWidget> Layout();
    TSharedRef<SWidget> Hud();
    FString Status() const;
    FString Selection() const;
    FString PlayStatus() const;
    FLLItem Box(FVector Bottom, double X, double Y, double Z, bool bSlope = false, bool bHole = false) const;
    bool Change(FLLState Next, FGuid NextId, bool bLocalProtectionChange=false);
    void BuildOutline();
    bool Trace(FVector2D UV, FVector& Start, FVector& Dir, FHitResult& Hit) const;
    FVector Snap(FVector V) const;
    ALLBlock* Selected() const;
    UWorld* Current() const;
    bool Busy() const;

    TWeakPtr<IAssetViewport> View;
    TWeakPtr<class SLevelViewport> LevelView;
    bool bRestoreToolbar = false;
    bool bGridVisible = true;
    /** 材质视图只替换视口渲染，不改白盒参数、碰撞或美术材质。 */
    int32 MaterialStage=0,MajorCm=100;
    TSharedPtr<struct FLLMaterialView> Materials;
    void UpdateMaterials();
    void ChooseMaterial(int32 StageIndex,int32 Spacing=0);
    TSharedRef<SWidget> MaterialBar();
    TSharedPtr<SWidget> Panel;
    TSharedPtr<SWidget> PlayPanel;
    TSharedPtr<SWidget> FieldPanel;
    TWeakObjectPtr<class ACameraActor> FieldCamera;
    TWeakPtr<class SLLCanvas> EditSurface, FieldSurface;
    /** 仅用于读取编辑画布上浮动控件的实际布局，避免标注重叠。 */
    TWeakPtr<SWidget> EditOverlays;
    FVector SavedFocus;
    FRotator SavedLook;
    double SavedDistance = 0.;
    bool bField = false;
    TWeakObjectPtr<UWorld> Level;
    TWeakObjectPtr<ULevel> Layer;
    TWeakObjectPtr<ALLPlayCharacter> Walker;
    TStrongObjectPtr<class ULevelEditorPlaySettings> PlaySettings;
    FTSTicker::FDelegateHandle Ticker;
    FDelegateHandle EndHandle, WorldHandle;
    IConsoleObject* Console = nullptr;
    bool bOpen = false, bImmersive = false, bRealtime = false, bGameView = false;
    bool bPlaying = false, bPending = false, bPressed = false, bMoved = false;
    FLLWorkflow Flow;
    FLLMcpQueue McpQueue;
    FLLCodex Codex;
    FLLQuick Quick;
    FLLPilot Pilot;
    FString StartupDraft;
    void CheckCodexRoute();
    FLLAgent Agent;
    FLLPlayChat PlayChat;
    void CheckPlayChat();
    FLLNative Native;
    FLLLandscape Landscape;
    FLLLighting EditorLight,PlayLight;
    int32 LightMode=0;
    FDelegateHandle CleanupHandle;
    void CheckTerrain();
    void CheckJourney();
    void CheckDraftRun();
    void CheckInteraction();
    /** 通过 Slate 文件菜单退出，跨原生视口检查焦点、重入和暂存。 */
    void CheckReturnUE(TFunctionRef<bool(const TCHAR*)> Click);
    void CheckPerformance();
    double QAOpened=0.;
    void CheckHarness(float Delta);
    bool bNativeStroke=false;
    void CheckPublish();
    TSharedRef<SWidget> FinishTools();
    void CheckAssistant();
    void CheckTasks();
    void CheckMCP();
    TSharedRef<SWidget> AssistantTools();
    FLLRunReport RunReport;
    void CheckToSelection(bool bJump);
    FLLProfile RunConfig;
    TWeakObjectPtr<ALLBlock> QAReference;
    TWeakObjectPtr<ALLPlayCharacter> QARunner;
    FLLCamera Lens;
    FSoftClassPath RunnerClass;
    FRotator SpawnLook=FRotator(-12,0,0);
    bool bLocalRun=false;
    void LoadUserSettings();
    void ApplySettings(bool bCamera=false);
    void SavePreset(bool bLoad,bool bProject=false);
    void FlipCamera(bool bShoulder);
    void MarkStart();
    FString ModeSummary() const;
    FLLProfile EffectiveRun() const;
    TSharedRef<SWidget> RunTools();
    void CheckProfile();
    void CheckRoute();
    void CheckAdvanced();
    FVector OldLocation, Focus = FVector::ZeroVector, Anchor = FVector::ZeroVector;
    FVector Cursor = FVector::ZeroVector, Spawn = FVector::ZeroVector;
    FRotator OldRotation;
    double Distance = 2400., Ground = 0., Grid = 25., Height = 150., NoticeTime = 0.;
    FGuid Chosen;
    FTransform DragPose;
    TArray<FVector2D> Points;
    struct FGuide { FVector2D A,B; FColor Color; float Width; };
    TArray<FGuide> Guides;
    struct FPlanMarker {FVector2D UV;int Step;FColor Color;bool bStop=false;};
    TArray<FPlanMarker> PlanMarkers;
    TOptional<FVector2D> StartLabel;
    TOptional<FVector2D> DragLabel;
    FString DragInfo;
    FVector Metrics(const ALLBlock* A) const;
    /** 在本地单独切换选中件保护状态，不向助手或试玩暴露解锁命令。 */
    void ToggleProtection();
    void ApplyMeasure(int Axis,int Field,double Amount);
    TSharedRef<SWidget> Measures();
    TSharedRef<SWidget> PromptBar();
    bool bTransformOpen=false;
    ELLTool Mode = ELLTool::Box;
    FString Notice;
    FLLState Base, Live;
    TArray<FLLState> History,PlayRedo;
    TSet<FKey> Keys;
    double RequestTime = 0.;
    bool bQA = false;
    int Stage = 0;
    float Timer = 0.f;
    FVector QAStart;
    FGuid QABlock;
    double QAClock = 0., QAPeak = 0., QASide = 0.;
    int32 QAFrames = 0;
    int32 QACorner = 0;
    double QAMinHands=1000.,QAMaxHands=0.,QAWristLift=0.;
    bool bQABadImage = false;
    /** 试跑中的截图保留原始像素，待动作结束后再编码，防止大图压缩拖延输入。 */
    TArray<TUniqueFunction<bool()>> PendingQAShots;
    FLLState QABaseline, QAEdited;
};

/** 编辑输入限定在视口覆盖层，不注册全局键盘钩子。 */
class SLLCanvas final : public SLeafWidget
{
public:
    SLATE_BEGIN_ARGS(SLLCanvas) {} SLATE_END_ARGS()
    void Construct(const FArguments&, FLLSession* In) { Owner = In; }
    virtual bool SupportsKeyboardFocus() const override { return true; }
    virtual FVector2D ComputeDesiredSize(float) const override { return FVector2D(10,10); }
    virtual int32 OnPaint(const FPaintArgs&, const FGeometry&, const FSlateRect&, FSlateWindowElementList&, int32 Layer, const FWidgetStyle&, bool) const override;
    virtual FReply OnMouseButtonDown(const FGeometry&, const FPointerEvent&) override;
    virtual FReply OnMouseButtonUp(const FGeometry&, const FPointerEvent&) override;
    virtual FReply OnMouseMove(const FGeometry&, const FPointerEvent&) override;
    virtual FReply OnMouseWheel(const FGeometry&, const FPointerEvent&) override;
    virtual void OnMouseCaptureLost(const FCaptureLostEvent&) override;
    virtual void OnFocusLost(const FFocusEvent&) override;
    virtual FReply OnKeyDown(const FGeometry&, const FKeyEvent&) override;
    virtual FReply OnKeyUp(const FGeometry&, const FKeyEvent&) override;
    /** 右键按住并使用移动键进入自由飞行，释放鼠标立即交还建模快捷键。 */
    void UpdateFlight(float Dt);
private:
    FLLSession* Owner = nullptr;
    FKey Button;
    TSet<FKey> FlightKeys;
    bool bFlying=false,bFast=false;
    void StopFlight();
};
