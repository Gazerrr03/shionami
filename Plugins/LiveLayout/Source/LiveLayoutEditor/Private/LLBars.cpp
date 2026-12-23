#include "LLUI.h"
#include "Editor/TransBuffer.h"
#include "Misc/EngineVersion.h"

TSharedRef<SWidget> FLLSession::TopBar()
{
    using namespace LLUI;
    using EPopup=FLLWorkspace::EPopup;
    auto Row=SNew(SHorizontalBox);
    auto Add=[&](FLLWidget Widget,FMargin Spacing=FMargin(0))
    {Row->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(Spacing)[Widget];};
    Add(Brand());
    Add(Button(TEXT("文件"),[this]{Popup(EPopup::File);},Header,[this]{return Desk.Popup==EPopup::File;},TEXT("Down")));
    Add(Bar(1,29,Divider),FMargin(6,0));
    for(bool Redo:{false,true})
    {
        auto Available=[this,Redo]
        {
            if(bPositioning || bConfirmTool || !CanEditNow())return false;
            if(Points.Num())return !Redo;
            if(bField)return !(Redo?PlayRedo:History).IsEmpty();
            if(IsDraft())return !(Redo?DraftRedo:DraftUndo).IsEmpty();
            return GEditor && GEditor->Trans && (Redo?GEditor->Trans->CanRedo():GEditor->Trans->CanUndo());
        };
        Add(When([this]{return Desk.Width>=870;},SNew(SBox).IsEnabled_Lambda(Available)
            [Pin(Redo?TEXT("重做"):TEXT("撤销"),Redo?TEXT("Redo"):TEXT("Undo"),
                Redo?TEXT("重做    Ctrl + Y"):TEXT("撤销    Ctrl + Z"),[this,Redo]{Edit(Redo?TEXT("redo"):TEXT("undo"));},DarkIcon)]));
    }

    auto Modes=SNew(SHorizontalBox);
    auto Tab=[this,&Modes](const TCHAR* Text,const TCHAR* Short,const TCHAR* Art,ELLPage Id)
    {
        auto Open=[this,Id]{
            if(Page!=Id)SetPage(Id);
            if(Page==Id)
            {
                Desk.Reveal(false);
                Desk.Left=FLLWorkspace::EDock::Tools;
                Desk.bRunTab=Page==ELLPage::Play;
                FocusCanvas();
            }
        };
        auto Active=[this,Id]{return Page==Id;};
        auto Full=Button(Text,Open,Nav,Active,Art,{},Text,Short);
        auto Small=Button(Short,Open,Nav,Active,{},{},Text,Short);
        Modes->AddSlot().AutoWidth().Padding(1,0)
        [SNew(SBox).WidthOverride_Lambda([this]{
            return FOptionalSize(Desk.Width<1100?FMath::Clamp((Desk.Width-416.f)/5.f,54.f,84.f):FMath::Clamp((Desk.Width-565.f)/5.f,100.f,122.f));})
            [SNew(SOverlay)
                +SOverlay::Slot()[When([this]{return Desk.Width>=1100;},Full)]
                +SOverlay::Slot()[When([this]{return Desk.Width<1100;},Small)]]];
    };
    Tab(TEXT("关卡搭建"),TEXT("搭建"),TEXT("Build"),ELLPage::Build);
    Tab(TEXT("实体建模"),TEXT("建模"),TEXT("Model"),ELLPage::Model);
    Tab(TEXT("地形编辑"),TEXT("地形"),TEXT("Terrain"),ELLPage::Terrain);
    Tab(TEXT("跑图设置"),TEXT("跑图"),TEXT("Route"),ELLPage::Play);
    if(!bField)Tab(TEXT("美术深化"),TEXT("深化"),TEXT("Finish"),ELLPage::Finish);
    Row->AddSlot().FillWidth(1).HAlign(HAlign_Center)[Modes];
    auto Assistant=[this]{if(Codex.bOpen)Codex.Hide(*this);else Codex.Show(*this);};
    auto IsAgent=[this]{return Codex.bOpen;};
    Add(When([this]{return Desk.Width>=1100;},Button(TEXT("快速搭建"),Assistant,AgentEntry,IsAgent,
        TEXT("Agent"),{},TEXT("快速搭建 · 输入文字或动作 JSON"),TEXT("助手"))),FMargin(0,0,8,0));
    Add(When([this]{return Desk.Width<1100;},Pin(TEXT("助手"),TEXT("Agent"),TEXT("Codex"),Assistant,DarkIcon,IsAgent)),FMargin(0,0,6,0));
    if(bField)
        Add(When([this]{return Desk.Width>1050;},Button(TEXT("结束试跑"),[this]{GEditor->RequestEndPlayMap();},Header)),FMargin(0,0,6,0));
    Add(bField?Button(TEXT("继续试跑"),[this]{FieldEdit();},RunEntry,[]{return false;},TEXT("Play"),TEXT("Tab"),TEXT("回到同一角色"),TEXT("继续试跑    Tab")):
        Button(TEXT("进入试跑"),[this]{StartPlay();},RunEntry,[]{return false;},TEXT("Play"),TEXT("F6"),TEXT("从当前起点试跑"),TEXT("进入试跑    F6")));
    return SNew(SBox).HeightOverride(58)[Tile(Paper,SNew(SOverlay)
        +SOverlay::Slot().Padding(15,0)[Row]
        +SOverlay::Slot().HAlign(HAlign_Left).VAlign(VAlign_Bottom)[BrandStripe()])];
}

TSharedRef<SWidget> FLLSession::BottomBar()
{
    using namespace LLUI;
    auto Row=SNew(SHorizontalBox);
    auto Add=[&](FLLWidget Widget,float Gap=12)
    {Row->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,Gap,0)[Widget];};
    Add(Dynamic([this]{return LevelTitle();},9,Ink,true),7);
    Add(Label(FString::Printf(TEXT("UE %d.%d"),ENGINE_MAJOR_VERSION,ENGINE_MINOR_VERSION),8.5f,Ink,false,65),16);
    Add(Bar(6,6,Ink),6);
    Add(Dynamic([this]{return bField?TEXT("现场"):IsDraft()?TEXT("草案"):TEXT("关卡");},9,Ink,true));
    Row->AddSlot().FillWidth(1).VAlign(VAlign_Center).Padding(0,0,12,0)
        [Dynamic([this]{
            if(FPlatformTime::Seconds()<NoticeTime || bPending || bPositioning || bPressed || !Points.IsEmpty())return Status();
            if(auto* A=Selected())
            {
                const auto D=Metrics(A);
                return FString::Printf(TEXT("已选 1 件    %s    %.0f × %.0f × %.0f cm"),*Chosen.ToString().Left(8),D.X,D.Y,D.Z);
            }
            return CountText();
        },9,Ink)];
    Add(When([this]{return Desk.Width>1140;},Label(TEXT("+X  向前     +Y  向右     +Z  高程"),8.5f,Ink,false,35)),18);
    const auto Green=Signal;
    Add(Tile(Ink,SNew(SHorizontalBox)
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,6,0)[Bar(5,5,Green)]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
        [Dynamic([this]{return Flow.bAcceptExternal?TEXT("外部 MCP 逐次确认"):TEXT("外部 MCP 已关");},8.5f,Green)],FMargin(7,3)));
    Add(Button(TEXT("快捷键   ?"),[this]{Popup(FLLWorkspace::EPopup::Keys);},Minor,[]{return false;},{},{},TEXT("查看键鼠操作    F1"),TEXT("快捷键")),0);
    return SNew(SBox).HeightOverride(30)[Tile(Signal,Row,FMargin(16,0))];
}
