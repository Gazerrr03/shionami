#include "LLUI.h"

FString FLLSession::Status() const
{
    if (FPlatformTime::Seconds() < NoticeTime) return Notice;
    if (bPositioning) return TEXT("在宿主场景中点击落位点     Enter 放入草案    Esc 返回预览");
    if (bPending) return TEXT("采纳后可撤销，放弃会清除本局白盒修改");
    if (Mode>=ELLTool::Plane) return ModelHint();
    switch (Mode)
    {
    case ELLTool::Pick: return TEXT("点选或拖动白盒     Q / E  调整高度     Ctrl+D  复制     Delete  删除");
    case ELLTool::Path: return FString::Printf(TEXT("已放 %d 点     点首点或回车闭合     Ctrl+Z  撤点     Esc  取消"),Points.Num());
    case ELLTool::Ramp: return TEXT("拖出坡面底边范围，沿 Y 正方向升高，选中后可旋转");
    case ELLTool::Cut: return TEXT("选中平台后，按住左键画一条贯穿平台的直线");
    case ELLTool::Door: return TEXT("拖出一段长于 150 cm 的墙，自动留出可通行的门洞");
    case ELLTool::Spawn: return TEXT("点选地面放置起点，按住拖动指定出发方向，单击默认朝向 +X");
    default: return TEXT("左键拖出底面，单击放置默认体块     1  选择     2  体块     3  轮廓");
    }
}

FString FLLSession::Selection() const
{
    if (const auto* A = Selected())
    {
        const auto D=Metrics(A);
        const auto& S=A->Shape;
        const TCHAR* Name=S.IsLandscape()?TEXT("原生地形"):S.Cells?TEXT("地块"):S.bRamp?TEXT("坡道"):S.bDoor?TEXT("门洞墙"):S.Modifiers.Num()?TEXT("组合实体"):TEXT("白盒");
        if(const FString* Label=Course.Names.Find(S.Id))Name=**Label;
        return FString::Printf(TEXT("%s   ·   %s%s\n%.0f × %.0f × %.0f cm"),Name,*S.Id.ToString().Left(8),S.bProtected?TEXT("  已保护"):TEXT(""),D.X,D.Y,D.Z);
    }
    return FString::Printf(TEXT("新建高度   %.0f cm\n吸附间距   %.0f cm"),Height,Grid);
}

TSharedRef<SWidget> FLLSession::Sidebar(bool Right)
{
    using namespace LLUI;
    using EDock=FLLWorkspace::EDock;
    auto Tabs=SNew(SHorizontalBox);
    auto Pages=SNew(SVerticalBox);
    auto Part=[&Pages](FLLWidget W){Pages->AddSlot().FillHeight(1)[W];};
    if(!Right)
    {
        auto Tab=[this,&Tabs](const TCHAR* Title,const TCHAR* Art,EDock Id){
            Tabs->AddSlot().FillWidth(1)[Button(Title,[this,Id]{
                if(Id==FLLWorkspace::EDock::Drafts)ListDrafts();
                Desk.Left=Id;Desk.LastRead=0;FocusCanvas();
            },Dock,[this,Id]{return Desk.Left==Id;},Art)];
        };
        Tab(TEXT("场景"),TEXT("Scene"),EDock::Scene);
        Tab(TEXT("工具"),TEXT("Tools"),EDock::Tools);
        if(!bField)Tab(TEXT("草案"),TEXT("Folder"),EDock::Drafts);
        else if(Desk.Left==EDock::Drafts)Desk.Left=EDock::Tools;
        Part(When([this]{return Desk.Left==EDock::Scene;},Scroll(SceneList())));
        auto PageSlot=[this,&Part](ELLPage Id,FLLWidget W){
            Part(When([this,Id]{return Desk.Left==EDock::Tools && Page==Id;},Scroll(W)));
        };
        PageSlot(ELLPage::Build,BuildTools());
        PageSlot(ELLPage::Model,ModelTools(false));
        PageSlot(ELLPage::Terrain,ModelTools(true));
        PageSlot(ELLPage::Play,RunTools());
        PageSlot(ELLPage::Assistant,AssistantTools());
        if(!bField)
        {
            PageSlot(ELLPage::Finish,FinishTools());
            Part(When([this]{return Desk.Left==EDock::Drafts;},Scroll(DraftTools())));
        }
    }
    else
    {
        Tabs->AddSlot().FillWidth(1)[Button(TEXT("属性"),[this]{Desk.bRunTab=false;FocusCanvas();},Dock,[this]{return !Desk.bRunTab;})];
        Tabs->AddSlot().FillWidth(1)[Button(TEXT("试跑预设"),[this]{Desk.bRunTab=true;FocusCanvas();},Dock,[this]{return Desk.bRunTab;})];
        Part(When([this]{return !Desk.bRunTab;},Scroll(Inspector())));
        Part(When([this]{return Desk.bRunTab;},Scroll(QuickRun())));
    }
    return Tile(Paper,SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[Tile(Pale,Tabs,FMargin(8,0))]
        +SVerticalBox::Slot().AutoHeight()[HorizontalRule()]
        +SVerticalBox::Slot().FillHeight(1)[Pages]);
}

