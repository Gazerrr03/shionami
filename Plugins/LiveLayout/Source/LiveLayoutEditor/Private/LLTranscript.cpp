#include "LLUI.h"
using namespace LLFlow;

namespace
{
    constexpr int32 TurnLimit=40;
    /** 只在对话有变动时刷新记录，玩家滚动阅读旧消息时不反复跳到底部。 */
    class SLLTranscript final:public SCompoundWidget
    {
    public:
        SLATE_BEGIN_ARGS(SLLTranscript){} SLATE_DEFAULT_SLOT(FArguments,Content) SLATE_END_ARGS()
        void Construct(const FArguments& Args,FLLCodex* Source)
        {
            Store=Source;
            ChildSlot[SAssignNew(ScrollBox,SScrollBox)
                +SScrollBox::Slot().Padding(12,6,12,0)[SAssignNew(Lines,SVerticalBox)]
                +SScrollBox::Slot().Padding(12,4,12,8)[Args._Content.Widget]];
            Refresh();
        }
        void Tick(const FGeometry&,const double,const float) override
        {
            if(Store->Revision!=Seen)Refresh();
        }
    private:
        void Refresh()
        {
            using namespace LLUI;
            Seen=Store->Revision;
            Lines->ClearChildren();
            auto Words=[](const FString& Value,FLinearColor Color,bool Bold)
            {
                return SNew(STextBlock).Text(FText::FromString(Value)).ColorAndOpacity(Color)
                    .Font(Font(13,Bold)).AutoWrapText(true).LineHeightPercentage(1.16f);
            };
            for(const auto& Line:Store->History)
            {
                const auto Text=Line.Time+TEXT("    ")+(Line.bTrial?TEXT("试跑"):TEXT("搭建"));
                Lines->AddSlot().AutoHeight().Padding(0,8,0,4)[SNew(SHorizontalBox)
                    +SHorizontalBox::Slot().FillWidth(1)[Label(Text,10,Muted)]
                    +SHorizontalBox::Slot().AutoWidth()[Label(Line.State,10,Coal,true)]];
                Lines->AddSlot().AutoHeight().HAlign(HAlign_Right).Padding(32,0,0,5)
                    [Tile(Well,Words(Line.Prompt,Ink,true),FMargin(12,8))];
                Lines->AddSlot().AutoHeight().Padding(0,3,0,4)
                    [Label(TEXT("CODEX    ")+Line.Model.Left(44),10,Muted,true)];
                Lines->AddSlot().AutoHeight().Padding(0,0,12,10)
                    [Words(Line.Reply.IsEmpty()?FString(TEXT("…")):Line.Reply,Ink,false)];
                Lines->AddSlot().AutoHeight()[HorizontalRule()];
            }
            ScrollBox->ScrollToEnd();
        }
        FLLCodex* Store=nullptr;
        int32 Seen=-1;
        TSharedPtr<SScrollBox> ScrollBox;
        TSharedPtr<SVerticalBox> Lines;
    };
}

TSharedRef<SWidget> FLLCodex::Transcript(TSharedRef<SWidget> Detail)
{
    return SNew(SLLTranscript,this)[Detail];
}

/** 每张宿主地图保留最近 40 轮文字。历史只供本机回看，不恢复旧的执行授权。 */
void FLLCodex::LoadHistory(FLLSession& Owner)
{
    History.Reset();HistoryFile.Reset();++Revision;
    if(Owner.Quick.Headless() || !Owner.Level.IsValid())return;
    if(Owner.bQA)
    {
        if(Owner.Suite!=TEXT("PlayQuick") && Owner.Suite!=TEXT("CodexRoute"))return;
        HistoryFile=FPaths::ProjectSavedDir()/TEXT("Temp/Dialogue")/FPaths::GetCleanFilename(FLLRecords::Directory(Owner.Level.Get()))/TEXT("dialogue.json");
    }
    else HistoryFile=FLLRecords::Directory(Owner.Level.Get())/TEXT("dialogue.json");
    auto Saved=FLLRecords::Read(HistoryFile);
    const TArray<TSharedPtr<FJsonValue>>* Rows=nullptr;
    if(!Saved || !Saved->TryGetArrayField(TEXT("turns"),Rows))return;
    for(int32 I=FMath::Max(0,Rows->Num()-TurnLimit);I<Rows->Num();++I)
    {
        const TSharedPtr<FJsonObject>* Entry=nullptr;
        const auto& Row=(*Rows)[I];
        if(!Row || !Row->TryGetObject(Entry) || !*Entry)continue;
        auto O=Entry->ToSharedRef();
        FTurn Item;
        Item.Prompt=String(O,TEXT("prompt")).Left(4000);
        if(Item.Prompt.IsEmpty())continue;
        Item.Time=String(O,TEXT("time")).Left(18);
        Item.Reply=String(O,TEXT("reply")).Left(900);
        Item.Model=String(O,TEXT("model")).Left(100);
        Item.State=String(O,TEXT("state")).Left(54);
        if(Flag(O,TEXT("pending")))Item.State=TEXT("会话已结束");
        Item.bTrial=Flag(O,TEXT("trial"));
        History.Add(MoveTemp(Item));
    }
}

