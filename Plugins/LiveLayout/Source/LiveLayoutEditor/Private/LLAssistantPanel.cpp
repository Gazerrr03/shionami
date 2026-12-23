#include "LLUI.h"
#include "LLAgent.h"
#include "Widgets/Input/SMultiLineEditableTextBox.h"

using namespace LLFlow;

FTask* FLLAgent::Viewed(FLLSession& Owner) const
{
    return Owner.Flow.Lookup(ViewedTicket);
}

void FLLAgent::Focus(FLLSession& Owner)
{
    auto* Task=Owner.Flow.Running();
    if(!Task)Task=Owner.Flow.Latest();
    ViewedTicket=Task?Task->Ticket:FString();
    InspectorIndex=Task?Task->Index:0;
}

FString FLLAgent::Status(FLLSession& Owner) const
{
    if (Process.IsValid())return TEXT("正在规划  ·  ")+Remaining();
    auto* T=Viewed(Owner);
    if(!T)return Answer.IsEmpty()?TEXT("等待关卡描述"):TEXT("本轮没有执行操作");
    FString State;
    switch(T->State)
    {
        case EState::Preview:State=T->bDestructive?TEXT("含删除 · 待总确认"):TEXT("待总确认");break;
        case EState::Approved:State=TEXT("待客户端提交");break;
        case EState::Running:State=T->bExternalDrive?TEXT("等待下一步"):TEXT("正在搭建");break;
        case EState::Paused:State=TEXT("已暂停");break;
        case EState::Conflict:State=TEXT("现场已变动");break;
        case EState::Stopped:State=TEXT("已停止");break;
        case EState::Finished:State=TEXT("已完成");break;
        case EState::Reverted:State=TEXT("已回退");break;
        default:State=TEXT("已过期");
    }
    if(T->State==EState::Finished)
        for(auto& S:T->Steps)if(S.NativeTool && S.NativeTool->bStage){State=TEXT("待落位复核");break;}
    return FString::Printf(TEXT("%s  ·  %s   %d / %d"),*FLLMcpStep::Path(*T,T->State==EState::Running?T->Index:INDEX_NONE),
        *State,T->Index,T->Steps.Num());
}

FString FLLAgent::Detail(FLLSession& Owner) const
{
    auto* T=Viewed(Owner);
    if(!T)return FString();
    FString Text=FString::Printf(TEXT("%s白盒   新增 %.0f   修改 %.0f   删除 %.0f"),
        T->Source==EOrigin::Assistant?TEXT(""):*(T->Title+TEXT(" · ")+T->Id.Left(12)+TEXT("\n")),Number(T->Preview,TEXT("create")),
        Number(T->Preview,TEXT("modify")),Number(T->Preview,TEXT("remove")));
    if(T->Retained.Num())Text+=FString::Printf(TEXT("\n保留手改 %d 件"),T->Retained.Num());
    if(T->Reason.Len())Text+=TEXT("\n")+T->Reason;
    if(T->Steps.Num())
    {
        const int32 I=FMath::Clamp(T->State==EState::Running || T->State==EState::Conflict || T->State==EState::Finished?T->Index:InspectorIndex,0,T->Steps.Num()-1);
        const auto& S=T->Steps[I];
        static const TMap<FString,FString> Names={{TEXT("box"),TEXT("体块")},{TEXT("ramp"),TEXT("坡道")},
            {TEXT("height"),TEXT("调高")},{TEXT("connect"),TEXT("桥段")},{TEXT("rotate"),TEXT("旋转")},{TEXT("sculpt"),TEXT("笔刷")},{TEXT("door"),TEXT("门洞墙")},
            {TEXT("move"),TEXT("移动")},{TEXT("split"),TEXT("切割")},{TEXT("hole"),TEXT("开洞")},{TEXT("vertex"),TEXT("移动顶点")},{TEXT("edge"),TEXT("移动边")},{TEXT("merge"),TEXT("合并")},{TEXT("intersect"),TEXT("保留相交")},{TEXT("terrain"),TEXT("地块")},
            {TEXT("revert"),TEXT("回退")},{TEXT("delete"),TEXT("移除")},{TEXT("remove"),TEXT("移除")},{TEXT("polygon"),TEXT("轮廓")}};
        Text+=FString::Printf(TEXT("\n第 %d 步   %s   ·   %s"),I+1,*FLLMcpStep::Path(*T,I),
            S.NativeTool?*S.NativeTool->Tool:Names.Contains(S.Op)?*Names[S.Op]:*S.Op);
        if(S.Edits.Num())
        {
            auto Key=*S.Edits.CreateConstIterator();
            const auto* V=S.After.Find(Key);
            if(!V)V=S.Before.Find(Key);
            if(V)
            {
                const auto P=V->Pose.GetLocation(),D=Bounds(*V).GetSize();
                if(const auto* Old=S.Before.Find(Key);Old && S.After.Contains(Key) && S.Op==TEXT("height"))
                    Text+=FString::Printf(TEXT("\n高度  %.0f → %.0f cm"),Old->Shape.Height,V->Shape.Height);
                Text+=FString::Printf(TEXT("\n%s    %.0f × %.0f × %.0f cm\n位置   %.0f   %.0f   %.0f"),*Key.ToString().Left(6),D.X,D.Y,D.Z,P.X,P.Y,P.Z);
            }
        }
    }
    return Text+FLLMcpStep::Summary(*T);
}

