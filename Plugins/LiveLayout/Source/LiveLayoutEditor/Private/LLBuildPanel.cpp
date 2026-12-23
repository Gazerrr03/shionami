#include "LLUI.h"

namespace
{
    using namespace LLUI;
    /** 左栏和悬浮条必须指向同一工具、快捷键及帮助。 */
    struct FLLAction
    {
        ELLTool Tool;
        const TCHAR* Title;
        const TCHAR* Art;
        const TCHAR* Key;
        const TCHAR* Tip;
    };
    const FLLAction DrawTools[]={
        {ELLTool::Pick,TEXT("选择"),TEXT("Pick"),TEXT("1"),TEXT("点选白盒，按住左键拖动。F 聚焦，Esc 取消选择")},
        {ELLTool::Box,TEXT("体块"),TEXT("Box"),TEXT("2"),TEXT("左键拖出底面，单击放置默认大小的体块")},
        {ELLTool::Wall,TEXT("墙体"),TEXT("Wall"),TEXT(""),TEXT("沿墙体方向拖动，松开完成绘制")},
        {ELLTool::Path,TEXT("自由轮廓"),TEXT("Path"),TEXT("3"),TEXT("依次放置顶点，点首点或按 Enter 闭合拉伸")},
        {ELLTool::Ramp,TEXT("坡道"),TEXT("Ramp"),TEXT(""),TEXT("拖出坡道范围，向局部 Y 正方向升高")},
        {ELLTool::Door,TEXT("门洞墙"),TEXT("Door"),TEXT(""),TEXT("拖出长于 150 cm 的墙，自动留出门洞")},
        {ELLTool::Cut,TEXT("切割"),TEXT("Cut"),TEXT(""),TEXT("先选中白盒，再画一条贯穿实体的切线")},
        {ELLTool::Spawn,TEXT("试跑起点"),TEXT("Spawn"),TEXT(""),TEXT("单击设置起点，拖动指定出发方向")}
    };

    FLLWidget ToolButton(FLLSession* Owner,const FLLAction& Spec,bool CompactBar)
    {
        const auto Kind=Spec.Tool;
        const FString Help=FString(Spec.Title)+(*Spec.Key?FString(TEXT("    "))+Spec.Key:TEXT(""))+TEXT("\n")+Spec.Tip;
        auto Select=[Owner,Kind]
        {
            if(Owner->bConfirmTool || Owner->bPositioning)return;
            if(Owner->Mode==Kind && !Owner->Points.IsEmpty())return;
            if(!Owner->Points.IsEmpty()){Owner->Report(TEXT("请先按 Enter 闭合轮廓，或按 Esc 取消"));return;}
            if(Owner->Page==ELLPage::Finish)Owner->SetPage(ELLPage::Build);
            Owner->Tool(Kind);
            Owner->FocusCanvas();
        };
        auto Active=[Owner,Kind]{return Owner->Mode==Kind;};
        if(CompactBar)
            return Pin(FString(TEXT("LL.Draw."))+Spec.Art,Spec.Art,Help,Select,ToolIcon,Active);
        return Button(Spec.Title,Select,ToolTile,Active,Spec.Art,Spec.Key,Help);
    }
}

