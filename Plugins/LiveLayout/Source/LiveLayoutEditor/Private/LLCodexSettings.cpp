#include "LLUI.h"
#include "Misc/Paths.h"
#include "HAL/PlatformMisc.h"
using namespace LLFlow;

namespace
{
    FString CodexFileLL(){return FPaths::ProjectSavedDir()/TEXT("LiveLayout/Plugin/Codex.json");}
    bool SafeModelLL(const FString& Value)
    {
        if(Value.IsEmpty())return true;
        if(Value.Len()>80 || !FChar::IsAlnum(Value[0]))return false;
        for(auto C:Value)if(C>127 || (!FChar::IsAlnum(C) && C!='.' && C!='-' && C!='_'))return false;
        return true;
    }
    const TArray<FString>& EffortsLL()
    {
        static const TArray<FString> Levels={TEXT("low"),TEXT("medium"),TEXT("high"),TEXT("xhigh"),TEXT("max")};
        return Levels;
    }
}

/** 仅读取模型公开目录。默认模型以本次 CLI 回执为准，不从排序猜测。 */
void FLLCodex::Load(FLLSession& Owner)
{
    if(auto File=Owner.bQA?TSharedPtr<FJsonObject>():FLLRecords::Read(CodexFileLL()))
    {
        auto O=File.ToSharedRef();
        auto Name=String(O,TEXT("model")),Value=String(O,TEXT("effort"));
        if(SafeModelLL(Name))Model=Name;
        if(EffortsLL().Contains(Value))Effort=Value;
        if(!O->TryGetBoolField(TEXT("returnToPlay"),bReturnToPlay))O->TryGetBoolField(TEXT("runDirect"),bReturnToPlay);
        const double Seconds=Number(O,TEXT("budgetSeconds"));
        Budget=Seconds==10.?10:Seconds==120.?120:30;
        O->TryGetBoolField(TEXT("useMcp"),Owner.Flow.bUseMcp);
        Name=String(O,TEXT("lastDefault"));
        if(SafeModelLL(Name))LastDefault=Name;
    }
    auto Home=FPlatformMisc::GetEnvironmentVariable(TEXT("CODEX_HOME"));
    if(Home.IsEmpty())Home=FPlatformMisc::GetEnvironmentVariable(TEXT("USERPROFILE"))/TEXT(".codex");
    auto Cache=FLLRecords::Read(Home/TEXT("models_cache.json"));
    const TArray<TSharedPtr<FJsonValue>>* Entries=nullptr;
    if(Cache && Cache->TryGetArrayField(TEXT("models"),Entries))
        for(auto& V:*Entries)
        {
            const TSharedPtr<FJsonObject>* Row=nullptr;
            if(!V || !V->TryGetObject(Row) || !*Row)continue;
            auto O=Row->ToSharedRef();
            auto Name=String(O,TEXT("slug"));
            if(!Name.IsEmpty() && SafeModelLL(Name) && String(O,TEXT("visibility"))==TEXT("list"))Choices.AddUnique(Name);
        }
}

void FLLCodex::Save(FLLSession& Owner)
{
    if(Owner.bQA || Owner.Quick.Headless())return;
    auto O=Data();O->SetStringField(TEXT("model"),Model);O->SetStringField(TEXT("effort"),Effort);
    O->SetStringField(TEXT("lastDefault"),LastDefault);
    O->SetBoolField(TEXT("returnToPlay"),bReturnToPlay);
    O->SetNumberField(TEXT("budgetSeconds"),Budget);
    O->SetBoolField(TEXT("useMcp"),Owner.Flow.bUseMcp);
    if(!FLLRecords::Write(CodexFileLL(),O))Owner.Report(TEXT("偏好只在本次打开期间生效，写入 Saved 失败"));
}

FString FLLCodex::Caption() const
{
    return (Model.IsEmpty()?(LastDefault.IsEmpty()?FString(TEXT("CLI 默认")):TEXT("默认 · ")+LastDefault):Model)+TEXT(" · ")+Effort;
}