TSharedRef<SWidget> FLLSession::Inspector()
{
    using namespace LLUI;
    auto Cmd = [this](const TCHAR* Name,FString Op,EFace Face=White){return Button(Name,[this,Op]{Edit(Op);},Face);};
    auto Right=SNew(SVerticalBox);
    auto Row=[&Right](FLLWidget Widget,FMargin Pad=FMargin(0,1)){Right->AddSlot().AutoHeight().Padding(Pad)[Widget];};
    auto Split=[&]{Row(HorizontalRule(),FMargin(-15,16,-12,16));};
    Row(ProblemTools(),FMargin(0));
    Row(Section(TEXT("当前选择"),TEXT("INSPECT")),FMargin(0,0,0,12));
    Row(When([this]{return Selected()!=nullptr;},Note(Dynamic([this]{return Selection();},10,Ink,true))));
    Row(When([this]{return !Selected();},SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Left)[Tile(Shell,Dynamic([this]{return ToolTitle();},9,Coal,true),FMargin(6,3))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,8,0,0)[Hint([this]{return FString(TEXT("未选择白盒。按 1 切换到选择工具，或在场景目录中定位。"));})]));
    Split();
    Row(When([this]{return !Selected();},Section(TEXT("搭建参数"),TEXT("CM"))),FMargin(0,0,0,0));
    Row(When([this]{return Selected()!=nullptr;},Section(TEXT("尺寸与变换"),TEXT("CM"))),FMargin(0,0,0,9));
    auto Value=SNew(SEditableTextBox).Style(EntryStyle()).Font(Font(10,false))
        .SelectAllTextWhenFocused(true).RevertTextOnEscape(true)
        .Text_Lambda([this]{const auto* A=Selected();return FText::AsNumber(A?A->Shape.Height:Height,&FNumberFormattingOptions::DefaultNoGrouping());})
        .OnTextCommitted_Lambda([this](const FText& Text,ETextCommit::Type How)
        {
            if (How==ETextCommit::OnCleared || Busy()) return;
            double H=0.;
            if(!LexTryParseString(H,*Text.ToString()) || !FMath::IsFinite(H) || H<1 || H>100000) {Report(TEXT("高度范围为 1 至 100000 厘米"));return;}
            if(auto* A=Selected())
            {
                if (FMath::IsNearlyEqual(H,A->Shape.Height)) return;
                auto S=bPlaying?Live:FLLCommands::Snapshot(Current());
                if (!S.Contains(Chosen)) return;
                S[Chosen].Shape.Height=H;
                Change(MoveTemp(S),Chosen);
            }
            else Height=H;
        });
    Row(Measures());
    Row(SNew(SHorizontalBox).Visibility_Lambda([this]{return Selected()?EVisibility::Collapsed:EVisibility::Visible;})
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,10,0)[Label(TEXT("新建高度"))]
        +SHorizontalBox::Slot().FillWidth(1)[Value]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(7,0,0,0)[Label(TEXT("cm"),9,Muted)],FMargin(0,3,0,6));
    Row(Pair(Button(TEXT("降低"),[this]{Edit(TEXT("down"));},White,[]{return false;},{},TEXT("Q")),
        Button(TEXT("增高"),[this]{Edit(TEXT("up"));},White,[]{return false;},{},TEXT("E"))));
    auto Actions=SNew(SVerticalBox).Visibility_Lambda([this]
    {
        const auto* Block=Selected();
        return Block && !Block->Shape.IsLandscape()?EVisibility::Visible:EVisibility::Collapsed;
    });
    Actions->AddSlot().AutoHeight()[Pair(Cmd(TEXT("收窄"),TEXT("narrow")),Cmd(TEXT("加宽"),TEXT("wide")))];
    Actions->AddSlot().AutoHeight()[Pair(Cmd(TEXT("下移"),TEXT("sink")),Cmd(TEXT("上移"),TEXT("lift")))];
    Actions->AddSlot().AutoHeight()[Pair(Cmd(TEXT("旋转 90°"),TEXT("rotate")),Cmd(TEXT("开 / 封洞"),TEXT("door")))];
    Actions->AddSlot().AutoHeight()[Pair(Cmd(TEXT("复制"),TEXT("copy")),Cmd(TEXT("删除"),TEXT("delete")))];
    Row(Actions);

    Split();
    Row(Section(TEXT("网格吸附"),TEXT("SNAP · CM")),FMargin(0,0,0,11));
    auto Steps=SNew(SHorizontalBox);
    for(int N:{5,10,25,50,100})
        Steps->AddSlot().FillWidth(1).Padding(N==5?0:4,0,0,0)
        [Button(FString::FromInt(N),[this,N]{Grid=N;},White,[this,N]{return Grid==N;})];
    Row(Steps);
    Row(Note(Hint([this]{return FString::Printf(TEXT("每次调整 %.0f cm，Q / E 降低或增高。"),Grid);},Coal)),FMargin(0,9,0,0));
    Split();
    Row(Section(TEXT("试跑起点"),TEXT("START")),FMargin(0,0,0,11));
    Row(Dynamic([this]{return bSpawnMarked?FString::Printf(TEXT("已标记     朝向 %.0f°"),SpawnLook.Yaw):FString(TEXT("默认起点"));},10,Ink,true));
    Row(Dynamic([this]{return FString::Printf(TEXT("X  %lld     Y  %lld     Z  %lld   cm"),FMath::RoundToInt(Spawn.X),FMath::RoundToInt(Spawn.Y),FMath::RoundToInt(Spawn.Z));},9,Muted),FMargin(0,5,0,7));
    Row(Pair(Button(TEXT("设置起点"),[this]{
        if(!Points.IsEmpty() || bPositioning || bConfirmTool){Report(TEXT("请先结束当前操作"));return;}
        if(Page!=ELLPage::Build)SetPage(ELLPage::Build);
        Tool(ELLTool::Spawn);FocusCanvas();
    },White,[this]{return Mode==ELLTool::Spawn;},TEXT("Spawn")),Button(TEXT("聚焦起点"),[this]{
        if(!bPositioning){Focus=Spawn;Distance=1400.;Navigate(FVector2D::ZeroVector,false,0.);}
    })));
    Row(Hint([this]{return FString(TEXT("点选平台，拖动指定出发方向。"));}),FMargin(0,5,0,0));
    return Right;
}