void FLLCodex::SaveHistory()
{
    ++Revision;
    if(HistoryFile.IsEmpty())return;
    TArray<TSharedPtr<FJsonValue>> Rows;
    for(auto& Item:History)
    {
        auto O=Data();
        O->SetStringField(TEXT("prompt"),Item.Prompt);
        O->SetStringField(TEXT("reply"),Item.Reply);
        O->SetStringField(TEXT("model"),Item.Model);
        O->SetStringField(TEXT("time"),Item.Time);
        O->SetStringField(TEXT("state"),Item.State);
        O->SetBoolField(TEXT("trial"),Item.bTrial);
        O->SetBoolField(TEXT("pending"),!Item.Id.IsEmpty());
        Rows.Add(MakeShared<FJsonValueObject>(O));
    }
    auto File=Data();File->SetArrayField(TEXT("turns"),Rows);
    if(!FLLRecords::Write(HistoryFile,File))Note=TEXT("对话记录写入失败，当前只保留在内存中");
}

void FLLCodex::ClearHistory(FLLSession& Owner)
{
    auto& Chat=Owner.PlayChat;
    if(Owner.Agent.Waiting() || Chat.Waiting() || Owner.Flow.Running())return;
    for(auto* A:{&Owner.Agent,&Chat.Planner})
    {
        A->Conversation.Reset();A->HistoryId.Reset();A->Answer.Reset();A->LastPrompt.Reset();
    }
    Chat.Turns.Reset();Chat.Question.Reset();Chat.SentTarget.Reset();Chat.Feedback.Reset();Chat.BannerUntil=0.;
    Question.Reset();History.Reset();Note.Reset();
    SaveHistory();
}

/** 区分模型回复和执行状态，预览、完成、停止共用同一条记录。 */
void FLLCodex::LogTurn(FLLSession& Owner,FLLAgent& A,bool bStart)
{
    if(Owner.Quick.Headless())return;
    if(bStart)
    {
        FTurn Item;
        Item.Id=A.HistoryId=FGuid::NewGuid().ToString();
        Item.Time=FDateTime::Now().ToString(TEXT("%m-%d  %H:%M"));
        Item.Model=A.ModelUsed;Item.bTrial=&A==&Owner.PlayChat.Planner;
        Item.Prompt=A.LastPrompt.Left(4000);
        Item.State=TEXT("处理中");
        History.Add(MoveTemp(Item));
        if(History.Num()>TurnLimit)History.RemoveAt(0,History.Num()-TurnLimit);
        SaveHistory();return;
    }
    if(A.HistoryId.IsEmpty() || A.Waiting())return;
    if(History.IsEmpty() || (History.Last().Id.IsEmpty() && History.Num()==1))return;
    auto* Item=History.FindByPredicate([&A](const FTurn& V){return V.Id==A.HistoryId;});
    if(!Item)return;
    auto* Task=A.Viewed(Owner);
    if(Task && Task->Source!=EOrigin::Assistant)return;
    const FString State=Task?A.Status(Owner):FString(TEXT("未修改"));
    const bool Finished=!Task || Task->Final();
    if(Item->State==State && Item->Reply==A.Answer && !Finished)return;
    Item->State=State;Item->Reply=A.Answer.Left(900);
    if(!A.ModelUsed.IsEmpty())Item->Model=A.ModelUsed;
    if(Finished)Item->Id.Reset();
    SaveHistory();
}

void FLLCodex::Tick(FLLSession& Owner)
{
    LogTurn(Owner,Owner.Agent);
    LogTurn(Owner,Owner.PlayChat.Planner);
}
