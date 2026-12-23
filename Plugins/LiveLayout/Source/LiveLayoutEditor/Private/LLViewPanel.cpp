#include "LLUI.h"
#include "LLPanelPlacement.h"
#include "Widgets/Images/SImage.h"

TSharedRef<SWidget> FLLSession::Breadcrumb()
{
    using namespace LLUI;
    auto Row=SNew(SHorizontalBox);
    auto Add=[&](FLLWidget W,FMargin Margin=FMargin(0)){Row->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(Margin)[W];};
    auto Side=[this](bool Right){return Pin(Right?TEXT("LL.Side.Right"):TEXT("LL.Side.Left"),Right?TEXT("Right"):TEXT("Left"),
        Right?TEXT("折叠或展开检查栏"):TEXT("折叠或展开工具栏"),[this,Right]{Desk.Toggle(Right);FocusCanvas();},Flat,
        [this,Right]{return !Desk.Visible(Right);});};
    Add(Side(false));
    Add(When([this]{return Desk.Center()>565 || !IsDraft() || bField;},
        Dynamic([this]{return LevelTitle();},9,Muted,true)),FMargin(8,0,4,0));
    Add(When([this]{return Desk.Center()>565 || !IsDraft() || bField;},Label(TEXT("›"),11,Mid)),FMargin(4,0,9,0));
    Row->AddSlot().FillWidth(1).VAlign(VAlign_Center)[Dynamic([this]() -> FString
    {
        if(bField)return TEXT("现场编辑");
        if(IsDraft())return DraftStatus();
        if(Page==ELLPage::Finish)return FString::Printf(TEXT("已选 %d 件"),Native.Selection.Num());
        if(Selected())return TEXT("已选 1 件白盒");
        if(Page==ELLPage::Assistant)return TEXT("Codex");
        if(Page==ELLPage::Terrain)return TEXT("地形编辑");
        if(Page==ELLPage::Model)return TEXT("实体建模");
        if(Page==ELLPage::Play)return TEXT("跑图设置");
        return TEXT("关卡搭建");
    },9,Ink,true)];
    if(!bField)
    {
        auto Draft=SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth().Padding(2,0)[Button(TEXT("取消草案"),[this]{AskDropDraft();},Compact)]
            +SHorizontalBox::Slot().AutoWidth().Padding(2,0)
                [When([this]{return !bPositioning;},Button(TEXT("定位放入"),[this]{PositionDraft();FocusCanvas();},Compact,
                    []{return false;},TEXT("Focus"),{},TEXT("进入宿主关卡，点击地面预览位置"),TEXT("定位 / 返回")))]
            +SHorizontalBox::Slot().AutoWidth().Padding(2,0)
                [When([this]{return bPositioning;},Button(TEXT("返回草案"),[this]{PositionDraft();},Compact))]
            +SHorizontalBox::Slot().AutoWidth().Padding(2,0)
                [When([this]{return bPositioning && bPositionChosen;},Button(TEXT("确认放入"),[this]{CommitDraft();},Primary))];
        Add(When([this]{return IsDraft();},Draft));
    }
    Add(When([this]{return Desk.Center()>620 || !IsDraft();},
        SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth().Padding(10,0)[Bar(2,14,Signal)]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Dynamic([this]{return ToolTitle();},9,Ink,true)]),FMargin(0,0,10,0));
    Add(Side(true));
    return SNew(SBox).HeightOverride(35)[Tile(Paper,Row,FMargin(5,0))];
}

TSharedRef<SWidget> FLLSession::ViewBar()
{
    using namespace LLUI;
    auto Three=[this]{PerspectiveView();FocusCanvas();};
    auto Top=[this]{TopView();FocusCanvas();};
    auto IsTop=[this]{return ViewAngle().Pitch<=-89.;};
    auto FocusOn=[this]{Action(EKeys::F,false);FocusCanvas();};
    auto Center=[this]{Home();FocusCanvas();};
    auto Row=SNew(SHorizontalBox)
        +SHorizontalBox::Slot().AutoWidth()[Button(TEXT("三维"),Three,Segment,[IsTop]{return !IsTop();},TEXT("Three"),{},TEXT("回到三维视角，保留当前焦点与距离"))]
        +SHorizontalBox::Slot().AutoWidth()[Button(TEXT("俯视"),Top,Segment,IsTop,TEXT("Plan"),{},TEXT("从上方查看布局"),TEXT("LL.View.Top"))]
        +SHorizontalBox::Slot().AutoWidth().Padding(8,0,0,0)[Button(TEXT("网格"),[this]{bGridVisible=!bGridVisible;},Ribbon,
            [this]{return bGridVisible;},TEXT("Grid"),{},TEXT("显示或隐藏网格，保留当前吸附间距"))]
        +SHorizontalBox::Slot().AutoWidth().Padding(3,0,0,0)
        [When([this]{return Desk.Center()>460;},Button(TEXT("轮廓"),[this]{Desk.bEdges=!Desk.bEdges;},Ribbon,
            [this]{return Desk.bEdges;},TEXT("Box"),{},TEXT("描出白盒的真实折边，选中件保留黄色描边"),TEXT("LL.Edges")))]
        +SHorizontalBox::Slot().FillWidth(1)[SNew(SSpacer)]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,8,0)
            [When([this]{return Desk.Center()>685;},Dynamic([this]{
                return bOnPlane?FString(TEXT("局部工作面")):FString::Printf(TEXT("基准面  Z  %lld cm"),FMath::RoundToInt(Ground));
            },9,Muted))]
        +SHorizontalBox::Slot().AutoWidth().Padding(0,0,5,0)[Button(TEXT("居中"),Center,Ribbon,[]{return false;},
            TEXT("Fit"),{},TEXT("复位到初始视角    Home"),TEXT("复位"))]
        +SHorizontalBox::Slot().AutoWidth()[SNew(SBox).IsEnabled_Lambda([this]{return !bPositioning;})
            [Button(TEXT("聚焦"),FocusOn,Ribbon,[]{return false;},TEXT("Focus"),TEXT("F"),TEXT("聚焦选中白盒，未选中时显示全部"))]];
    return SNew(SBox).HeightOverride(42)[Tile(Paper,Row,FMargin(9,6))];
}