TSharedRef<SWidget> FLLSession::QuickRun()
{
    using namespace LLUI;
    auto Right=SNew(SVerticalBox);
    auto Row=[&Right](FLLWidget Widget,FMargin Pad=FMargin(0,1)){Right->AddSlot().AutoHeight().Padding(Pad)[Widget];};
    Row(Section(TEXT("试跑预设"),TEXT("PRESET")),FMargin(0,0,0,11));
    auto Profile=[this](const TCHAR* TitleText,int N){return Button(TitleText,[this,N]{Preset(N);},White,[this,N]{
        return RunConfig.PresetIndex()==N;
    });};
    Row(Pair(Profile(TEXT("步行观察"),0),Profile(TEXT("跑跳"),1)));
    Row(Pair(Profile(TEXT("只翻越"),2),Profile(TEXT("完整攀爬"),3)));
    Row(HorizontalRule(),FMargin(-15,16,-12,16));
    Row(Section(TEXT("快捷开关"),TEXT("ABILITIES")));
    Row(Dynamic([this]{return Walker.IsValid() && Walker->IsConfigPending()?FString(TEXT("配置已更改，落稳后生效")):FString(TEXT("黄色开启    灰色需先开启主项"));},9,Muted,false),FMargin(0,10,0,5));
    Row(Pair(SNew(SBox).IsEnabled_Lambda([this]{return RunConfig.bRun;}).ToolTipText(FText::FromString(TEXT("冲刺需要在跑图设置中开启跑步")))
             [Button(TEXT("冲刺"),[this]{SetMode(0);},Flag,[this]{return RunConfig.bRun && RunConfig.bSprint;})],
             Button(TEXT("跳跃"),[this]{SetMode(1);},Flag,[this]{return RunConfig.bJump;})));
    Row(Button(TEXT("攀爬与翻越"),[this]{SetMode(2);},Flag,[this]{return RunConfig.bClimb;}));

    Row(Button(TEXT("跑图设置"),[this]{SetPage(ELLPage::Play);},White,[]{return false;},TEXT("Tools"),{},TEXT("查看全部能力、相机和运动参数")),FMargin(0,6,0,0));
    Row(HorizontalRule(),FMargin(-15,16,-12,16));
    Row(Section(TEXT("操作提示"),TEXT("PLAY")),FMargin(0,0,0,12));
    Row(Note(Hint([this]{
        const auto P=EffectiveRun();
        FString Info=TEXT("WASD 移动");
        if(P.bJump) Info+=TEXT("，空格跳跃");
        if(P.bSprint) Info+=TEXT("，Shift 冲刺");
        Info+=TEXT("。");
        if(P.bWall)Info+=P.bHang?TEXT("靠近边缘按住 W 抓边。"):TEXT("靠近墙面按住 W 翻越。");
        if(P.bHang)
        {
            if(P.bShimmy) Info+=TEXT("A / D 横移。");
            if(P.bMantle) Info+=TEXT("W 或空格翻上。");
            Info+=TEXT("S 松手。");
        }
        return Info;
    },Ink)));
    Row(Hint([]{return FString(TEXT("Tab 切换现场编辑，Esc 结束试跑。"));}),FMargin(0,10,0,2));
    return Right;
}

