#include "LLWorkspace.h"
#include "LLUI.h"
#include "LLPanelPlacement.h"
#include "Camera/CameraActor.h"
#include "EditorViewportClient.h"
#include "EngineUtils.h"
#include "Framework/Application/SlateApplication.h"
#include "Widgets/Images/SImage.h"

namespace
{
    using namespace LLUI;

    /** 手柄独占 7 像素间隙，按下时以初始屏幕位置计算增量，不受面板移动影响。 */
    class SLLGrip final : public SLeafWidget
    {
    public:
        SLATE_BEGIN_ARGS(SLLGrip) {} SLATE_END_ARGS()
        void Construct(const FArguments&, FLLSession* Session, bool ForRight)
        {
            Owner=Session;bRight=ForRight;
            SetCursor(EMouseCursor::ResizeLeftRight);
            SetTag(ForRight?TEXT("LL.Grip.Right"):TEXT("LL.Grip.Left"));
            SetToolTipText(FText::FromString(TEXT("拖动调整宽度，双击恢复自适应")));
        }
        virtual FVector2D ComputeDesiredSize(float) const override {return FVector2D(7,40);}
        virtual int32 OnPaint(const FPaintArgs&,const FGeometry& G,const FSlateRect&,FSlateWindowElementList& Out,
            int32 Z,const FWidgetStyle&,bool) const override
        {
            FSlateDrawElement::MakeBox(Out,Z,G.ToPaintGeometry(),Brush(),ESlateDrawEffect::None,Shell);
            FSlateDrawElement::MakeBox(Out,Z,G.ToPaintGeometry(FVector2f(1,G.GetLocalSize().Y),FSlateLayoutTransform(FVector2f(3,0))),
                Brush(),ESlateDrawEffect::None,Ink);
            const float Top=(G.GetLocalSize().Y-40)*.5f;
            FSlateDrawElement::MakeBox(Out,Z+1,G.ToPaintGeometry(FVector2f(3,40),FSlateLayoutTransform(FVector2f(2,Top))),
                Brush(),ESlateDrawEffect::None,HasMouseCapture() || IsHovered()?Signal:Ink);
            return Z+1;
        }
        virtual FReply OnMouseButtonDown(const FGeometry& G,const FPointerEvent& E) override
        {
            if(E.GetEffectingButton()!=EKeys::LeftMouseButton)return FReply::Handled();
            Start=E.GetScreenSpacePosition();
            Initial=Owner->Desk.Size(bRight);
            return FReply::Handled().CaptureMouse(SharedThis(this));
        }
        virtual FReply OnMouseMove(const FGeometry& G,const FPointerEvent& E) override
        {
            if(HasMouseCapture())
            {
                const auto Delta=G.AbsoluteToLocal(E.GetScreenSpacePosition())-G.AbsoluteToLocal(Start);
                float& Size=bRight?Owner->Desk.RightSize:Owner->Desk.LeftSize;
                Size=FMath::Max(1.f,Initial+float(Delta.X)*(bRight?-1.f:1.f));
                Size=Owner->Desk.Size(bRight);
            }
            return FReply::Handled();
        }
        virtual FReply OnMouseButtonUp(const FGeometry&,const FPointerEvent&) override
        {
            return FReply::Handled().ReleaseMouseCapture();
        }
        virtual FReply OnMouseButtonDoubleClick(const FGeometry&,const FPointerEvent& E) override
        {
            if(E.GetEffectingButton()==EKeys::LeftMouseButton)(bRight?Owner->Desk.RightSize:Owner->Desk.LeftSize)=0;
            return FReply::Handled().ReleaseMouseCapture();
        }
    private:
        FLLSession* Owner=nullptr;
        bool bRight=false;
        FVector2D Start;
        float Initial=0;
    };

    const TCHAR* PartName(const FLLShape& Shape)
    {
        if(Shape.IsLandscape())return TEXT("原生地形");
        if(Shape.Cells)return TEXT("地块");
        if(Shape.Modifiers.Num())return TEXT("组合实体");
        if(Shape.bRamp)return TEXT("坡道");
        if(Shape.bDoor)return TEXT("门洞墙");
        if(Shape.Points.Num()!=4)return TEXT("自由轮廓");
        return TEXT("白盒");
    }
}

void FLLSession::FocusCanvas()
{
    auto Surface=(bField?FieldSurface:EditSurface).Pin();
    if(Surface && FSlateApplication::IsInitialized())FSlateApplication::Get().SetKeyboardFocus(Surface);
}

