#include "LLCourse.h"
#include "LLUI.h"
#include "EditorViewportClient.h"
#include "SceneView.h"
#include "UnrealClient.h"
#include "Interfaces/IPluginManager.h"
#include "Misc/Paths.h"

TSharedPtr<FJsonObject> FLLCourse::Read()
{
    auto Plugin=IPluginManager::Get().FindPlugin(TEXT("LiveLayout"));
    if(!Plugin)return {};
    return FLLRecords::Read(Plugin->GetBaseDir()/TEXT("Resources/Examples/DoubleLoop.json"));
}

/** 使用与本机草案一致的几何校验。所有记录和锚点通过后，才允许创建预览世界。 */
bool FLLCourse::Decode(const TSharedPtr<FJsonObject>& Source,FLLState& Out)
{
    using namespace LLFlow;
    const TArray<TSharedPtr<FJsonValue>> *Items=nullptr,*Anchors=nullptr;
    if(!Source || Number(Source.ToSharedRef(),TEXT("schema"))!=1 ||
       !Source->TryGetArrayField(TEXT("blocks"),Items) || Items->IsEmpty() || Items->Num()>2048 ||
       !Source->TryGetArrayField(TEXT("stops"),Anchors) || Anchors->IsEmpty() || Anchors->Num()>256)return false;
    for(const auto& Row:*Items)
    {
        const TSharedPtr<FJsonObject>* Obj=nullptr;
        FLLItem Item;
        if(!Row || !Row->TryGetObject(Obj) || !FLLRecords::Decode(*Obj,Item) || Item.Shape.IsLandscape() ||
            Out.Contains(Item.Shape.Id))return false;
        FString Name=String(Obj->ToSharedRef(),TEXT("name"));
        if(Name.IsEmpty() || Name.Len()>32)return false;
        const FGuid Id=Item.Shape.Id;
        Names.Add(Id,MoveTemp(Name));
        Out.Add(Id,MoveTemp(Item));
    }
    for(const auto& Row:*Anchors)
    {
        const TSharedPtr<FJsonObject>* Obj=nullptr;
        if(!Row || !Row->TryGetObject(Obj))return false;
        const auto Data=Obj->ToSharedRef();
        FStop Stop;
        Stop.Name=String(Data,TEXT("name"));
        Stop.Hint=String(Data,TEXT("hint"));
        FVector Pos;
        if(Stop.Name.IsEmpty() || !FGuid::Parse(String(Data,TEXT("support")),Stop.Support) ||
           !Out.Contains(Stop.Support) || !Vector(Data,TEXT("point"),Pos))return false;
        const auto& Part=Out[Stop.Support];
        Stop.Local=Part.Pose.InverseTransformPosition(Pos);
        if(!FMath::IsNearlyEqual(Stop.Local.Z,Part.Shape.Height,1.))return false;
        Stop.Heading=Number(Data,TEXT("yaw"))-Part.Pose.Rotator().Yaw;
        Stops.Add(MoveTemp(Stop));
    }
    return LoadPaths(Source);
}

void FLLSession::OpenCourse()
{
    if(!CanEditNow() || bPlaying || bPositioning || Flow.Running() || bConfirmTool || bPressed || !Points.IsEmpty())
    {Report(TEXT("请先完成当前操作或结束试跑"));return;}
    if(IsDraft() && (!Design().IsEmpty() || !DraftRedo.IsEmpty() || !DraftUndo.IsEmpty() || bDraftDirty))
    {Report(TEXT("当前草案有内容或编辑历史。请先暂存并退出草案"));return;}
    FLLCourse SampleData;
    FLLState State;
    if(!SampleData.Decode(FLLCourse::Read(),State))
    {Report(TEXT("示例文件缺失或白盒参数无效，未改动当前工作区"));return;}
    const bool bCreate=!IsDraft();
    if(bCreate)BeginDraft();
    if(!IsDraft())return;
    if(!Change(MoveTemp(State),{}))
    {
        const auto Why=Notice;
        if(bCreate)DropDraft();
        Report(Why);
        return;
    }
    Course=MoveTemp(SampleData);
    Desk.Left=FLLWorkspace::EDock::Drafts;
    Desk.Reveal(false);
    Desk.LastRead=0;
    Desk.bRunTab=false;
    Desk.Query.Reset();Desk.bLockedOnly=false;Desk.Index=0;
    Tool(ELLTool::Pick);
    const bool bReady=SelectStop(0,true);
    // 未改动的内置样例可以随时重开，退出不写入重复的自动暂存。
    if(bReady)bDraftDirty=false;
    CourseOverview();
    if(bReady)Report(FString::Printf(TEXT("双环高堡    %d 件白盒    F6 从入口试跑"),Course.Names.Num()));
}