TSharedRef<SWidget> FLLSession::ReviewDialog()
{
    using namespace LLUI;
    auto ReviewCard=SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[Tile(Ink,SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,9,0)[Icon(TEXT("Route"),19,Signal)]
            +SHorizontalBox::Slot().FillWidth(1)[Label(TEXT("试跑结束  ·  变更审查"),12,Paper)]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Label(TEXT("REVIEW"),8,Signal,true,140)],FMargin(18,15))]
        +SVerticalBox::Slot().AutoHeight().Padding(18,16)[Dynamic([this]{
            int A=0,D=0,M=0;
            for (auto Id:FLLCommands::Changes(Base,Live))
                if(!Base.Contains(Id))++A; else if(!Live.Contains(Id))++D; else ++M;
            return FString::Printf(TEXT("新增 %d 件     修改 %d 件     删除 %d 件\n%s"),A,M,D,
                IsDraft()?TEXT("采纳只更新临时草案，宿主关卡不会改变。"):TEXT("采纳后会更新当前关卡，可一次撤销。"));
        },11)]
        +SVerticalBox::Slot().AutoHeight().Padding(18,0,18,6)[Note(
            SNew(SBox).MaxDesiredHeight(184.f)[Scroll(Hint([this]{return ReviewDetail();},Ink),FMargin(0))])]
        +SVerticalBox::Slot().AutoHeight().Padding(18,0)[Pair(Button(TEXT("上一件"),[this]{ReviewStep(-1);}),Button(TEXT("下一件"),[this]{ReviewStep(1);}))] 
        +SVerticalBox::Slot().AutoHeight().Padding(18,0)[Pair(Button(TEXT("保留这组编辑版"),[this]{Review(false,false,false);}),Button(TEXT("采纳这组现场版"),[this]{Review(false,true,false);}))] 
        +SVerticalBox::Slot().AutoHeight().Padding(18,2,18,12)[Button(TEXT("合并这组的独立改动"),[this]{Review(false,true,true);},Dark)]
        +SVerticalBox::Slot().AutoHeight().Padding(18,0,18,16)[Pair(Button(TEXT("放弃剩余修改"),[this]{Accept(false);}),Button(TEXT("全部采纳"),[this]{Accept(true);},Primary))];

    return Tile(FLinearColor(0.01f,0.012f,0.013f,.48f),
        SNew(SBox).HAlign(HAlign_Center).VAlign(VAlign_Center)
        [SNew(SBox).WidthOverride(506)[Tile(Ink,Tile(Paper,ReviewCard),FMargin(1))]]);
}

FString FLLSession::PlayStatus() const
{
    if(!Walker.IsValid())return TEXT("正在准备试跑");
    return FString::Printf(TEXT("%s    /    %s    ·    %s"),*Walker->RunnerLabel(),
        Walker->IsConfigPending()?TEXT("落稳后更新"):*FLLProfile::Title(RunConfig.PresetIndex()),
        Walker->IsFirstPerson()?TEXT("第一人称"):Walker->ActiveCamera().bLeft?TEXT("左肩"):TEXT("右肩"));
}