void FLLAgent::Act(FLLSession& Owner,FString Action)
{
    auto& Flow=Owner.Flow;
    if(Action==TEXT("stop")){Stop(Owner);return;}
    auto* T=Viewed(Owner);
    if(!T){Owner.Report(TEXT("没有可操作的预览"));return;}
    const auto Ticket=T->Ticket;
    auto R=Data();
    if(Action==TEXT("allow") || Action==TEXT("confirm"))
    {
        if(T->bDestructive && Action!=TEXT("confirm"))
        {Owner.Report(TEXT("本次包含移除操作，请核对清单并明确确认删除"));return;}
        if(Action==TEXT("confirm") && !T->bDestructive)return;
        R=Flow.Review(Ticket,Action==TEXT("confirm"));
        if(Flag(R,TEXT("ok")) && T->Source!=EOrigin::MCP) R=Flow.Commit(*T,false);
    }
    else if(Action==TEXT("revert"))
    {
        auto A=Data(); A->SetStringField(TEXT("taskId"),T->Id);
        R=Flow.Dispatch(TEXT("RevertTask"),A,T->Source);
        if(Flag(R,TEXT("ok")))Focus(Owner);
    }
    else if(Action==TEXT("pause"))R=Flow.Control(*T,T->State==EState::Paused?TEXT("resume"):TEXT("pause"));
    else R=Flow.Control(*T,Action);
    if(!Flag(R,TEXT("ok")))Owner.Report(String(R,TEXT("error")));
    else if(Action==TEXT("revert"))Owner.Report(TEXT("已预览回退，核对后再确认"));
}

TSharedRef<SWidget> FLLSession::AssistantTools()
{
    using namespace LLUI;
    auto List=SNew(SVerticalBox);
    auto Add=[&List](FLLWidget Child,float Top=3.f){List->AddSlot().AutoHeight().Padding(0,Top,0,0)[Child];};
    auto DetailText=[](TFunction<FString()> Value,FLinearColor Color)
    {
        return SNew(STextBlock).Font(Font(9.5f,false)).AutoWrapText(true).LineHeightPercentage(1.125f)
            .Text_Lambda([Value]{return FText::FromString(Value());}).ColorAndOpacity(Color);
    };
    Add(Section(TEXT("Codex"),TEXT("LEVEL AGENT")),0);
    Add(Button(TEXT("在视口中对话   Enter"),[this]{Codex.Show(*this);},Primary));
    Add(Dynamic([this]{return Codex.Caption();},9,Muted));
    Add(DetailText([]{return FString(TEXT("默认只发文字。要改已有物件，可附白盒参数。试跑时按 Enter 看图对话。"));},Muted),8);
    Add(Button(TEXT("本轮附白盒参数"),[this]{Agent.bShareScene=!Agent.bShareScene;},White,[this]{return Agent.bShareScene;}));
    Add(SNew(SBox).MinDesiredHeight(77)[SNew(SMultiLineEditableTextBox).Style(EntryStyle())
        .AutoWrapText(true).HintText(FText::FromString(TEXT("搭 5 个跳台，间距 1.4 米，右侧加坡道…")))
        .Text_Lambda([this]{return FText::FromString(Agent.Input);})
        .OnTextChanged_Lambda([this](const FText& Value){Agent.Input=Value.ToString().Left(4000);})],6);
    auto SampleText=[this](FString Caption,FString Prompt){return LLUI::Button(Caption,[this,Prompt]{Agent.Input=Prompt;});};
    Add(Pair(SampleText(TEXT("跳台路线"),TEXT("5 个跳台，间距 1.4 米，旁边加一条坡道和门洞")),
        SampleText(TEXT("空中长桥"),TEXT("搭一座 6 段的桥，宽度 2 米"))));
    Add(Pair(SampleText(TEXT("回环跑道"),TEXT("建一条 4 段跳台回环，间距 1.2 米，左侧绕回起点")),
        SampleText(TEXT("从选中件延伸"),TEXT("从选中平台出发，3 段攀爬，高差 1.5 米，右侧绕回起点"))));
    Add(Button(TEXT("发送给 Codex"),[this]{Agent.Request(*this);},Primary));
    Add(DetailText([this]{return Agent.Answer;},Muted),6);
    Add(Section(TEXT("任务"),TEXT("TASK")),14);
    Add(Tile(Ink,Dynamic([this]{return Agent.Status(*this);},10,Signal,true),FMargin(9)),8);
    Add(Tile(Well,DetailText([this]{return Agent.Detail(*this);},Ink),FMargin(9)),0);
    Add(Pair(Button(TEXT("上一步"),[this]{Agent.InspectorIndex=FMath::Max(Agent.InspectorIndex-1,0);}),
        Button(TEXT("下一步"),[this]{if(auto* T=Agent.Viewed(*this))Agent.InspectorIndex=FMath::Min(Agent.InspectorIndex+1,T->Steps.Num()-1);})));
    Add(Button(TEXT("预览回退本轮"),[this]{Agent.Act(*this,TEXT("revert"));}));
    Add(Button(TEXT("查看最新请求"),[this]{Agent.Focus(*this);},White,[this]{
        auto* CurrentTask=Flow.Latest();return CurrentTask && CurrentTask->Ticket!=Agent.ViewedTicket;
    }));
    Add(Button(TEXT("接收外部工具请求"),[this]
    {
        Flow.bAcceptExternal=!Flow.bAcceptExternal;
        if(!Flow.bAcceptExternal)Flow.PauseExternal();
    },White,[this]{return Flow.bAcceptExternal;}),8);
    Add(DetailText([]{return FString(TEXT("不启动 MCP 服务。外部写入须逐次核准，随时可手工修改。"));},Muted),5);
    return List;
}