void FLLSession::RestoreCourse(int32 Index)
{
    FLLCourse Restored;
    FLLState Template;
    if(!Restored.Decode(FLLCourse::Read(),Template) || !Restored.Stops.IsValidIndex(Index))return;
    Restored.Index=Index;
    Course=MoveTemp(Restored);
    Desk.Left=FLLWorkspace::EDock::Drafts;
    Desk.Reveal(false);
    CourseOverview();
}

/** 全图按当前视口的实际投影取景。手动移动镜头后，调整面板不再打断当前视角。 */
void FLLSession::CourseOverview()
{
    if(!Course.Active() || !IsDraft() || bPlaying || bPositioning)return;
    FBox Extent(ForceInit);
    for(const auto& It:Design())Extent+=LLFlow::Bounds(It.Value);
    if(!Extent.IsValid)return;
    ClientForTools().SetViewRotation(FRotator(-48,-68,0));
    FrameBounds(Extent);
    // 新建草案的视口要在第一次布局后才有尺寸。由绘制入口在布局就绪时完成精确取景。
    Course.bOverview=true;
    Course.OverviewPixels=FIntPoint::ZeroValue;
    FocusCanvas();
}

namespace
{
    /** 每个角点限定镜头中心的可选区间。取两个方向都能容纳全图的最小后退距离。 */
    struct FLLFrameAxis
    {
        double Low,High;
        double MinOffset=-TNumericLimits<double>::Max(),MaxOffset=TNumericLimits<double>::Max();
        FLLFrameAxis(double A,double B):Low(A),High(B){}
        void Include(double Side,double Depth)
        {
            MinOffset=FMath::Max(MinOffset,Side-High*Depth);
            MaxOffset=FMath::Min(MaxOffset,Side-Low*Depth);
        }
        double Required() const {return (MinOffset-MaxOffset)/(High-Low);}
        double Center(double Dist) const {return (MinOffset+MaxOffset-(High+Low)*Dist)*.5;}
    };
}

/** 只在全图首次显示、窗口或侧栏改变时计算，不持续覆盖用户相机。 */
void FLLSession::FitCourseToViewport(FIntPoint Pixels)
{
    if(!Course.bOverview || !IsDraft() || bPlaying || bPositioning || bPressed ||
       Pixels.X<64 || Pixels.Y<64 || !Course.Active())return;
    const double Left=Desk.Visible(false)?Desk.Size(false)+40.:28.;
    const double Right=Desk.Width-(Desk.Visible(true)?Desk.Size(true)+40.:28.);
    constexpr double Top=166.;
    const double Bottom=Desk.Height-151.;
    const FVector4 Window(Left,Right,Desk.Width,Desk.Height);
    if((Pixels==Course.OverviewPixels && Window.Equals(Course.OverviewWindow,.25)) ||
       Right-Left<96. || Bottom-Top<96.)return;
    auto& Client=ClientForTools();
    auto* Surface=ViewportForTools();
    FSceneViewFamilyContext Family(FSceneViewFamily::ConstructionValues(Surface,Client.GetScene(),Client.EngineShowFlags).SetRealtimeUpdate(true));
    auto* Scene=Client.CalcSceneView(&Family);
    if(!Scene)return;
    const auto Rot=Client.GetViewRotation();
    const FVector Forward=Rot.Vector(),Side=Rot.RotateVector(FVector::RightVector),Down=Rot.RotateVector(-FVector::UpVector);
    // 投影用物理像素，工具栏用 Slate 逻辑像素。通过同深度的两个采样点换算视场。
    FVector2D Mid,Probe;
    if(!Scene->WorldToPixel(Focus,Mid) || !Scene->WorldToPixel(Focus+(Side+Down)*Distance*.1,Probe))return;
    const FVector2D Logical=FVector2D(Desk.Width,Desk.Height)/FVector2D(Pixels);
    const auto Focal=(Probe-Mid)*Logical*10.;
    Mid*=Logical;
    if(Focal.X<1. || Focal.Y<1.)return;
    FLLFrameAxis Horizontal((Left-Mid.X)/Focal.X,(Right-Mid.X)/Focal.X);
    FLLFrameAxis Vertical((Top-Mid.Y)/Focal.Y,(Bottom-Mid.Y)/Focal.Y);
    double Back=500.;
    bool bValid=false;
    for(const auto& Item:Design())
    {
        const FBox BoxBounds=LLFlow::Bounds(Item.Value);
        if(!BoxBounds.IsValid)continue;
        bValid=true;
        for(int32 I=0;I<8;++I)
        {
            const FVector Vertex(I&1?BoxBounds.Max.X:BoxBounds.Min.X,I&2?BoxBounds.Max.Y:BoxBounds.Min.Y,I&4?BoxBounds.Max.Z:BoxBounds.Min.Z);
            const FVector Local=Vertex-Focus;
            const double Depth=FVector::DotProduct(Forward,Local);
            Back=FMath::Max(Back,80.-Depth);
            Horizontal.Include(FVector::DotProduct(Side,Local),Depth);
            Vertical.Include(FVector::DotProduct(Down,Local),Depth);
        }
    }
    if(!bValid)return;
    Distance=FMath::Min(100000.,FMath::Max3(Back,Horizontal.Required(),Vertical.Required())*1.025);
    Focus+=Side*Horizontal.Center(Distance)+Down*Vertical.Center(Distance);
    Client.SetViewLocation(Focus-Forward*Distance);
    Client.Invalidate();
    Course.OverviewPixels=Pixels;
    Course.OverviewWindow=Window;
    if(bQA)UE_LOG(LogTemp,Display,TEXT("LLQA overview %dx%d safe=%.0f,%.0f..%.0f,%.0f distance=%.1f"),
        Pixels.X,Pixels.Y,Left,Top,Right,Bottom,Distance);
}