TSharedRef<SWidget> FLLSession::Hud()
{
    using namespace LLUI;
    auto Legend=[](FString Key,FString Name,bool Emphasis=false)
    {
        return SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Tile(Emphasis?Signal:Divider,
                Label(Key,9,Emphasis?Ink:Paper),FMargin(6,3))]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(6,0,0,0)
                [Label(Name,9.5f,Emphasis?Signal:Paper,Emphasis)];
    };
    auto Ability=[this](int I,FString Name)
    {
        auto State=[this,I]{if(!Walker.IsValid())return false;const auto& A=Walker->ActiveProfile();
            return I==1?A.bSprint:I==2?A.bJump:A.bClimb;};
        return SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
                [SNew(SBorder).BorderImage(Brush()).BorderBackgroundColor_Lambda([State]{return State()?Signal:Steel;})
                    .Padding(5,1)[Label(FString::FromInt(I),9)]]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(5,0,0,0)
                [Dynamic([Name,State]{return Name+(State()?TEXT(" 开"):TEXT(" 关"));},9.5f,Coal)];
    };
    auto TopLeft=SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Left)
        [Bevel(Ink,SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth()[Tile(Signal,Icon(TEXT("Route"),18),FMargin(9))]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(10,0)[Label(TEXT("试跑"),10.5f,Signal)]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,16,0)[Dynamic([this]{return PlayStatus();},9.5f,Paper)])]
        +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Left).Padding(0,5,0,0)
        [Bevel(Paper,SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth()[Ability(1,TEXT("冲刺"))]
            +SHorizontalBox::Slot().AutoWidth().Padding(14,0)[Ability(2,TEXT("跳跃"))]
            +SHorizontalBox::Slot().AutoWidth()[Ability(3,TEXT("攀爬"))],FMargin(9,7,15,7))];
    TopLeft->AddSlot().AutoHeight().HAlign(HAlign_Left).Padding(0,5,0,0)
        [When([this]{return Course.Active() && Course.bGuide;},
            Bevel(Ink,SNew(SVerticalBox)
            +SVerticalBox::Slot().AutoHeight()[Dynamic([this]{return Course.RouteLabel;},10,Signal,true)]
            +SVerticalBox::Slot().AutoHeight().Padding(0,4,0,0)[Dynamic([this]{return Course.Direction;},9.5f,Paper)],FMargin(12,8,16,8)))];
    auto TopRight=Bevel(Ink,SNew(SHorizontalBox)
        +SHorizontalBox::Slot().AutoWidth()[Legend(TEXT("Enter"),TEXT("Codex    F3  记录"),true)]
        +SHorizontalBox::Slot().AutoWidth().Padding(14,0,0,0)[Legend(TEXT("I"),TEXT("材质"))]
        +SHorizontalBox::Slot().AutoWidth().Padding(14,0,0,0)[Legend(TEXT("F7"),TEXT("自动跑图"))]
        +SHorizontalBox::Slot().AutoWidth().Padding(14,0,0,0)[Legend(TEXT("Tab"),TEXT("现场编辑"),true)]
        +SHorizontalBox::Slot().AutoWidth().Padding(14,0,0,0)[Legend(TEXT("Esc"),TEXT("结束"))],FMargin(9,7,16,7));
    auto Bottom=SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Right).Padding(0,0,0,7)
        [Bevel(Signal,Dynamic([this]{
            return Pilot.bActive?Pilot.Message:FPlatformTime::Seconds()<NoticeTime?Notice:Walker.IsValid()?Walker->TraversalHint():FString();
        },10,Ink,true),FMargin(14,7,18,7))]
        +SVerticalBox::Slot().AutoHeight()
        [Bevel(Ink,SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth()[Legend(TEXT("Q / E"),TEXT("高度"))]
            +SHorizontalBox::Slot().AutoWidth().Padding(13,0)[Legend(TEXT("F / C"),TEXT("宽度"))]
            +SHorizontalBox::Slot().AutoWidth()[Legend(TEXT("R"),TEXT("放平台"))]
            +SHorizontalBox::Slot().AutoWidth().Padding(13,0)[Legend(TEXT("X"),TEXT("删除"))]
            +SHorizontalBox::Slot().AutoWidth()[Legend(TEXT("Z"),TEXT("撤销"))],FMargin(9,8,16,8))];
    return SNew(SOverlay).Visibility(EVisibility::HitTestInvisible)
        +SOverlay::Slot().VAlign(VAlign_Top).HAlign(HAlign_Left).Padding(16)[TopLeft]
        +SOverlay::Slot().VAlign(VAlign_Top).HAlign(HAlign_Center).Padding(0,99,0,0)
            [When([this]{return Course.Active() && Course.bGuide && Course.bJumpNow;},
                Bevel(Signal,SNew(SHorizontalBox)
                    +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
                        [Tile(Ink,Label(TEXT("空格"),10,Paper),FMargin(9,4))]
                    +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(10,0,6,0)
                        [Label(TEXT("现在起跳"),12,Ink)],FMargin(6,6,12,6)))]
        +SOverlay::Slot().VAlign(VAlign_Top).HAlign(HAlign_Right).Padding(16)
        [When([this]{return !PlayChat.Open();},SNew(SVerticalBox)
            +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Right)[TopRight]
            +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Right).Padding(0,5,0,0)
            [Bevel(Paper,Label(TEXT("V 视角    B 切肩    P 起点    T 重跑    K 记卡点"),9,Coal),FMargin(10,7,15,7))])]
        +SOverlay::Slot().VAlign(VAlign_Top).HAlign(HAlign_Right).Padding(16,95,16,0)
            [When([this]{return !PlayChat.Open() && PlayChat.Visible(*this);},PlayChat.Banner(*this))]
        +SOverlay::Slot().VAlign(VAlign_Center).HAlign(HAlign_Center)
            [SNew(SOverlay)
                +SOverlay::Slot().VAlign(VAlign_Center).HAlign(HAlign_Center)[Bar(17,4,Ink)]
                +SOverlay::Slot().VAlign(VAlign_Center).HAlign(HAlign_Center)[Bar(4,17,Ink)]
                +SOverlay::Slot().VAlign(VAlign_Center).HAlign(HAlign_Center)[Bar(15,2,Signal)]
                +SOverlay::Slot().VAlign(VAlign_Center).HAlign(HAlign_Center)[Bar(2,15,Signal)]]
        +SOverlay::Slot().VAlign(VAlign_Bottom).HAlign(HAlign_Right).Padding(16)[When([this]{return !PlayChat.Open();},Bottom)];
}