void FLLSession::Popup(FLLWorkspace::EPopup Next)
{
    Desk.Popup=Desk.Popup==Next?FLLWorkspace::EPopup::None:Next;
    FocusCanvas();
}

FRotator FLLSession::ViewAngle() const
{
    if(bField && FieldCamera.IsValid())return FieldCamera->GetActorRotation();
    if(View.IsValid() && !bPlaying)return ClientForTools().GetViewRotation();
    return Desk.Orbit;
}

void FLLSession::PerspectiveView()
{
    if(!CanEditNow() || !View.IsValid())return;
    if(bField && FieldCamera.IsValid())FieldCamera->SetActorRotation(Desk.Orbit);
    else ClientForTools().SetViewRotation(Desk.Orbit);
    Navigate(FVector2D::ZeroVector,false,0.);
}

FString FLLSession::LevelTitle() const
{
    const FString Name=Level.IsValid()?Level->GetName():FString();
    return Name.Len()>17?Name.Left(16)+TEXT("…"):Name;
}

FString FLLSession::ToolTitle() const
{
    if(bPositioning)return TEXT("草案落位");
    if(bConfirmTool)return TEXT("确认运算");
    static const TCHAR* const Names[]={TEXT("选择"),TEXT("体块"),TEXT("墙体"),TEXT("自由轮廓"),TEXT("坡道"),TEXT("门洞墙"),
        TEXT("切割"),TEXT("试跑起点"),TEXT("工作面"),TEXT("顶点"),TEXT("边线"),TEXT("画孔"),TEXT("实体运算"),
        TEXT("新建地块"),TEXT("地形笔刷"),TEXT("推拉"),TEXT("原生地形")};
    static_assert(UE_ARRAY_COUNT(Names)==int(ELLTool::Landscape)+1);
    return Names[int(Mode)];
}

FString FLLSession::DraftStatus() const
{
    if(FPlatformTime::Seconds()<DiscardDeadline)return TEXT("再点取消以放弃");
    if(bPositioning)return bPositionChosen?TEXT("落位预览"):TEXT("请选择落位点");
    return bDraftDirty?TEXT("草案 · 未暂存"):StashFile.IsEmpty()?TEXT("临时草案"):TEXT("草案 · 已暂存");
}

FString FLLSession::CountText() const
{
    if(bField)return FString::Printf(TEXT("现场编辑    %d 件"),Desk.Total);
    return FString::Printf(TEXT("%d 件白盒    %d 件受保护"),Desk.Total,Desk.Protected);
}

/** 计数只遍历插件 Actor。目录可见时才构建搜索结果，不复制几何、材质或关卡快照。 */
void FLLSession::RefreshWorkspace()
{
    if(bPlaying && !bField)return;
    if(auto Surface=(bField?FieldSurface:EditSurface).Pin())
    {
        const auto Size=Surface->GetCachedGeometry().GetLocalSize();
        if(Size.X>0 && Size.Y>0){Desk.Width=Size.X;Desk.Height=Size.Y;}
    }
    if(bPending || bConfirmTool)Desk.Popup=FLLWorkspace::EPopup::None;
    const double Now=FPlatformTime::Seconds();
    if(Now-Desk.LastRead<.24)return;
    Desk.LastRead=Now;
    Desk.Total=Desk.Protected=0;
    Desk.Matches.Reset();
    auto* W=Current();
    if(!W)return;
    const bool Collect=Desk.Left==FLLWorkspace::EDock::Scene && Desk.Visible(false);
    const FString Filter=Desk.Query.TrimStartAndEnd().Replace(TEXT("-"),TEXT(""));
    for(TActorIterator<ALLBlock> It(W);It;++It)
    {
        const auto& Shape=It->Shape;
        ++Desk.Total;
        if(Shape.bProtected)++Desk.Protected;
        if(!Collect || (Desk.bLockedOnly && !Shape.bProtected))continue;
        const FString Type=PartName(Shape);
        const FString Id=Shape.Id.ToString();
        const auto* LocalName=Course.Names.Find(Shape.Id);
        if(!Filter.IsEmpty() && !Type.Contains(Filter) && !Id.Contains(Filter) && (!LocalName || !LocalName->Contains(Filter)))continue;
        const TCHAR* Art=Shape.bProtected?TEXT("Lock"):Shape.Cells?TEXT("Terrain"):Shape.bRamp?TEXT("Ramp"):
            Shape.bDoor?TEXT("Door"):Shape.Modifiers.Num()?TEXT("Boolean"):Shape.Points.Num()==4?TEXT("Box"):TEXT("Path");
        Desk.Matches.Add({Shape.Id,LocalName?*LocalName:Type,Art,Shape.bProtected});
    }
    if(Collect)
    {
        Desk.Matches.Sort([](const auto& A,const auto& B){return A.Id<B.Id;});
        Desk.Index=FMath::Clamp(Desk.Index,0,FMath::Max(0,(Desk.Matches.Num()-1)/FLLWorkspace::PageSize));
    }
}