/** 聚焦与改起点分开。移动、升高或旋转平台后重新计算位置。若已拆除或被遮挡则保留原起点。 */
bool FLLSession::SelectStop(int32 Delta,bool bSetSpawn)
{
    if(!CanEditNow() || bPlaying || !Course.Active() || !IsDraft() || bPositioning || bPressed || !Points.IsEmpty() || bConfirmTool)return false;
    Course.bCatalog=false;
    Course.Index=(Course.Index+Course.Stops.Num()+Delta)%Course.Stops.Num();
    const auto& Stop=*Course.Active();
    auto* Part=FLLCommands::Find(Current(),Stop.Support);
    if(!Part){Report(TEXT("此处分段平台已移除，请选另一段或撤销删除"));return false;}
    auto Relative=Stop.Local;
    Relative.Z=Part->Shape.Height;
    const auto Target=Part->GetActorTransform().TransformPosition(Relative);
    const double Yaw=FRotator::NormalizeAxis(Stop.Heading+Part->GetActorRotation().Yaw);
    if(bSetSpawn)
    {
        const auto Prior=StartAnchor;
        const auto PriorPos=Spawn;
        const auto PriorRot=SpawnLook;
        StartAnchor={};Spawn=Target;SpawnLook=FRotator(-12,Yaw,0);
        if(!ChooseStart(false) || StartAnchor.Id!=Stop.Support)
        {
            StartAnchor=Prior;Spawn=PriorPos;SpawnLook=PriorRot;
            Report(TEXT("分段位置不能站立，已保留原起点"));return false;
        }
        Course.MatchStart(Spawn);
        bSpawnMarked=true;bDraftDirty=true;DiscardDeadline=0.;
        Report(Stop.Name+TEXT(" 已设为起点，按 F6 试跑"));
    }
    else
    {
        Tool(ELLTool::Pick);
        Chosen=Stop.Support;
        Focus=Target+FRotator(0,Yaw,0).Vector()*350.;
        ClientForTools().SetViewRotation(FRotator(-41,Yaw-32,0));
        Distance=2350.;
        Navigate(FVector2D::ZeroVector,false,0.);
        Report(Stop.Hint);
    }
    FocusCanvas();
    return true;
}