TSharedRef<SWidget> FLLSession::PageBox(ELLPage PageId,TSharedRef<SWidget> Content)
{
    return SNew(SBox).Visibility_Lambda([this,PageId]{return Page==PageId?EVisibility::Visible:EVisibility::Collapsed;})[Content];
}

TSharedRef<SWidget> FLLSession::NumberControl(FString Caption,TFunction<double()> Read,TFunction<void(double)> Write,double Low,double High)
{
    using namespace LLUI;
    return SNew(SHorizontalBox)
        +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center)[Label(Caption)]
        +SHorizontalBox::Slot().AutoWidth().Padding(5,2)
        [SNew(SBox).WidthOverride(78)
            [SNew(SEditableTextBox).Style(EntryStyle()).Font(FCoreStyle::GetDefaultFontStyle("Bold",10))
            .SelectAllTextWhenFocused(true).RevertTextOnEscape(true)
            .Text_Lambda([Read]{return FText::FromString(FString::SanitizeFloat(Read(),0));})
            .OnTextCommitted_Lambda([this,Write,Read,Low,High](const FText& T,ETextCommit::Type Type)
            {
                if (Type==ETextCommit::OnCleared || !CanEditNow()) return;
                double N=0.;
                if (!LexTryParseString(N,*T.ToString()) || !FMath::IsFinite(N) || N<Low || N>High)
                {Report(FString::Printf(TEXT("请输入 %.1f 至 %.1f 之间的数值"),Low,High));return;}
                if (!FMath::IsNearlyEqual(Read(),N)) Write(N);
            })]];
}

