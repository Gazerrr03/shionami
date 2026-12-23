#include "LLUI.h"

/** 目录通过稳定 ID 找回当前世界中的对象，搜索、筛选、翻页都只读场景。 */
TSharedRef<SWidget> FLLSession::SceneList()
{
    using namespace LLUI;
    auto List=SNew(SVerticalBox);
    auto Add=[&](FLLWidget Widget,FMargin Margin=FMargin(0,2)){List->AddSlot().AutoHeight().Padding(Margin)[Widget];};
    Add(Section(TEXT("场景目录"),TEXT("OUTLINER")),FMargin(0,0,0,11));
    auto Search=SNew(SEditableTextBox).Style(EntryStyle()).SelectAllTextWhenFocused(true)
        .HintText(FText::FromString(TEXT("搜索名称、类型或 ID")))
        .Text_Lambda([this]{return FText::FromString(Desk.Query);})
        .OnTextChanged_Lambda([this](const FText& Value){Desk.Query=Value.ToString().Left(128);Desk.Index=0;Desk.LastRead=0;})
        .OnTextCommitted_Lambda([this](const FText&,ETextCommit::Type How)
        {
            if(How==ETextCommit::OnEnter){RefreshWorkspace();SelectEntry(Desk.Index*FLLWorkspace::PageSize);}
            if(How==ETextCommit::OnCleared){Desk.Query.Reset();Desk.LastRead=0;FocusCanvas();}
        });
    Search->SetTag(TEXT("LL.Search"));
    Search->SetToolTipText(FText::FromString(TEXT("输入名称、白盒类型或稳定 ID，Enter 聚焦首件，Esc 清空搜索")));
    Add(SNew(SHorizontalBox)
        +SHorizontalBox::Slot().FillWidth(1)[Search]
        +SHorizontalBox::Slot().AutoWidth().Padding(4,0,0,0)
            [Pin(TEXT("LL.ClearSearch"),TEXT("Close"),TEXT("清空搜索"),[this]{Desk.Query.Reset();Desk.Index=0;Desk.LastRead=0;FocusCanvas();},Ribbon)]);
    Add(Pair(Button(TEXT("全部白盒"),[this]{Desk.bLockedOnly=false;Desk.Index=0;Desk.LastRead=0;},White,[this]{return !Desk.bLockedOnly;}),
        Button(TEXT("仅受保护"),[this]{Desk.bLockedOnly=true;Desk.Index=0;Desk.LastRead=0;},White,[this]{return Desk.bLockedOnly;},TEXT("Lock"))));
    Add(Dynamic([this]{return FString::Printf(TEXT("匹配 %d / %d 件    已保护 %d 件"),Desk.Matches.Num(),Desk.Total,Desk.Protected);},9,Muted),FMargin(0,9,0,6));
    Add(When([this]{return !Desk.Matches.Num();},Note(Hint([this]{
        return Desk.Total?FString(TEXT("没有匹配的白盒。可切换筛选或清空搜索。")):FString(TEXT("这里将列出插件白盒。去「工具」绘制体块或插入跑图样例。"));
    }))));
    for(int32 I=0;I<FLLWorkspace::PageSize;++I)
    {
        auto At=[this,I]() -> const FLLWorkspace::FEntry*
        {
            const int32 N=Desk.Index*FLLWorkspace::PageSize+I;
            return Desk.Matches.IsValidIndex(N)?&Desk.Matches[N]:nullptr;
        };
        auto Row=SNew(SButton).ButtonStyle(FCoreStyle::Get(),"NoBorder").ContentPadding(0).IsFocusable(false)
            .HAlign(HAlign_Fill).VAlign(VAlign_Fill).Cursor(EMouseCursor::Hand)
            .ToolTipText_Lambda([At]{auto* E=At();return E?FText::FromString(E->Label+TEXT(" · ")+E->Id.ToString()+TEXT("\n点击选中并聚焦")):FText();})
            .OnClicked_Lambda([this,I]{SelectEntry(Desk.Index*FLLWorkspace::PageSize+I);return FReply::Handled();});
        Row->SetTag(FName(*FString::Printf(TEXT("LL.Object.%d"),I)));
        TWeakPtr<SButton> Weak=Row;
        auto Active=[this,At]{auto* E=At();return E && Chosen==E->Id;};
        Row->SetContent(SNew(SBorder).BorderImage(Brush()).Padding(3,0,0,0)
            .BorderBackgroundColor_Lambda([Active]{return Active()?Signal:Soft;})
            [SNew(SBorder).BorderImage(Brush()).Padding(7,7)
                .BorderBackgroundColor_Lambda([Active,Weak]{auto B=Weak.Pin();return Active()?Olive:B && B->IsHovered()?Hover:Soft;})
                [SNew(SHorizontalBox)
                    +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,7,0)
                        [LLUI::LiveIcon([At]{auto* E=At();return E?E->Art:FString(TEXT("Box"));},16,Coal)]
                    +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center)
                        [Dynamic([At]{auto* E=At();return E?E->Label:FString();},10,Ink,true)]
                    +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
                        [Dynamic([At]{auto* E=At();return E?E->Id.ToString().Left(8):FString();},9,Muted)]]]);
        Add(When([At]{return At()!=nullptr;},Row));
    }
    Add(When([this]{return Desk.Matches.Num()>FLLWorkspace::PageSize;},SNew(SHorizontalBox)
        +SHorizontalBox::Slot().FillWidth(1)[SNew(SBox).IsEnabled_Lambda([this]{return Desk.Index>0;})
            [Button(TEXT("上一页"),[this]{Desk.Index=FMath::Max(0,Desk.Index-1);})]]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(12,0)
            [Dynamic([this]{return FString::Printf(TEXT("%d / %d"),Desk.Index+1,FMath::DivideAndRoundUp(Desk.Matches.Num(),FLLWorkspace::PageSize));},9,Muted)]
        +SHorizontalBox::Slot().FillWidth(1)[SNew(SBox).IsEnabled_Lambda([this]{return (Desk.Index+1)*FLLWorkspace::PageSize<Desk.Matches.Num();})
            [Button(TEXT("下一页"),[this]{if((Desk.Index+1)*FLLWorkspace::PageSize<Desk.Matches.Num())++Desk.Index;})]]));
    Add(HorizontalRule(),FMargin(-15,14,-12,12));
    Add(Hint([]{return FString(TEXT("点击白盒选中并聚焦。列表按稳定 ID 排序。"));}));
    Add(Button(TEXT("返回绘制工具"),[this]{Desk.Left=FLLWorkspace::EDock::Tools;FocusCanvas();},White,[]{return false;},TEXT("Tools")),FMargin(0,10,0,0));
    return List;
}
