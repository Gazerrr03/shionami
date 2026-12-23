#include "LLUI.h"
using namespace LLFlow;

/** 只把明确的单目标短句交给本机处理，不把否定句、询问或复合要求当成删除命令。 */
bool FLLCodex::DeleteText(const FString& Text)
{
    auto Key=Text.TrimStartAndEnd().Replace(TEXT(" "),TEXT(""));
    Key.RemoveFromEnd(TEXT("。"));
    Key.RemoveFromStart(TEXT("请"));
    static const TSet<FString> Keys={
        TEXT("删除"),TEXT("删掉"),TEXT("删除这个"),TEXT("删掉这个"),TEXT("删除选中"),TEXT("删除选中白盒"),
        TEXT("删除选中物体"),TEXT("删除当前选中"),TEXT("删除这个白盒"),TEXT("把这个删了"),TEXT("把这个删掉"),
        TEXT("删除这个平台"),TEXT("删掉这个平台"),TEXT("删掉这个白盒"),TEXT("删除准星目标"),TEXT("删除准星指向的白盒")
    };
    return Keys.Contains(Key);
}

/** 在预览票据里固定目标。只准备移除，批准仍走同一份清单的按钮。 */
void FLLCodex::PreviewDelete(FLLSession& Owner,bool bPlay,const FString& Text)
{
    auto& Chat=Owner.PlayChat;
    auto& A=bPlay?Chat.Planner:Owner.Agent;
    auto& Error=bPlay?Chat.Feedback:Note;
    Error.Reset();Picker=EPicker::None;
    if((bPlay?!Chat.Open():!Owner.CanEditNow()) || A.Waiting() || Chat.RequestedFrame || Owner.Flow.Running() ||
        Owner.Quick.bQueued || Owner.bPressed || Owner.bConfirmTool || Owner.bPositioning || !Owner.Points.IsEmpty())
    {Error=TEXT("请先结束当前操作");return;}
    auto* Prior=A.Viewed(Owner);
    if(Prior && !Prior->Final()){Error=TEXT("请先确认或取消当前清单");return;}
    const auto& Frame=Chat.View.Latest;
    const FGuid Target=bPlay?Frame.Target:Owner.Chosen;
    if(!Target.IsValid() || (bPlay && (!Frame.Serial || FPlatformTime::Seconds()-Frame.Time>2.)))
    {Error=bPlay?TEXT("请先对准可删除的白盒"):TEXT("请先选中要删除的白盒");return;}
    TGuardValue<FGuid> Restore(Owner.Chosen,Target);
    auto Context=Owner.Flow.Context(0,EOrigin::Assistant);
    if(!Flag(Context,TEXT("ok"))){Error=String(Context,TEXT("error"));return;}
    auto Action=Data();Action->SetStringField(TEXT("op"),TEXT("delete"));
    Action->SetStringField(TEXT("id"),Target.ToString());
    auto Plan=Data();Plan->SetArrayField(TEXT("edits"),{MakeShared<FJsonValueObject>(Action)});
    LogTurn(Owner,A);
    A.HistoryId.Reset();A.ViewedTicket.Reset();A.Began=FPlatformTime::Seconds();
    A.LastPrompt=Text.IsEmpty()?FString(TEXT("删除所指白盒")):Text;
    A.RequestTarget=Target;A.ModelUsed=TEXT("本机快速编辑");A.Deadline=0.;
    A.Preview(Owner,Context,Plan,TEXT("请核对红框标出的白盒，确认全部后删除。"));
    if(!A.Viewed(Owner)){Error=A.Answer;return;}
    if(bPlay){Chat.Question=A.LastPrompt;Chat.SentTarget=Chat.Target(Owner,Target);}
    else Question=A.LastPrompt;
    if(!Text.IsEmpty())
    {
        (bPlay?Chat.Draft:Draft).Reset();
        if(auto Box=(bPlay?Chat.Entry:Owner.bField?FieldEntry:EditorEntry).Pin())Box->SetText(FText::GetEmpty());
    }
    LogTurn(Owner,A,true);LogTurn(Owner,A);ReturnFocus(Owner);
}