void FLLSession::SelectEntry(int32 Row)
{
    if(!CanEditNow() || bPressed || bConfirmTool || bPositioning || !Points.IsEmpty())
    {Report(TEXT("请先完成当前操作或按 Esc 取消"));return;}
    if(!Desk.Matches.IsValidIndex(Row))return;
    const FGuid Id=Desk.Matches[Row].Id;
    auto* Block=FLLCommands::Find(Current(),Id);
    if(!Block){Desk.LastRead=0;return;}
    if(Page==ELLPage::Finish)
    {
        Native.Clear();
        Native.Selection.Reset();
        Native.Selection.Add(Id);
    }
    Tool(ELLTool::Pick);
    Chosen=Id;
    Desk.bRunTab=false;
    FrameBounds(Block->GetComponentsBoundingBox());
    FocusCanvas();
}

TSharedRef<SWidget> FLLSession::Layout()
{
    using namespace LLUI;
    auto Surface=SNew(SLLCanvas,this);
    if(bField)FieldSurface=Surface;
    else {EditSurface=Surface;DraftSlot=SNew(SBox).Visibility(EVisibility::Collapsed);}
    Desk.Popup=FLLWorkspace::EPopup::None;
    Desk.LastRead=0;
    auto Content=SNew(SHorizontalBox).Visibility(EVisibility::SelfHitTestInvisible);
    auto Rail=[this,&Content](bool Right)
    {
        auto Visible=[this,Right]{return Desk.Visible(Right) && (Right || !Codex.bOpen || !CompactChat(Desk));};
        auto Edge=When(Visible,SNew(SLLGrip,this,Right));
        if(Right)Content->AddSlot().AutoWidth()[Edge];
        Content->AddSlot().AutoWidth()[When(Visible,SNew(SBox)
            .WidthOverride_Lambda([this,Right]{return FOptionalSize(Desk.Size(Right));})
            .Clipping(EWidgetClipping::ClipToBounds)[Sidebar(Right)])];
        if(!Right)Content->AddSlot().AutoWidth()[Edge];
    };
    Content->AddSlot().AutoWidth()[SNew(SBox).WidthOverride(1)[Tile(Ink,SNew(SSpacer))]];
    Rail(false);
    Content->AddSlot().FillWidth(1)[WorkView()];
    Rail(true);
    Content->AddSlot().AutoWidth()[SNew(SBox).WidthOverride(1)[Tile(Ink,SNew(SSpacer))]];
    // 透明区域必须由原画布拾取。单独绘制四周边框，避免对射线做第二次偏移。
    auto Frame=SNew(SVerticalBox).Visibility(EVisibility::SelfHitTestInvisible)
        +SVerticalBox::Slot().AutoHeight()[TopBar()]
        +SVerticalBox::Slot().AutoHeight()[SNew(SBox).HeightOverride(1)[Tile(Ink,SNew(SSpacer))]]
        +SVerticalBox::Slot().FillHeight(1)[Content]
        +SVerticalBox::Slot().AutoHeight()[SNew(SBox).HeightOverride(1)[Tile(Ink,SNew(SSpacer))]]
        +SVerticalBox::Slot().AutoHeight()[BottomBar()];
    return SNew(SOverlay).Visibility(EVisibility::SelfHitTestInvisible)
        +SOverlay::Slot()[bField?FLLWidget(SNew(SSpacer)):FLLWidget(DraftSlot.ToSharedRef())]
        +SOverlay::Slot()[Surface]
        +SOverlay::Slot()[Frame]
        +SOverlay::Slot().HAlign(HAlign_Right).VAlign(VAlign_Bottom)
            .Padding(TAttribute<FMargin>::CreateLambda([this]{
                if(!Codex.bOpen)return FMargin(0);
                return ChatInset((bField?FieldSurface:EditSurface).Pin(),false);
            }))
            [When([this]{return Codex.bOpen && !bPending;},Codex.Panel(*this))]
        +SOverlay::Slot()[Popups()]
        +SOverlay::Slot()[When([this]{return bPending;},ReviewDialog())];
}