TSharedRef<SWidget> FLLSession::CourseTools()
{
    using namespace LLUI;
    auto Catalog=SNew(SBox).MaxDesiredHeight(245);
    auto Pick=SNew(SButton).ButtonStyle(FCoreStyle::Get(),"NoBorder").ContentPadding(0)
        .IsFocusable(false).HAlign(HAlign_Fill).Cursor(EMouseCursor::Hand)
        .ToolTipText(FText::FromString(TEXT("打开分段目录，快速聚焦任意平台。设为起点后再按 F6")))
        .OnClicked_Lambda([this,Catalog]{
            Course.bRouteList=false;
            Course.bCatalog=!Course.bCatalog;
            if(!Course.bCatalog)return FReply::Handled();
            auto List=SNew(SScrollBox).ScrollBarStyle(ScrollStyle()).ScrollBarThickness(FVector2f(5,5));
            for(int32 I=0;I<Course.Stops.Num();++I)
            {
                const FString Text=FString::Printf(TEXT("%02d    %s"),I+1,*Course.Stops[I].Name);
                List->AddSlot().Padding(0,1)[Button(Text,[this,I]{SelectStop(I-Course.Index,false);},
                    DropItem,[this,I]{return Course.Index==I;},{},{},Course.Stops[I].Hint,FString::Printf(TEXT("LL.Stop.%d"),I))];
            }
            Catalog->SetContent(List);
            return FReply::Handled();
        })
        [Tile(Ink,SNew(SHorizontalBox)
            +SHorizontalBox::Slot().FillWidth(1)[Dynamic([this]{
                if(auto* S=Course.Active())return FString::Printf(TEXT("%02d / %02d    %s"),Course.Index+1,Course.Stops.Num(),*S->Name);
                return FString();},11,Paper,true)]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Icon(TEXT("Down"),15,Signal)],FMargin(11,9))];
    Pick->SetTag(TEXT("LL.StopMenu"));
    auto Routes=SNew(SBox).MaxDesiredHeight(240);
    auto Menu=SNew(SButton).ButtonStyle(FCoreStyle::Get(),"NoBorder").ContentPadding(0)
        .IsFocusable(false).HAlign(HAlign_Fill).Cursor(EMouseCursor::Hand)
        .ToolTipText(FText::FromString(TEXT("选择参考线。只切换黄线和提示，当前试跑起点保持不变")))
        .OnClicked_Lambda([this,Routes]{
            Course.bCatalog=false;
            Course.bRouteList=!Course.bRouteList;
            if(!Course.bRouteList)return FReply::Handled();
            auto List=SNew(SScrollBox).ScrollBarStyle(ScrollStyle()).ScrollBarThickness(FVector2f(5,5));
            for(int32 I=0;I<Course.Routes.Num();++I)
            {
                const auto& Path=Course.Routes[I];
                const FString Text=FString::Printf(TEXT("%02d    %s"),I+1,*Path.Name);
                List->AddSlot().Padding(0,1)[Button(Text,[this,I]{
                    if(Course.Routes.IsValidIndex(I) && Course.UseRoute(Course.Routes[I].Name))
                    {
                        CourseOverview();
                        Report(Course.Routes[I].Name+TEXT("    已切换参考线，起点未改变"));
                    }
                },DropItem,[this,I]{return Course.RouteIndex==I;},{},{},TEXT("黄线和试玩指引使用这条路线"),
                    FString::Printf(TEXT("LL.Path.%d"),I))];
            }
            Routes->SetContent(List);
            return FReply::Handled();
        })
        [Tile(Ink,SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,7,0)[Icon(TEXT("Route"),15,Signal)]
            +SHorizontalBox::Slot().FillWidth(1)[Dynamic([this]{
                const auto* R=Course.SelectedRoute();
                return R?R->Name:FString();},10.5f,Paper,true)]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Icon(TEXT("Down"),15,Signal)],FMargin(11,9))];
    Menu->SetTag(TEXT("LL.PathMenu"));
    return SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[Section(TEXT("双环高堡"),TEXT("ROUTE"))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,12,0,0)[Menu]
        +SVerticalBox::Slot().AutoHeight()[When([this]{return Course.bRouteList;},Routes)]
        +SVerticalBox::Slot().AutoHeight().Padding(0,4,0,0)
        [Pair(Button(TEXT("参考线"),[this]{Course.bGuide=!Course.bGuide;FocusCanvas();},White,[this]{return Course.bGuide;},{},{},TEXT("切换黄线、分段编号和试跑提示")),
            Button(TEXT("本线起点"),[this]{
                const auto* R=Course.SelectedRoute();
                if(!R)return;
                const auto At=R->Stop.IsEmpty()?0:Course.Stops.IndexOfByPredicate([&](const auto& S){return S.Name==R->Stop;});
                if(At!=INDEX_NONE && SelectStop(At-Course.Index,true))
                {
                    Course.bRouteList=false;
                    CourseOverview();
                }
            },White,[]{return false;},{},{},TEXT("将试跑起点设为当前参考线的起点，按 F6 开始")))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,12,0,0)[Pick]
        +SVerticalBox::Slot().AutoHeight()[When([this]{return Course.bCatalog;},Catalog)]
        +SVerticalBox::Slot().AutoHeight()
        [Note(Hint([this]{auto* S=Course.Active();return S?S->Hint:FString();},Coal))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,6,0,0)
        [Pair(Button(TEXT("上一段"),[this]{SelectStop(-1,false);}),Button(TEXT("下一段"),[this]{SelectStop(1,false);}) )]
        +SVerticalBox::Slot().AutoHeight().Padding(0,4,0,0)
        [Pair(Button(TEXT("聚焦此处"),[this]{SelectStop(0,false);}),Button(TEXT("查看全图"),[this]{CourseOverview();}))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,6,0,0)
        [Button(TEXT("设为试跑起点"),[this]{SelectStop(0,true);},Primary,[]{return false;},TEXT("Spawn"))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,9,0,0)
        [Hint([]{return FString(TEXT("点编号聚焦    F6 试跑    T 重来\nN 换线    M 显示或隐藏提示"));})]
        +SVerticalBox::Slot().AutoHeight().Padding(-15,16,-12,16)[HorizontalRule()];
}