/** 菜单覆盖对话底部，保留输入框和其他选项，切换后回到原光标。 */
TSharedRef<SWidget> FLLCodex::WithPicker(FLLSession& Owner,TSharedRef<SWidget> Content)
{
    using namespace LLUI;
    auto Done=[this,&Owner]{
        Save(Owner);Pick(Owner,EPicker::None);
    };
    auto List=[](FString Title)
    {
        auto Box=SNew(SVerticalBox);
        Box->AddSlot().AutoHeight().Padding(8,4,8,6)[Label(Title,11,Ink,true)];
        Box->AddSlot().AutoHeight().Padding(0,0,0,4)[HorizontalRule()];
        return Box;
    };
    auto Models=List(TEXT("模型"));
    auto Field=SNew(SEditableTextBox).Style(EntryStyle()).Font(Font(11,false))
        .HintText(FText::FromString(TEXT("输入模型 ID 后按 Enter")))
        .Text_Lambda([this]{return FText::FromString(Model);})
        .OnTextCommitted_Lambda([this,Done](const FText& V,ETextCommit::Type Why){
            if(Why!=ETextCommit::OnEnter || Picker!=EPicker::Model)return;
            const auto Name=V.ToString().TrimStartAndEnd();
            if(!SafeModelLL(Name)){Note=TEXT("模型 ID 仅支持英文字母、数字、点、短横线和下划线");return;}
            Note.Reset();Model=Name;Done();
        });
    Field->SetTag(TEXT("LL.Codex.Model"));
    Models->AddSlot().AutoHeight().Padding(3,2,3,4)[SNew(SBox).HeightOverride(32)[Field]];
    auto Option=[](TSharedRef<SVerticalBox> Box,FString LabelText,FString Key,FAction Action,FState IsSelected,FString Id)
    {
        Box->AddSlot().AutoHeight().Padding(0,1)[Button(LabelText,Action,DropItem,IsSelected,{},Key,{},Id)];
    };
    Option(Models,TEXT("跟随 CLI 默认"),{},[this,Done]{Model.Reset();Note.Reset();Done();},
        [this]{return Model.IsEmpty();},TEXT("跟随 CLI 默认"));
    for(auto Name:Choices)
        Option(Models,Name,{},[this,Done,Name]{Model=Name;Note.Reset();Done();},[this,Name]{return Model==Name;},Name);
    auto Efforts=List(TEXT("思考强度"));
    const TCHAR* Labels[]={TEXT("低"),TEXT("中"),TEXT("高"),TEXT("超高"),TEXT("最高")};
    for(int32 I=0;I<EffortsLL().Num();++I)
    {
        const FString Level=EffortsLL()[I];
        Option(Efforts,Labels[I],Level,[this,Done,Level]{Effort=Level;Done();},
            [this,Level]{return Level==Effort;},Level);
    }
    auto Times=List(TEXT("单次执行时限"));
    for(int32 Seconds:{10,30,120})
    {
        const FString Name=Seconds==120?FString(TEXT("2 分钟")):FString::Printf(TEXT("%d 秒"),Seconds);
        Option(Times,Name,{},[this,Done,Seconds]{Budget=Seconds;Done();},
            [this,Seconds]{return Seconds==Budget;},Name);
    }
    Times->AddSlot().AutoHeight().Padding(7,6)[Hint([]{return FString(TEXT("从下次发送生效，超时停止规划。确认时间另计。"));})];
    auto Other=List(TEXT("更多操作"));
    auto Toggle=[&](FString Name,bool* State){
        Other->AddSlot().AutoHeight().Padding(0,1)[Button(Name,[this,&Owner,State]{
            *State=!*State;Save(Owner);
        },DropItem,[State]{return *State;})];
    };
    Toggle(TEXT("试跑 · 发送后继续跑图"),&bReturnToPlay);
    Toggle(TEXT("快速编辑优先 · 允许 UE MCP"),&Owner.Flow.bUseMcp);
    Other->AddSlot().AutoHeight()[When([&Owner]{return !Owner.bPlaying;},Button(TEXT("任务与外部 MCP"),[this,&Owner]{
        Picker=EPicker::None;bOpen=false;Owner.SetPage(ELLPage::Assistant);Owner.FocusCanvas();
    },DropItem))];
    Other->AddSlot().AutoHeight()[When([&Owner]{return !Owner.McpQueue.Draft.IsEmpty() || !Owner.McpQueue.Trial.IsEmpty();},
        Button(TEXT("撤掉最后一项待放置"),[&Owner]{
            if(Owner.bPlaying){if(Owner.McpQueue.Trial.Num())Owner.McpQueue.Trial.Pop();}
            else if(Owner.McpQueue.Draft.Num()){Owner.McpQueue.Draft.Pop();Owner.bDraftDirty=true;}
        },DropItem))];
    Other->AddSlot().AutoHeight()[When([this,&Owner]{return !History.IsEmpty() && !Owner.Agent.Waiting() && !Owner.PlayChat.Waiting() && !Owner.Flow.Running();},
        Button(TEXT("清空本地图对话"),[this,&Owner]{ClearHistory(Owner);Pick(Owner,EPicker::None);},DropItem))];
    auto Stack=SNew(SOverlay);
    auto Popup=[this,Stack](EPicker Kind,FLLWidget Body,float Width,float Left)
    {
        Stack->AddSlot().VAlign(VAlign_Bottom).HAlign(HAlign_Left).Padding(Left,6,4,4)
            [When([this,Kind]{return Picker==Kind;},SNew(SBox).WidthOverride(Width).MaxDesiredHeight(345)
            [Tile(Rule,Tile(Paper,Scroll(Body,FMargin(7)),FMargin(1)),FMargin(1))])];
    };
    Popup(EPicker::Model,Models,304,48);
    Popup(EPicker::Effort,Efforts,222,196);
    Popup(EPicker::Budget,Times,238,286);
    Popup(EPicker::More,Other,290,10);
    return SNew(SOverlay)
        +SOverlay::Slot()[Content]
        +SOverlay::Slot()[When([this]{return Picking();},SNew(SOverlay)
            +SOverlay::Slot()[SNew(SButton).ButtonStyle(FCoreStyle::Get(),"NoBorder").IsFocusable(false)
                .OnClicked_Lambda([this,&Owner]{Pick(Owner,EPicker::None);return FReply::Handled();})
                [Tile(FLinearColor(0,0,0,.035f),SNullWidget::NullWidget)]]
            +SOverlay::Slot()[Stack])];
}