TSharedRef<SWidget> FLLSession::BuildTools()
{
    using namespace LLUI;
    auto List=SNew(SVerticalBox);
    auto Add=[&](FLLWidget Widget,FMargin Gap=FMargin(0,1)){List->AddSlot().AutoHeight().Padding(Gap)[Widget];};
    auto ToolAt=[this](int32 I){return ToolButton(this,DrawTools[I],false);};
    Add(Section(TEXT("白盒工具"),TEXT("BUILD")),FMargin(0,0,0,9));
    Add(Pair(ToolAt(0),ToolAt(7)),FMargin(0,0,0,1));
    for(int32 I=1;I<7;I+=2)Add(Pair(ToolAt(I),ToolAt(I+1)),FMargin(0,0,0,1));
    Add(When([this]{return Mode==ELLTool::Path;},
        Button(TEXT("闭合并拉伸   Enter"),[this]{BuildOutline();},Primary)),FMargin(0,4,0,0));
    Add(When([this]{return bOnPlane;},Button(TEXT("退出局部工作面"),[this]{bOnPlane=false;Tool(ELLTool::Box);},Primary)));
    Add(When([this]{return Mode==ELLTool::Path && Points.Num()>0;},Hint([this]{
        return FString::Printf(TEXT("已放 %d 点 · Enter 闭合 · Ctrl+Z 撤点"),Points.Num());
    })),FMargin(0,6,0,0));
    auto Split=[&]{Add(HorizontalRule(),FMargin(-15,16,-12,16));};
    if(!bField)
    {
        Split();
        Add(Section(TEXT("快速搭建"),TEXT("QUICK")),FMargin(0,0,0,8));
        Add(Pair(Button(TEXT("输入"),[this]{Codex.Show(*this);},White,[]{return false;},TEXT("Agent"),TEXT("Enter"),TEXT("Skydive 或键盘输入")),
            Button(TEXT("自动跑图"),[this]{Pilot.Toggle(*this);},White,[]{return false;},TEXT("Play"),TEXT("F7"),TEXT("从所选参考线入口跑全程。先 F6 再 F7 可从当前位置接管"))),FMargin(0,0,0,4));
        Add(When([this]{return !IsDraft();},Button(TEXT("空白草案"),[this]{BeginDraft();FocusCanvas();},Primary,[]{return false;},
            TEXT("Plus"),{},TEXT("从空白网格开始，确认放入之前不改动宿主关卡"))));
        Add(When([this]{return IsDraft() && !bPositioning;},Button(TEXT("暂存草案"),[this]{StashDraft();},White,[]{return false;},
            TEXT("Save"),TEXT("Ctrl + S"),TEXT("写入当前工程的本机草案"))));
        Add(When([this]{return !bPositioning;},Button(TEXT("插入跑图样例"),[this]{Sample();FocusCanvas();},White,[]{return false;},
            TEXT("Sample"),{},TEXT("在当前工作区添加攀爬墙、坡道和跳台，可撤销"),TEXT("+   插入跑图样例"))),FMargin(0,4,0,0));
    }
    Split();
    auto Light=SNew(SHorizontalBox);
    for(int I=0;I<3;++I)
        Light->AddSlot().FillWidth(1).Padding(I?4:0,0,0,0)[Button(I==0?TEXT("自动光"):I==1?TEXT("补光"):TEXT("原光"),[this,I]{
            LightMode=I;
            EditorLight.Apply(Level.Get(),I);
            if(bField)PlayLight.Apply(Current(),I);
            Report(TEXT("预览照明不会写入关卡"));
        },White,[this,I]{return LightMode==I;})];
    Add(When([this]{return !IsDraft();},SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[Section(TEXT("视口照明"),TEXT("LIGHT"))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,11,0,0)[Light]
        +SVerticalBox::Slot().AutoHeight().Padding(-15,16,-12,16)[HorizontalRule()]));
    return List;
}

TSharedRef<SWidget> FLLSession::DraftTools()
{
    using namespace LLUI;
    return SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[When([this]{return Course.Active() && IsDraft() && !bField && !bPositioning;},CourseTools())]
        +SVerticalBox::Slot().AutoHeight()[Section(TEXT("本机草案"),TEXT("DRAFTS"))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,14,0,7)[Note(Hint([this]{
            if(bField)return FString(TEXT("当前处于现场编辑，结束试跑并处理修改后可管理草案。"));
            return IsDraft()?FString(TEXT("草案独立于宿主关卡。暂存后可从同一工程和地图取回。")):
                FString(TEXT("在单独的空白网格搭建。先定位并预览，确认放入后才会更改关卡。"));},Ink))]
        +SVerticalBox::Slot().AutoHeight()
        [When([this]{return !bField && !IsDraft();},Button(TEXT("新建空白草案"),[this]{BeginDraft();},Primary))]
        +SVerticalBox::Slot().AutoHeight()
        [When([this]{return !bField && IsDraft() && !bPositioning;},Button(TEXT("暂存当前草案"),[this]{StashDraft();},Primary))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,4,0,0)
        [When([this]{return !bField && !IsDraft();},Button(TEXT("打开双环高堡"),[this]{OpenCourse();},White,[]{return false;},TEXT("Sample")))]
        +SVerticalBox::Slot().AutoHeight().Padding(-15,18,-12,16)[HorizontalRule()]
        +SVerticalBox::Slot().AutoHeight()[Pair(Section(TEXT("取回暂存"),TEXT("")),Button(TEXT("刷新列表"),[this]{ListDrafts();},Compact))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,12,0,9)
            [Hint([this]{return DraftFiles.IsEmpty()?FString(TEXT("此关卡还没有暂存草案。")):DraftListLabel();},Ink)]
        +SVerticalBox::Slot().AutoHeight()
        [When([this]{return !bField && !IsDraft() && DraftFiles.Num();},
            SNew(SVerticalBox)
                +SVerticalBox::Slot().AutoHeight()[Button(TEXT("取回暂存"),[this]{RestoreDraft();})]
                +SVerticalBox::Slot().AutoHeight().Padding(0,4,0,0)
                [When([this]{return DraftFiles.Num()>1;},Button(TEXT("下一份"),[this]{
                    if(DraftFiles.Num())DraftIndex=(DraftIndex+1)%DraftFiles.Num();
                }))])];
}

