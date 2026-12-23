#include "LLUI.h"
#include "Framework/Application/SlateApplication.h"

/** 视口和侧栏共用 Codex 请求与审批队列。 */
TSharedRef<SWidget> FLLSession::PromptBar()
{
    using namespace LLUI;
    auto Send=[this]
    {
        if(!CanEditNow() || bPressed || bPositioning || bConfirmTool || !Points.IsEmpty())return;
        if(Agent.Waiting() || Flow.Running()){Report(TEXT("请先停止或完成当前任务"));return;}
        Codex.Show(*this);
        if(Agent.Input.TrimStartAndEnd().IsEmpty())return;
        Codex.bContext=Agent.bShareScene;
        Codex.Draft=Agent.Input;
        Codex.Submit(*this);
    };
    auto HasTask=[this]
    {
        auto* T=Flow.Latest();
        return Flow.Running() || Agent.Waiting() || (T && !T->Final());
    };
    auto Input=SNew(SEditableTextBox).Style(EntryStyle())
        .Font(Font(10,false))
        .HintText(FText::FromString(TEXT("输入快速搭建内容    Enter 发送")))
        .Text_Lambda([this]{return FText::FromString(Agent.Input.Replace(TEXT("\n"),TEXT(" ")));})
        .OnTextChanged_Lambda([this](const FText& V){Agent.Input=V.ToString().Left(65536);})
        .SelectAllTextWhenFocused(true)
        .OnTextCommitted_Lambda([Send](const FText&,ETextCommit::Type Type){if(Type==ETextCommit::OnEnter)Send();});
    Input->SetToolTipText(FText::FromString(TEXT("按 Enter 交给 Codex 规划。默认仅发文字，可在 Codex 面板附白盒参数。")));
    Input->SetTag(TEXT("LL.Prompt"));
    auto Prompt=SNew(SHorizontalBox).Visibility_Lambda([this,HasTask]{return Page==ELLPage::Build && !Codex.bOpen && !HasTask()?EVisibility::Visible:EVisibility::Collapsed;})
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,6,0)[When([this]{return Desk.Center()>610;},Icon(TEXT("Agent"),17,Ink))]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,9,0)[When([this]{return Desk.Center()>610;},Dynamic([this]{return FString(Agent.bShareScene?TEXT("Codex + 白盒"):TEXT("Codex"));},9.5f,Coal,true))]
        +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Fill)[Input]
        +SHorizontalBox::Slot().AutoWidth().Padding(6,0,0,0)[Button(TEXT("对话"),Send,Primary)];
    using namespace LLFlow;
    auto CanSeeTask=[this]{
        auto* Task=Agent.Viewed(*this);
        return Page==ELLPage::Assistant && Desk.Left==FLLWorkspace::EDock::Tools && Desk.Visible(false) &&
            Task && (Task==Flow.Latest() || Task==Flow.Running());
    };
    auto Reviewable=[this,CanSeeTask]{
        return CanSeeTask() && !Agent.Waiting() && !Flow.Running() && Agent.Viewed(*this)->State==EState::Preview;
    };
    // 审批只针对助手面板中正在核对的这一份预览，未展开清单时仅提供查看入口。
    auto Confirm=[this,Reviewable](bool Destructive,bool External){
        if(!Reviewable())return;
        const auto* T=Agent.Viewed(*this);
        if(T->bDestructive!=Destructive || (!Destructive && (T->Source==EOrigin::MCP)!=External))return;
        Agent.Act(*this,Destructive?TEXT("confirm"):TEXT("allow"));
        FocusCanvas();
    };
    auto Progress=SNew(SHorizontalBox).Visibility_Lambda([HasTask]{return HasTask()?EVisibility::Visible:EVisibility::Collapsed;})
        +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center).Padding(0,0,7,0)[Dynamic([this,CanSeeTask]
        {
            if(Agent.Waiting() || CanSeeTask() || (Agent.Viewed(*this) && Agent.Viewed(*this)==Flow.Latest()))return Agent.Status(*this);
            if(auto* T=Flow.Running())
                return FString::Printf(TEXT("%s    %d / %d     %s"),T->State==EState::Paused?TEXT("已暂停"):TEXT("搭建中"),
                    T->Index,T->Steps.Num(),*T->Title.Left(10));
            auto* T=Flow.Latest();
            if(T && T->State==EState::Approved)return FString(TEXT("等待 MCP 提交"));
            return T && T->Source==EOrigin::MCP?FString(TEXT("MCP 请求等你核对")):FString(TEXT("有一份搭建预览待确认"));
        },9.5f,Ink,true)]
        +SHorizontalBox::Slot().AutoWidth()
            [When([CanSeeTask]{return !CanSeeTask();},Button(TEXT("查看"),[this]{
                if(!Agent.Waiting())Agent.Focus(*this);
                if(auto* T=Agent.Viewed(*this);T && T->Source==EOrigin::MCP)SetPage(ELLPage::Assistant);
                else Codex.Show(*this);
            },White))]
        +SHorizontalBox::Slot().AutoWidth()
            [When([this,Reviewable]{return Reviewable() && Agent.Viewed(*this)->bDestructive;},
                Button(TEXT("确认包含移除的操作"),[Confirm]{Confirm(true,false);},Dark))]
        +SHorizontalBox::Slot().AutoWidth()
            [When([this,Reviewable]{return Reviewable() && !Agent.Viewed(*this)->bDestructive && Agent.Viewed(*this)->Source!=EOrigin::MCP;},
                Button(TEXT("按此预览逐步搭建"),[Confirm]{Confirm(false,false);},Primary))]
        +SHorizontalBox::Slot().AutoWidth()
            [When([this,Reviewable]{return Reviewable() && !Agent.Viewed(*this)->bDestructive && Agent.Viewed(*this)->Source==EOrigin::MCP;},
                Button(TEXT("仅授权本次 MCP 请求"),[Confirm]{Confirm(false,true);},Primary))]
        +SHorizontalBox::Slot().AutoWidth()
            [When([this]{return Flow.Running()!=nullptr;},
                Button(TEXT("暂停 / 继续"),[this]{Agent.Focus(*this);Agent.Act(*this,TEXT("pause"));},Primary))]
        +SHorizontalBox::Slot().AutoWidth().Padding(5,0,0,0)[Button(TEXT("停止"),[this]{Agent.Focus(*this);Agent.Stop(*this);},White)];
    auto Readout=[this,HasTask]{
        return bPending || bConfirmTool || bPositioning || (bPressed && !HasTask()) || (!Points.IsEmpty() && !HasTask()) ||
            (Page!=ELLPage::Build && !HasTask());
    };
    auto SnapButton=SNew(SButton).ButtonStyle(FCoreStyle::Get(),"NoBorder").ContentPadding(0).IsFocusable(false)
        .HAlign(HAlign_Fill).VAlign(VAlign_Fill).Cursor(EMouseCursor::Hand)
        .ToolTipText(FText::FromString(TEXT("设置网格吸附与高度步长")))
        .OnClicked_Lambda([this]{Popup(FLLWorkspace::EPopup::Snap);return FReply::Handled();})
        [Tile(Mid,Tile(Well,SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,10,0)
                [Dynamic([this]{return FString::Printf(TEXT("%.0f"),Grid);},9.5f,Ink,true)]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Icon(TEXT("Down"),12)],FMargin(9,0)),FMargin(0,0,0,1))];
    SnapButton->SetTag(TEXT("LL.Snap"));
    return SNew(SHorizontalBox)
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,6,0)[Label(TEXT("吸附"),9.5f,Muted,false)]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[SNew(SBox).HeightOverride(26)[SnapButton]]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(5,0,11,0)[Label(TEXT("cm"),9,Muted,false)]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,10,0)[Bar(1,20,Rule)]
        +SHorizontalBox::Slot().FillWidth(1)[SNew(SOverlay)
            +SOverlay::Slot()[When([Readout]{return !Readout();},SNew(SOverlay)
                +SOverlay::Slot()[Prompt]
                +SOverlay::Slot().VAlign(VAlign_Center)[When([this,HasTask]{return Codex.bOpen && !HasTask();},Label(TEXT("F7 自动跑图      Esc 收起"),9.5f,Muted,false))]
                +SOverlay::Slot()[Progress])]
            +SOverlay::Slot().VAlign(VAlign_Center)[When(Readout,Dynamic([this]{return Status();},9.5f,Muted))]];
}
