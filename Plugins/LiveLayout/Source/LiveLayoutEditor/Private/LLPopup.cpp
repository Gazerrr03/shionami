#include "LLUI.h"

TSharedRef<SWidget> FLLSession::Popups()
{
    using namespace LLUI;
    using EPopup=FLLWorkspace::EPopup;
    auto CloseMenu=[this]{Popup(EPopup::None);};
    auto File=SNew(SVerticalBox);
    auto Item=[&](FString Title,FString Art,FString Key,FAction Run,FState Available=[]{return true;})
    {
        File->AddSlot().AutoHeight()[When(Available,Button(Title,[Run,CloseMenu]{CloseMenu();Run();},DropItem,
            []{return false;},Art,Key,{},TEXT("LL.File.")+Title))];
    };
    if(!bField)
    {
        Item(TEXT("空白草案"),TEXT("Plus"),{},[this]{BeginDraft();},[this]{return !IsDraft();});
        Item(TEXT("打开双环高堡"),TEXT("Sample"),{},[this]{OpenCourse();},[this]{return !IsDraft() || (!Course.Active() && Desk.Total==0);});
        Item(TEXT("暂存草案"),TEXT("Save"),TEXT("Ctrl + S"),[this]{Edit(TEXT("save"));},[this]{return IsDraft() && !bPositioning;});
        Item(TEXT("保存关卡"),TEXT("Save"),TEXT("Ctrl + S"),[this]{Edit(TEXT("save"));},[this]{return !IsDraft();});
        Item(TEXT("管理草案"),TEXT("Folder"),{},[this]{Desk.Left=FLLWorkspace::EDock::Drafts;Desk.Reveal(false);});
        File->AddSlot().AutoHeight().Padding(0,4)[HorizontalRule()];
    }
    Item(TEXT("恢复默认布局"),TEXT("Restore"),{},[this]{Desk.ResetRails();});
    Item(TEXT("键鼠操作"),TEXT("Tools"),TEXT("F1"),[this]{Popup(FLLWorkspace::EPopup::Keys);});
    File->AddSlot().AutoHeight().Padding(0,4)[HorizontalRule()];
    if(bField)Item(TEXT("结束试跑"),TEXT("Exit"),{},[this]{GEditor->RequestEndPlayMap();});
    // 等 Slate 分发完鼠标抬起事件，再拆除所在的覆盖层并交还键盘焦点。
    else Item(TEXT("返回 UE"),TEXT("Exit"),{},[this]{bReturnRequested=true;});

    auto HelpList=SNew(SVerticalBox);
    auto Add=[&](FLLWidget W,FMargin Gap=FMargin(0)){HelpList->AddSlot().AutoHeight().Padding(Gap)[W];};
    Add(Tile(Ink,SNew(SHorizontalBox)
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,9,0)[Icon(TEXT("Tools"),18,Signal)]
        +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center)[Label(TEXT("键鼠操作"),12,Paper)]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,12,0)[Label(TEXT("SHORTCUTS"),8,Steel,true,160)]
        +SHorizontalBox::Slot().AutoWidth()[Pin(TEXT("LL.CloseKeys"),TEXT("Close"),TEXT("关闭   Esc"),CloseMenu,DarkIcon)],FMargin(15,8,7,8)));
    auto Key=[&](const TCHAR* Help,const TCHAR* Code)
    {
        Add(SNew(SHorizontalBox)
            +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center)[Label(Help,10,Coal,false)]
            +SHorizontalBox::Slot().AutoWidth()[Tile(Soft,Label(Code,9,Ink),FMargin(8,4))],FMargin(18,2));
    };
    Add(Section(TEXT("视口与绘制"),TEXT("EDIT")),FMargin(18,15,18,8));
    Key(TEXT("旋转 / 平移 / 缩放"),TEXT("右键 / 中键 / 滚轮"));
    Key(TEXT("自由飞行 / 升降 / 加速"),TEXT("右键 + WASD / Q E / Shift"));
    Key(TEXT("聚焦选中或全部 / 复位"),TEXT("F / Home"));
    Key(TEXT("选择 / 体块 / 轮廓"),TEXT("1 / 2 / 3"));
    Key(TEXT("调节高度 / 复制 / 删除"),TEXT("Q E / Ctrl + D / Delete"));
    Key(TEXT("确认操作 / 取消"),TEXT("Enter / Esc"));
    Key(TEXT("撤销 / 重做 / 保存或暂存"),TEXT("Ctrl + Z / Y / S"));
    Key(TEXT("键鼠操作 / 收起或恢复两栏"),TEXT("F1 / F4"));
    Add(HorizontalRule(),FMargin(0,12,0,10));
    Add(Section(TEXT("试跑与现场编辑"),TEXT("PLAY")),FMargin(18,0,18,7));
    Key(TEXT("进入试跑 / 现场编辑 / 结束"),TEXT("F6 / Tab / Esc"));
    Key(TEXT("Codex 对话 / 确认修改 / 收起"),TEXT("Enter / Ctrl+Enter / Esc"));
    Key(TEXT("固定试跑对话记录"),TEXT("F3"));
    Key(TEXT("试跑中切换白盒 / 尺寸网格 / 分类分色"),TEXT("I"));
    Key(TEXT("自动跑图 / 接管"),TEXT("F7"));
    Key(TEXT("移动 / 跳跃 / 冲刺"),TEXT("WASD / 空格 / Shift"));
    Key(TEXT("抓边 / 横移转角 / 松手"),TEXT("W / A D / S"));
    Key(TEXT("视角 / 切肩 / 标记起点 / 重跑"),TEXT("V / B / P / T"));
    Key(TEXT("冲刺 / 跳跃 / 攀爬开关"),TEXT("1 / 2 / 3"));
    Key(TEXT("记卡点 / 显隐指引 / 换线"),TEXT("K / M / N"));
    Key(TEXT("高度 / 宽度 / 放平台 / 删除 / 撤销"),TEXT("Q E / F C / R / X / Z"));
    Add(Note(Hint([]{return FString(TEXT("能力以试跑预设为准。现场改动在结束后逐项审查。"));},Ink)),FMargin(18,12,18,16));

    auto Snap=SNew(SVerticalBox);
    for(int N:{5,10,25,50,100})
        Snap->AddSlot().AutoHeight()[Button(FString::Printf(TEXT("%d cm"),N),[this,N,CloseMenu]{Grid=N;CloseMenu();},
            DropItem,[this,N]{return Grid==N;},TEXT("Grid"),{},TEXT("设定平面吸附和高度步长"),FString::Printf(TEXT("LL.Snap.%d"),N))];
    auto Card=[](FLLWidget Body){return Tile(Signal,Tile(Rule,Tile(Paper,Body,FMargin(5)),FMargin(1,0,1,1)),FMargin(0,3,0,0));};
    return When([this]{return Desk.Popup!=EPopup::None;},
        SNew(SOverlay).Visibility(EVisibility::SelfHitTestInvisible)
        +SOverlay::Slot()[SNew(SBorder).BorderImage(Brush()).BorderBackgroundColor_Lambda([this]{
            return Desk.Popup==EPopup::Keys?FLinearColor(.012f,.013f,.013f,.44f):FLinearColor::Transparent;})
            .OnMouseButtonDown_Lambda([CloseMenu](const FGeometry&,const FPointerEvent&){CloseMenu();return FReply::Handled();})]
        +SOverlay::Slot().HAlign(HAlign_Left).VAlign(VAlign_Top).Padding(147,53,0,0)
            [When([this]{return Desk.Popup==EPopup::File;},SNew(SBox).WidthOverride(218)[Card(File)])]
        +SOverlay::Slot().HAlign(HAlign_Left).VAlign(VAlign_Bottom).Padding(TAttribute<FMargin>::CreateLambda([this]{
            return FMargin(16+(Desk.Visible(false)?Desk.Size(false)+7:0),0,0,76);}))
            [When([this]{return Desk.Popup==EPopup::Snap;},SNew(SBox).WidthOverride(117)[Card(Snap)])]
        +SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Center)
            [When([this]{return Desk.Popup==EPopup::Keys;},SNew(SBox).WidthOverride(484).MaxDesiredHeight_Lambda([this]{
                return FOptionalSize(FMath::Min(655.f,Desk.Height-34));})[Tile(Ink,Tile(Paper,Scroll(HelpList,FMargin(0))),FMargin(1))])]);
}
