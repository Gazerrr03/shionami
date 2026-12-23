#include "LLUI.h"
#include "LLPanelPlacement.h"
#include "Widgets/Images/SImage.h"
#include "Widgets/Layout/SScaleBox.h"

using namespace LLFlow;

namespace
{
    /** 在文字框处理提交之前吃掉确认、收起键。普通 Enter 留给中文输入法和文字框。 */
    class SLLChatKeys final : public SCompoundWidget
    {
    public:
        SLATE_BEGIN_ARGS(SLLChatKeys){}
            SLATE_DEFAULT_SLOT(FArguments,Content)
        SLATE_END_ARGS()
        void Construct(const FArguments& Args,FLLSession* InOwner)
        {
            Owner=InOwner;
            ChildSlot[Args._Content.Widget];
        }
        FReply OnPreviewKeyDown(const FGeometry&,const FKeyEvent& Key) override
        {
            if(Key.GetKey()==EKeys::Escape)
            {
                if(!Key.IsRepeat())
                {
                    if(Owner->Codex.Picking())Owner->Codex.Pick(*Owner,FLLCodex::EPicker::None);
                    else Owner->PlayChat.bClose=true;
                }
                return FReply::Handled();
            }
            if(Key.GetKey()==EKeys::Enter && Key.IsControlDown())
            {
                if(!Key.IsRepeat() && !Owner->Codex.Picking())Owner->PlayChat.Approve(*Owner);
                return FReply::Handled();
            }
            if(Key.GetKey()==EKeys::Enter && Key.IsRepeat())return FReply::Handled();
            return FReply::Unhandled();
        }
        FReply OnMouseButtonDown(const FGeometry&,const FPointerEvent&) override
        {
            Owner->PlayChat.Refocus();
            return FReply::Handled();
        }
    private:
        FLLSession* Owner=nullptr;
    };
}

TSharedRef<SWidget> FLLPlayChat::Layout(FLLSession& Owner)
{
    using namespace LLUI;
    auto Input=SNew(SEditableTextBox).Style(EntryStyle()).Font(Font(14,false))
        .HintText(FText::FromString(TEXT("例如，把眼前的平台降低 25 厘米")))
        .Text(FText::FromString(Draft)).ClearKeyboardFocusOnCommit(false)
        .OnTextChanged_Lambda([this](const FText& Value){Draft=Value.ToString().Left(4000);})
        .OnTextCommitted_Lambda([this,&Owner](const FText& Value,ETextCommit::Type Type)
        {if(Type==ETextCommit::OnEnter)Submit(Owner,Value.ToString());});
    Input->SetTag(TEXT("LL.PlayChat.Entry"));
    Entry=Input;
    auto Header=Tile(Ink,SNew(SHorizontalBox)
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Icon(TEXT("Agent"),18,Signal)]
        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(9,0)[Label(TEXT("CODEX"),13,Paper,true,60)]
        +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center)[Label(TEXT("试跑"),12,Signal)]
        +SHorizontalBox::Slot().AutoWidth()[Button(TEXT("Esc   收起"),[this]{bClose=true;},Dark)],FMargin(13,8,8,8));
    auto Video=Tile(Coal,SNew(SBox).HeightOverride(96)
        [SNew(SOverlay)
        +SOverlay::Slot()[SNew(SScaleBox).Stretch(EStretch::ScaleToFit)[SNew(SImage).Image(&View.Brush)]]
        +SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Center)[When([this]{return !View.Latest.Serial;},Label(TEXT("正在获取游戏视角…"),10,Steel,false))]
        +SOverlay::Slot().HAlign(HAlign_Center).VAlign(VAlign_Center)[When([this]{return View.Latest.Serial>0;},Label(TEXT("+"),12,Signal))]
        +SOverlay::Slot().HAlign(HAlign_Left).VAlign(VAlign_Top).Padding(7)
            [Tile(Ink,Dynamic([this]{return FString(View.Latest.Serial && FPlatformTime::Seconds()-View.Latest.Time<1.?TEXT("LIVE"):TEXT("等待"));},8,Signal,true),FMargin(5,3))]]);
    auto& C=Owner.Codex;
    auto Body=SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[When([this]{return !SentTarget.IsEmpty();},
            Dynamic([this]{return TEXT("发送时    ")+SentTarget;},10,Muted))]
        +SVerticalBox::Slot().AutoHeight()[When([this]{return Planner.HistoryId.IsEmpty() && !Planner.Answer.IsEmpty();},
            SNew(STextBlock).AutoWrapText(true).Font(Font(12,false)).ColorAndOpacity(Ink)
                .Text_Lambda([this]{return FText::FromString(Planner.Answer);}))];
    auto Messages=SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[Video]
        +SVerticalBox::Slot().FillHeight(1)[C.Transcript(Body)]
        +SVerticalBox::Slot().AutoHeight()[C.ReviewPanel(Owner,true)];
    auto Card=Tile(Ink,Tile(Paper,SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[Header]
        +SVerticalBox::Slot().FillHeight(1)[C.WithPicker(Owner,Messages)]
        +SVerticalBox::Slot().AutoHeight()[C.Actions(Owner,true)]
        +SVerticalBox::Slot().AutoHeight().Padding(11,3,11,11)[C.Compose(Owner,Input,true)]),FMargin(1));
    return SNew(SLLChatKeys,&Owner)[SNew(SOverlay)
        +SOverlay::Slot()[Tile(Clear,SNullWidget::NullWidget)]
        +SOverlay::Slot().HAlign(HAlign_Right).VAlign(VAlign_Fill)
            .Padding(TAttribute<FMargin>::CreateLambda([this,&Owner]{return Open()?ChatInset(Owner.PlayPanel,true):FMargin(18);}))
            [SNew(SBox).WidthOverride(564)[Card]]];
}
