#include "LLUI.h"

using namespace LLFlow;

bool FLLPlayChat::Visible(FLLSession& Owner) const
{
    auto* T=Planner.Viewed(Owner);
    return bPinned || Waiting() || (T && !T->Final()) || FPlatformTime::Seconds()<BannerUntil;
}

/** 试跑回执不获取键盘或鼠标焦点，持续移动也能看到结果。 */
TSharedRef<SWidget> FLLPlayChat::Banner(FLLSession& Owner)
{
    using namespace LLUI;
    auto Message=[](FTextValue Fn,FLinearColor Shade)
    {
        return SNew(STextBlock).Font(Font(12,false)).ColorAndOpacity(Shade).AutoWrapText(true)
            .LineHeightPercentage(1.15f).Text_Lambda([Fn]{return FText::FromString(Fn());});
    };
    auto Short=[](const FString& Text,int32 Max){return Text.Len()>Max?Text.Left(Max)+TEXT("…"):Text;};
    auto Older=[this,&Owner]{return bPinned && Owner.Codex.History.Num()>1;};
    return SNew(SBox).WidthOverride(424)[Tile(Ink,SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[Dynamic([this,&Owner]{
            return TEXT("CODEX    ")+Status(Owner);
        },12,Signal,true)]
        +SVerticalBox::Slot().AutoHeight()[When(Older,Message([&Owner,Short]{
            const auto& Log=Owner.Codex.History;
            if(Log.Num()<2)return FString();
            const auto& Prev=Log[Log.Num()-2];
            return TEXT("上一轮   ")+Short(Prev.Prompt,24)+TEXT("   ")+Short(Prev.Reply,38);
        },Steel))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,6)[Message([this,&Owner,Short]{
            if(!Feedback.IsEmpty())return Feedback.Left(100);
            if(Waiting())return Question.Left(45)+TEXT("    ")+SentTarget;
            auto* Task=Planner.Viewed(Owner);
            if(Task && !Task->Reason.IsEmpty())return Task->Reason.Left(100);
            if(Task && Task->State==EState::Preview)
            {
                int32 Totals[3]={};
                for(const auto& Step:Task->Steps)
                {
                    if(Step.NativeTool)++Totals[int32(ChangeOf(Step,FGuid()))];
                    else for(const auto& Id:Step.Edits)++Totals[int32(ChangeOf(Step,Id))];
                }
                return FString::Printf(TEXT("绿框 新建 %d     黄框 调整 %d     红框 删除 %d\n%s"),
                    Totals[0],Totals[1],Totals[2],*Short(Planner.Answer,66));
            }
            if(!Planner.Answer.IsEmpty())return Short(Question,42)+TEXT("\n")+Short(Planner.Answer,110);
            if(Owner.Codex.History.Num())
            {
                const auto& Last=Owner.Codex.History.Last();
                return Last.Prompt.Left(34)+TEXT("\n")+Last.Reply.Left(100);
            }
            return FString(TEXT("对准白盒，按 Enter 输入修改要求。"));
        },Paper)]
        +SVerticalBox::Slot().AutoHeight()[Dynamic([this,&Owner]{
            auto* T=Planner.Viewed(Owner);
            if(T && T->State==EState::Preview)
                return FString(T->bDestructive?TEXT("Enter 核对删除并总确认    Backspace 取消"):TEXT("Ctrl+Enter 总确认    Enter 清单    Backspace 取消"));
            if(Waiting() || (T && !T->Final()))return FString(TEXT("可继续跑图    Backspace 停止"));
            return FString(T && T->State==EState::Finished?TEXT("Z 撤销    Enter 继续对话    F3 记录"):TEXT("Enter 继续对话    F3 记录"));
        },10,Steel)],FMargin(15,12))];
}