TSharedRef<SWidget> FLLSession::WorkView()
{
    using namespace LLUI;
    // 给右侧清单预留空间，材质选择和底部删除按钮保持可用。
    auto Covered=[this]{
        const float Right=Desk.Visible(true)?Desk.Size(true)+8.f:1.f;
        return Codex.bOpen?FMath::Max(0.f,EditorChatEdge-Right):0.f;
    };
    // Slate 对居中槽直接加减边距，中心向左平移遮挡宽度的一半。
    auto CenterShift=[Covered]{return .5f*Covered();};
    auto Space=[this]{return Codex.bOpen?Desk.Width-EditorChatEdge-ChatLeftEdge(Desk):Desk.Center();};
    auto Badge=Bevel(Paper,SNew(SHorizontalBox)
        +SHorizontalBox::Slot().AutoWidth()[Tile(Ink,SNew(SBox).WidthOverride(32).HeightOverride(31)
            .VAlign(VAlign_Center).HAlign(HAlign_Center)[Dynamic([this]{return bField?TEXT("03"):IsDraft()&&!bPositioning?TEXT("01"):TEXT("02");},9,Signal,true)])]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(9,0,7,0)
            [Dynamic([this]{return bField?TEXT("现场编辑"):bPositioning?TEXT("草案落位"):IsDraft()?TEXT("白盒草案"):TEXT("关卡白盒");},9.5f,Ink,true)]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,14,0)
            [Dynamic([this]{return bField?TEXT("LIVE"):bPositioning?TEXT("PLACE"):IsDraft()?TEXT("DRAFT"):TEXT("LEVEL");},8,Muted,true)]);
    auto Scene=SNew(SOverlay).Visibility(EVisibility::SelfHitTestInvisible).Clipping(EWidgetClipping::ClipToBounds)
        +SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Top)
            .Padding(TAttribute<FMargin>::CreateLambda([CenterShift]{return FMargin(0,14,CenterShift(),0);}))
            [When([this]{return Page!=ELLPage::Finish && !bPositioning;},MaterialBar())]
        +SOverlay::Slot().HAlign(HAlign_Left).VAlign(VAlign_Top).Padding(15,15,0,0)
            [When([this,Space]{return Space()>670 || Page==ELLPage::Finish;},SNew(SBox).Visibility(EVisibility::HitTestInvisible)[Badge])]
        +SOverlay::Slot().HAlign(HAlign_Right).VAlign(VAlign_Top)
            .Padding(TAttribute<FMargin>::CreateLambda([Covered]{return FMargin(0,15,15+Covered(),0);}))
            [SNew(SOverlay)
                +SOverlay::Slot()[When([this]{return !Desk.bSolo;},Pin(TEXT("LL.Expand"),TEXT("Expand"),TEXT("收起两栏    F4"),[this]{Desk.bSolo=true;FocusCanvas();}))]
                +SOverlay::Slot()[When([this]{return Desk.bSolo;},Pin(TEXT("LL.Restore"),TEXT("Restore"),TEXT("恢复两栏    F4"),[this]{Desk.bSolo=false;FocusCanvas();}))]]
        +SOverlay::Slot().HAlign(HAlign_Left).VAlign(VAlign_Bottom).Padding(15,0,0,64)
            [When([this]{return Desk.Height>680 && !bPressed && Desk.Total>0 && !bPositioning;},
                SNew(SBox).Visibility(EVisibility::HitTestInvisible)[Tile(Mid,Tile(FLinearColor(1,1,1,.87f),
                    Dynamic([this]{return CountText();},8.5f,Coal),FMargin(8,5)),FMargin(2,0,0,0))])]
        +SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Bottom)
            .Padding(TAttribute<FMargin>::CreateLambda([CenterShift]{return FMargin(0,0,CenterShift(),14);}))
        [SNew(SVerticalBox)
            +SVerticalBox::Slot().AutoHeight()[When([this]{return !bPositioning && !bConfirmTool && !bPending && Page!=ELLPage::Finish;},DrawBar())]
            +SVerticalBox::Slot().AutoHeight()[When([this]{return bConfirmTool;},
                SNew(SBox).WidthOverride(276)[Bevel(Ink,Pair(Button(TEXT("取消"),[this]{CancelStroke();},Dark),
                    Button(TEXT("确认运算"),[this]{ConfirmStroke();},Primary)),FMargin(6,4,8,4))])]];
    if(!bField)EditOverlays=Scene;
    return SNew(SVerticalBox).Visibility(EVisibility::SelfHitTestInvisible)
        +SVerticalBox::Slot().AutoHeight()[Breadcrumb()]
        +SVerticalBox::Slot().AutoHeight()[HorizontalRule(Well)]
        +SVerticalBox::Slot().AutoHeight()[ViewBar()]
        +SVerticalBox::Slot().AutoHeight()[HorizontalRule()]
        +SVerticalBox::Slot().FillHeight(1)[Scene]
        +SVerticalBox::Slot().AutoHeight()[HorizontalRule()]
        +SVerticalBox::Slot().AutoHeight()[SNew(SBox).HeightOverride(43)[Tile(Paper,PromptBar(),FMargin(10,5))]];
}