TSharedRef<SWidget> FLLSession::ModelTools(bool Terrain)
{
    using namespace LLUI;
    auto List=SNew(SVerticalBox);
    auto Add=[&List](FLLWidget W,int Top=1){List->AddSlot().AutoHeight().Padding(0,Top,0,2)[W];};
    auto Pick=[this](const TCHAR* Name,ELLTool Id){return Button(Name,[this,Id]{Tool(Id);},White,[this,Id]{return Mode==Id;});};
    Add(Section(Terrain?TEXT("局部地形"):TEXT("实体建模"),Terrain?TEXT("TERRAIN"):TEXT("MODEL")));
    Add(Pair(Pick(TEXT("选择"),ELLTool::Pick),Button(TEXT("俯视"),[this]{TopView();})),10);
    if (Terrain)
    {
        Add(Pick(TEXT("新建地块"),ELLTool::Terrain));
        Add(NumberControl(TEXT("每边格数"),[this]{return TerrainCells;},[this](double N){TerrainCells=FMath::RoundToInt(N);},2,96));
        auto NativeBox=SNew(SVerticalBox)
            .Visibility_Lambda([this]{return !IsDraft() && (!bPlaying || Landscape.Selected.IsSet())?EVisibility::Visible:EVisibility::Collapsed;});
        if(!bPlaying) NativeBox->AddSlot().AutoHeight()[Pair(Pick(TEXT("选原生地形"),ELLTool::Landscape),
            Button(TEXT("解除选区"),[this]{Tool(ELLTool::Pick);Landscape.Reset();}))];
        NativeBox->AddSlot().AutoHeight().Padding(0,5,0,0)[Tile(Well,Dynamic([this]{return Landscape.Summary();},9,Muted),FMargin(8))];
        Add(NativeBox,12);
        Add(Section(TEXT("笔刷"),TEXT("BRUSH")),18);
        auto Brush=[this](const TCHAR* Name,ELLBrush B){return Button(Name,[this,B]{ChooseTerrainBrush(B);},White,[this,B]{return Mode==ELLTool::Sculpt && BrushMode==B;});};
        Add(Pair(Brush(TEXT("抬高"),ELLBrush::Raise),Brush(TEXT("压低"),ELLBrush::Lower)),7);
        Add(Pair(Brush(TEXT("平滑"),ELLBrush::Smooth),Brush(TEXT("整平"),ELLBrush::Level)));
        Add(NumberControl(TEXT("半径 cm"),[this]{return BrushRadius;},[this](double N){BrushRadius=N;},10,5000),10);
        Add(NumberControl(TEXT("强度 cm"),[this]{return BrushPower;},[this](double N){BrushPower=N;},1,500));
        Add(Tile(Well,Label(TEXT("地块保留独立网格。\n同间距的相邻地块\n可以跨边界连续绘制。"),10,Muted,false),FMargin(9)),15);
    }
    else
    {
        Add(Pair(Pick(TEXT("顶点"),ELLTool::Vertex),Pick(TEXT("边线"),ELLTool::Edge)));
        Add(Pair(Pick(TEXT("推拉"),ELLTool::Pull),Pick(TEXT("斜切"),ELLTool::Cut)));
        Add(NumberControl(TEXT("切面角度"),[this]{return SliceTilt;},[this](double N){SliceTilt=N;},-85,85));
        Add(Pick(TEXT("拾取工作面"),ELLTool::Plane),7);
        Add(Button(TEXT("恢复水平面"),[this]{bOnPlane=false;Tool(ELLTool::Pick);}));
        Add(Section(TEXT("挖孔"),TEXT("CUT")),16);
        Add(Pair(Pick(TEXT("画孔"),ELLTool::Stamp),Button(TEXT("贯穿"),[this]{bThrough=!bThrough;},White,[this]{return bThrough;})),6);
        Add(NumberControl(TEXT("深度 cm"),[this]{return ToolDepth;},[this](double N){ToolDepth=N;bThrough=false;},1,50000));
        Add(Section(TEXT("实体运算"),TEXT("SOLID")),15);
        auto Op=[this](const TCHAR* Name,ELLSolid Value){return Button(Name,[this,Value]{SolidOp=Value;Tool(ELLTool::Boolean);},White,[this,Value]{return Mode==ELLTool::Boolean && SolidOp==Value;});};
        Add(Pair(Op(TEXT("相减"),ELLSolid::Remove),Op(TEXT("合并"),ELLSolid::Merge)),7);
        Add(Pair(Op(TEXT("交集"),ELLSolid::Keep),Button(TEXT("退一层"),[this]{UndoModifier();})));
        Add(Tile(Well,Label(TEXT("先选目标，再点另一件\n作为工具。确认后生效。"),9,Muted,false),FMargin(8)),9);
    }
    return List;
}

