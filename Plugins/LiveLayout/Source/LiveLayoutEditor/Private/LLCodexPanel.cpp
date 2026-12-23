#include "LLUI.h"
#include "LLPanelPlacement.h"
#include "Framework/Application/SlateApplication.h"
using namespace LLFlow;

namespace
{
    /** 只拦截浮层上的会话快捷键，中文输入和常规编辑由文本框处理。 */
    class SLLCodexKeys final:public SCompoundWidget
    {
    public:
        SLATE_BEGIN_ARGS(SLLCodexKeys){} SLATE_DEFAULT_SLOT(FArguments,Content) SLATE_END_ARGS()
        void Construct(const FArguments& Args,FLLSession* In){Owner=In;ChildSlot[Args._Content.Widget];}
        FReply OnPreviewKeyDown(const FGeometry&,const FKeyEvent& E) override
        {
            auto& C=Owner->Codex;
            if(E.GetKey()==EKeys::Escape)
            {
                if(!E.IsRepeat())
                {
                    if(C.Picking())C.Pick(*Owner,FLLCodex::EPicker::None);
                    else C.Hide(*Owner);
                }
                return FReply::Handled();
            }
            if(E.GetKey()==EKeys::F7)
            {
                if(!E.IsRepeat() && !C.Picking())Owner->Pilot.Toggle(*Owner);
                return FReply::Handled();
            }
            if(E.GetKey()==EKeys::Enter && E.IsControlDown())
            {
                auto* T=Owner->Agent.Viewed(*Owner);
                if(E.IsShiftDown() && !E.IsRepeat() && !C.Picking() && !Owner->bPlaying)
                {
                    C.SubmitRun(*Owner);return FReply::Handled();
                }
                if(!E.IsRepeat() && !C.Picking() && T && T->Source==EOrigin::Assistant && !T->bDestructive)
                    Owner->Agent.Act(*Owner,TEXT("allow"));
                return FReply::Handled();
            }
            return E.IsRepeat() && E.GetKey()==EKeys::Enter?FReply::Handled():FReply::Unhandled();
        }
        FLLSession* Owner=nullptr;
    };
}

void FLLCodex::Show(FLLSession& Owner)
{
    if(!Owner.CanEditNow())return;
    bOpen=true;Picker=EPicker::None;
    if(auto Box=(Owner.bField?FieldEntry:EditorEntry).Pin())
        FSlateApplication::Get().SetKeyboardFocus(Box,EFocusCause::SetDirectly);
}
void FLLCodex::Hide(FLLSession& Owner)
{
    bOpen=false;Picker=EPicker::None;
    Owner.FocusCanvas();
}
void FLLCodex::Submit(FLLSession& Owner)
{
    if(!bOpen || Draft.TrimStartAndEnd().IsEmpty())return;
    auto& A=Owner.Agent;
    if(A.Waiting() || Owner.Flow.Running()){Note=TEXT("正在执行上一轮，可以先停止");return;}
    Note.Reset();Picker=EPicker::None;
    if(DeleteText(Draft)){PreviewDelete(Owner,false,Draft);return;}
    if(Owner.Quick.Submit(Owner,Draft,false,bContext))
    {
        Question=Draft.TrimStart().StartsWith(TEXT("[")) || Draft.TrimStart().StartsWith(TEXT("{"))?TEXT("快速搭建 · JSON"):Draft;
        Draft.Reset();A.Input.Reset();
        if(auto Entry=(Owner.bField?FieldEntry:EditorEntry).Pin())Entry->SetText(FText::GetEmpty());
    }
    else Note=Owner.Quick.Error;
    Show(Owner);
}

void FLLCodex::SubmitRun(FLLSession& Owner)
{
    if(Owner.bPlaying || !bOpen)return;
    Note.Reset();
    Picker=EPicker::None;
    if(Draft.TrimStartAndEnd().IsEmpty()){Owner.Pilot.Toggle(Owner);return;}
    if(DeleteText(Draft)){PreviewDelete(Owner,false,Draft);return;}
    if(!Owner.Quick.Submit(Owner,Draft,true,bContext)){Note=Owner.Quick.Error;return;}
    Question=Draft.TrimStart().StartsWith(TEXT("[")) || Draft.TrimStart().StartsWith(TEXT("{"))?TEXT("搭建并跑图 · JSON"):Draft;
    Draft.Reset();Owner.Agent.Input.Reset();
    if(auto Entry=EditorEntry.Pin())Entry->SetText(FText::GetEmpty());
    Show(Owner);
}

TSharedRef<SWidget> FLLCodex::Panel(FLLSession& Owner)
{
    using namespace LLUI;
    auto Input=SNew(SEditableTextBox).Style(EntryStyle()).Font(Font(14,false))
        .HintText(FText::FromString(TEXT("输入搭建要求，或粘贴白盒 JSON")))
        .Text_Lambda([this]{return FText::FromString(Draft);}).ClearKeyboardFocusOnCommit(false)
        .OnTextChanged_Lambda([this](const FText& V){Draft=V.ToString().Left(65536);})
        .OnTextCommitted_Lambda([this,&Owner](const FText&,ETextCommit::Type Reason){if(Reason==ETextCommit::OnEnter)Submit(Owner);});
    Input->SetTag(TEXT("LL.Codex.Entry"));
    (Owner.bField?FieldEntry:EditorEntry)=Input;
    auto& A=Owner.Agent;
    auto Header=Tile(Ink,SNew(SHorizontalBox)
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Icon(TEXT("Agent"),19,Signal)]
        +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center).Padding(9,0)[Label(TEXT("快速搭建"),13,Paper)]
        +SHorizontalBox::Slot().AutoWidth()[Button(TEXT("Esc  收起"),[this,&Owner]{Hide(Owner);},Dark)],FMargin(14,8,8,8));
    auto Body=SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[When([this,&A]{return A.HistoryId.IsEmpty() && !Question.IsEmpty();},
            Dynamic([this]{return Question.Left(240);},12,Coal,true))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,4)[When([this,&A]{return A.HistoryId.IsEmpty() && !A.Answer.IsEmpty();},
            SNew(STextBlock).AutoWrapText(true).Font(Font(12,false)).ColorAndOpacity(Ink)
                .Text_Lambda([&A]{return FText::FromString(A.Answer);}))];
    auto Messages=SNew(SVerticalBox)
        +SVerticalBox::Slot().FillHeight(1)[Transcript(Body)]
        +SVerticalBox::Slot().AutoHeight()[ReviewPanel(Owner,false)];
    return SNew(SLLCodexKeys,&Owner)[SNew(SBox).WidthOverride(EditorChatWidth).HeightOverride_Lambda([this,&A,&Owner]{
        return FOptionalSize(Picking() || History.Num() || A.Viewed(Owner) || A.Waiting() || !A.Answer.IsEmpty()?705.f:264.f);})
        [Tile(Ink,Tile(Paper,SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[Header]
        +SVerticalBox::Slot().FillHeight(1)[WithPicker(Owner,Messages)]
        +SVerticalBox::Slot().AutoHeight()[Actions(Owner,false)]
        +SVerticalBox::Slot().AutoHeight().Padding(11,3,11,11)[Compose(Owner,Input,false)]),FMargin(1))]];
}