TSharedRef<SWidget> FLLSession::DrawBar()
{
    using namespace LLUI;
    auto Strip=SNew(SHorizontalBox);
    for(const auto& Spec:DrawTools)Strip->AddSlot().AutoWidth()[ToolButton(this,Spec,true)];
    auto Model=SNew(SHorizontalBox);
    auto Terrain=SNew(SHorizontalBox);
    auto Add=[this](TSharedRef<SHorizontalBox> Row,ELLTool Type,const TCHAR* Art,const TCHAR* Text)
    {
        Row->AddSlot().AutoWidth()[Pin(FString(TEXT("LL.Quick."))+Art,Art,Text,[this,Type]{Tool(Type);FocusCanvas();},ToolIcon,[this,Type]{return Mode==Type;})];
    };
    Add(Model,ELLTool::Pick,TEXT("Pick"),TEXT("选择与移动"));
    Add(Model,ELLTool::Vertex,TEXT("Vertex"),TEXT("顶点"));
    Add(Model,ELLTool::Edge,TEXT("Edge"),TEXT("边线"));
    Add(Model,ELLTool::Pull,TEXT("Pull"),TEXT("推拉"));
    Add(Model,ELLTool::Cut,TEXT("Cut"),TEXT("斜切"));
    Add(Model,ELLTool::Plane,TEXT("Ground"),TEXT("拾取工作面"));
    Add(Model,ELLTool::Stamp,TEXT("Stamp"),TEXT("画孔"));
    Add(Model,ELLTool::Boolean,TEXT("Boolean"),TEXT("实体运算 · 沿用当前运算类型"));
    Add(Terrain,ELLTool::Pick,TEXT("Pick"),TEXT("选择与移动"));
    Add(Terrain,ELLTool::Terrain,TEXT("Terrain"),TEXT("新建地块"));
    auto BrushTool=[this,&Terrain](ELLBrush Kind,const TCHAR* Name,const TCHAR* Art)
    {
        Terrain->AddSlot().AutoWidth()[Pin(FString(TEXT("LL.Brush."))+Name,Art,Name,[this,Kind]{
            ChooseTerrainBrush(Kind);FocusCanvas();
        },ToolIcon,[this,Kind]{return Mode==ELLTool::Sculpt && BrushMode==Kind;})];
    };
    BrushTool(ELLBrush::Raise,TEXT("抬高"),TEXT("Pull"));
    BrushTool(ELLBrush::Lower,TEXT("压低"),TEXT("Lower"));
    BrushTool(ELLBrush::Smooth,TEXT("平滑"),TEXT("Brush"));
    BrushTool(ELLBrush::Level,TEXT("整平"),TEXT("Ground"));
    auto Plates=SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[When([this]{return Page!=ELLPage::Model && Page!=ELLPage::Terrain;},Strip)]
        +SVerticalBox::Slot().AutoHeight()[PageBox(ELLPage::Model,Model)]
        +SVerticalBox::Slot().AutoHeight()[PageBox(ELLPage::Terrain,Terrain)];
    // 与 Delete 键走同一条单件事务，依旧检查图层、保护和玩家碰撞。
    auto Remove=Pin(TEXT("LL.Quick.Delete"),TEXT("Trash"),TEXT("删除选中白盒    Delete    Ctrl+Z 撤销"),[this]{
        if(!CanEditNow() || bPositioning || bPressed || bConfirmTool || !Points.IsEmpty() || Flow.Running())
        {Report(TEXT("请先结束当前操作"));return;}
        Edit(TEXT("delete"));FocusCanvas();
    },ToolIcon);
    return Bevel(Ink,SNew(SHorizontalBox)
        +SHorizontalBox::Slot().AutoWidth()[Plates]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(4,0)[Bar(1,18,Divider)]
        +SHorizontalBox::Slot().AutoWidth()[Remove],FMargin(4,4,7,4));
}
