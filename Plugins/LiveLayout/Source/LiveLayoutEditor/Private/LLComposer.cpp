#include "LLUI.h"
#include "Brushes/SlateRoundedBoxBrush.h"
#include "Framework/Application/SlateApplication.h"

namespace
{
    using namespace LLUI;

    /** 输入、选项、发送始终位于同一个控件中。所有选择器都不获取输入焦点。 */
    FLLWidget ComposeControl(const TCHAR* Tag,FTextValue Value,FString Art,FString Tip,
        FAction Press,FState ChosenState,bool Arrow=false,bool Submit=false)
    {
        auto Control=SNew(SButton).ButtonStyle(FCoreStyle::Get(),"NoBorder")
            .ContentPadding(0).IsFocusable(false).Cursor(EMouseCursor::Hand)
            .ToolTipText(FText::FromString(Tip)).HAlign(HAlign_Fill).VAlign(VAlign_Fill)
            .OnClicked_Lambda([Press]{Press();return FReply::Handled();});
        Control->SetTag(FName(Tag));
        TWeakPtr<SButton> Weak=Control;
        static const FSlateRoundedBoxBrush Round(FLinearColor::White,2.f);
        auto Row=SNew(SHorizontalBox);
        if(!Art.IsEmpty())Row->AddSlot().AutoWidth().VAlign(VAlign_Center)
            [Icon(Art,Submit?20.f:16.f,Ink)];
        if(Value)Row->AddSlot().FillWidth(1).VAlign(VAlign_Center).Padding(Art.IsEmpty()?0:5,0,0,0)
            [Dynamic(Value,11,Ink,true)];
        if(Arrow)Row->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(3,0,0,0)[Icon(TEXT("Down"),12,Muted)];
        Control->SetContent(SNew(SBorder).BorderImage(&Round)
            .BorderBackgroundColor_Lambda([Weak,ChosenState,Submit]{
                auto B=Weak.Pin();
                const bool Over=B && B->IsHovered();
                return Submit?(Over?Hot:Signal):ChosenState()?Olive:Over?Hover:Clear;
            }).Padding(FMargin(Submit?7.f:8.f,0)).VAlign(VAlign_Center)[Row]);
        return SNew(SBox).HeightOverride(34)[Control];
    }

    FString EffortLabel(const FString& Level)
    {
        if(Level==TEXT("medium"))return TEXT("中");
        if(Level==TEXT("high"))return TEXT("高");
        if(Level==TEXT("xhigh"))return TEXT("超高");
        if(Level==TEXT("max"))return TEXT("最高");
        return TEXT("低");
    }
}

void FLLCodex::ReturnFocus(FLLSession& Owner)
{
    if(Owner.PlayChat.Open()){Owner.PlayChat.Refocus();return;}
    if(bOpen)
        if(auto Input=(Owner.bField?FieldEntry:EditorEntry).Pin())
            FSlateApplication::Get().SetKeyboardFocus(Input,EFocusCause::SetDirectly);
}

void FLLCodex::Pick(FLLSession& Owner,EPicker Choice)
{
    Picker=Picker==Choice?EPicker::None:Choice;
    ReturnFocus(Owner);
}

TSharedRef<SWidget> FLLCodex::Compose(FLLSession& Owner,TSharedRef<SEditableTextBox> Input,bool bPlay)
{
    using namespace LLUI;
    static const FSlateRoundedBoxBrush Outline(Soft,3.f,Ink,1.f);
    static const FEditableTextBoxStyle TextStyle=FEditableTextBoxStyle(*EntryStyle())
        .SetBackgroundImageNormal(FSlateRoundedBoxBrush(Clear,0.f))
        .SetBackgroundImageHovered(FSlateRoundedBoxBrush(Clear,0.f))
        .SetBackgroundImageFocused(FSlateRoundedBoxBrush(Clear,0.f))
        .SetPadding(FMargin(9,6));
    Input->SetStyle(&TextStyle);
    auto Row=SNew(SHorizontalBox);
    auto Add=[&](FLLWidget Child,float Width){
        Row->AddSlot().AutoWidth().VAlign(VAlign_Center)[SNew(SBox).WidthOverride(Width)[Child]];
    };
    auto Trigger=[this,&Owner](EPicker Kind,const TCHAR* Tag,FTextValue Caption,FString Art,FString Tip)
    {
        return ComposeControl(Tag,Caption,Art,Tip,[this,&Owner,Kind]{Pick(Owner,Kind);},
            [this,Kind]{return Picker==Kind;},Kind!=EPicker::More);
    };
    Add(Trigger(EPicker::More,TEXT("LL.Pick.More"),{},TEXT("More"),TEXT("更多操作与偏好")),32);
    Row->AddSlot().FillWidth(1).VAlign(VAlign_Center)[Trigger(EPicker::Model,TEXT("LL.Pick.Model"),[this]{
        if(!Model.IsEmpty())return Model;
        return LastDefault.IsEmpty()?FString(TEXT("默认模型")):LastDefault+TEXT(" · 默认");
    },{},TEXT("模型 · 选择或输入模型 ID"))];
    Add(Trigger(EPicker::Effort,TEXT("LL.Pick.Effort"),[this]{return EffortLabel(Effort);},
        TEXT("Strength"),TEXT("思考强度")),87);
    Add(Trigger(EPicker::Budget,TEXT("LL.Pick.Time"),[this]{
        return Budget==120?FString(TEXT("2 分钟")):FString::Printf(TEXT("%d 秒"),Budget);
    },TEXT("Clock"),TEXT("单次执行时限")),99);
    auto None=[] {return false;};
    if(!bPlay && !Owner.bField)
        Add(ComposeControl(TEXT("搭建并跑图"),[]{return FString(TEXT("跑图"));},TEXT("Play"),
            TEXT("搭建并跑图    Ctrl+Shift+Enter"),[this,&Owner]{SubmitRun(Owner);},None),76);
    Add(ComposeControl(TEXT("发送"),{},TEXT("Send"),TEXT("发送    Enter"),[this,&Owner,bPlay]{
        if(bPlay)Owner.PlayChat.Submit(Owner,Owner.PlayChat.Draft);
        else Submit(Owner);
    },None,false,true),34);
    return SNew(SBorder).BorderImage(&Outline).Padding(FMargin(9,6,9,9))
        [SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[SNew(SBox).HeightOverride(49)[Input]]
        +SVerticalBox::Slot().AutoHeight().Padding(0,4,0,0)[Row]];
}
