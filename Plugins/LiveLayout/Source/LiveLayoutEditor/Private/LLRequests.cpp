#include "LLWorkflow.h"
#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "Engine/Level.h"
#include "LevelUtils.h"
#include "Serialization/JsonSerializer.h"

using namespace LLFlow;

void FLLWorkflow::ManualChange(const FLLState& Before,const FLLState& After)
{
    if(bExecuting || Tasks.IsEmpty() && Reads.IsEmpty())return;
    for(auto Key:FLLCommands::Changes(Before,After))++Revisions.FindOrAdd(Key);
}

FLLWorkflow::FData FLLWorkflow::Inspect(const FTask& T,int32 Since) const
{
    auto Out=Reply(T.Status());
    Out->SetStringField(TEXT("session"),T.Session);
    Out->SetStringField(TEXT("taskId"),T.Id);
    Out->SetStringField(TEXT("operationId"),T.Key);
    Out->SetStringField(TEXT("previewId"),T.Ticket);
    Out->SetStringField(TEXT("title"),T.Title);
    Out->SetStringField(TEXT("reason"),T.Reason);
    Out->SetStringField(TEXT("world"),WorldName());
    Out->SetNumberField(TEXT("current"),T.Index);
    Out->SetNumberField(TEXT("total"),T.Steps.Num());
    Out->SetBoolField(TEXT("done"),T.Final());
    Out->SetBoolField(TEXT("applied"),T.Index>0);
    Out->SetBoolField(TEXT("destructive"),T.bDestructive);
    Out->SetBoolField(TEXT("explicitNext"),T.bExternalDrive);
    Out->SetNumberField(TEXT("remainingSeconds"),FMath::Max(0.,T.Until-FPlatformTime::Seconds()));
    if (T.Scope.IsValid)
    {
        Out->SetObjectField(TEXT("minCm"),Vec(T.Scope.Min));
        Out->SetObjectField(TEXT("maxCm"),Vec(T.Scope.Max));
    }
    TArray<TSharedPtr<FJsonValue>> New,Retained;
    for(int32 I=FMath::Max(0,Since);I<T.History.Num();++I)New.Add(T.History[I]);
    Out->SetArrayField(TEXT("steps"),New);
    for(auto Key:T.Retained)Retained.Add(MakeShared<FJsonValueString>(Key.ToString()));
    Out->SetArrayField(TEXT("preserved"),Retained);
    if(T.Steps.IsValidIndex(T.Index))Out->SetStringField(TEXT("next"),T.Steps[T.Index].Op);
    if(T.State==EState::Preview || T.State==EState::Approved)
        for(auto& P:T.Preview->Values)Out->SetField(P.Key,P.Value);
    return Out;
}

FLLWorkflow::FData FLLWorkflow::Issue(FTask&& T)
{
    if(PastKeys.Contains(T.Key) || PastIds.Contains(T.Id) || T.Key.IsEmpty() || T.Key.Len()>96)
        return Failure(TEXT("该编号已经结束，请重新读取上下文并使用新编号"),TEXT("DuplicateOperation"));
    for(const auto& Existing:Tasks)
        if(Existing.Key==T.Key || Existing.Id==T.Id || Existing.Ticket==T.Id)
            return Failure(TEXT("该操作号或任务号已使用"),TEXT("DuplicateOperation"));
    if(Tasks.Num()>=48)
    {
        const int32 Old=Tasks.IndexOfByPredicate([](const FTask& Item){return Item.Final();});
        if(Old<0)return Failure(TEXT("待处理任务过多，请先取消旧预览"),TEXT("Busy"));
        PastKeys.Add(Tasks[Old].Key);PastIds.Add(Tasks[Old].Id);
        Tasks.RemoveAt(Old);
    }
    T.Until=FPlatformTime::Seconds()+180.;
    TArray<TSharedPtr<FJsonValue>> Planned;
    int32 Added=0,Modified=0,Removed=0;
    for(const auto& S:T.Steps)
    {
        auto Item=Data();Item->SetStringField(TEXT("op"),S.Op);
        Item->SetStringField(TEXT("route"),S.NativeTool?TEXT("UE MCP"):TEXT("快速编辑"));
        if(S.NativeTool)Item->SetStringField(TEXT("tool"),S.NativeTool->Tool);
        TArray<TSharedPtr<FJsonValue>> Ids;
        for(auto Id:S.Edits)
        {
            Ids.Add(MakeShared<FJsonValueString>(Id.ToString()));
            if(!S.After.Contains(Id))++Removed;
            else if(S.Before.Contains(Id))++Modified;
            else ++Added;
        }
        Item->SetArrayField(TEXT("targets"),Ids);
        Planned.Add(MakeShared<FJsonValueObject>(Item));
    }
    T.Preview->SetArrayField(TEXT("plan"),Planned);
    T.Preview->SetNumberField(TEXT("create"),Added);
    T.Preview->SetNumberField(TEXT("modify"),Modified);
    T.Preview->SetNumberField(TEXT("remove"),Removed);
    if (T.bQuick && T.Steps.Num() && T.Steps[0].After.Num())
    {
        const auto& S=T.Steps[0];
        const auto& First=S.After.CreateConstIterator().Value();
        auto Desc=Describe(First);
        for(const auto& V:Desc->Values)T.Preview->SetField(V.Key,V.Value);
        T.Preview->SetStringField(TEXT("operation"),S.Op);
        if(auto* Old=S.Before.Find(First.Shape.Id))T.Preview->SetNumberField(TEXT("previousHeightCm"),Old->Shape.Height);
    }
    LastId=T.Id;
    Tasks.Add(MoveTemp(T));
    return Inspect(Tasks.Last());
}

FLLWorkflow::FData FLLWorkflow::Preview(const FData& Args,const FRead& Context,EOrigin Source)
{
    FTask T;
    T.Id=String(Args,TEXT("taskId"),FGuid::NewGuid().ToString());
    T.Key=String(Args,TEXT("operationId"),T.Id);
    T.Title=String(Args,TEXT("title"),TEXT("白盒编辑")).Left(90);
    T.Source=Source;T.Session=Session;
    T.Request=FLLRecords::EncodeText(Args);
    T.bQuick=Flag(Args,TEXT("quick"));
    T.bSelected=Flag(Args,TEXT("selectionBound"));
    T.Selection=Context.Selection;
    if(T.Selection.IsEmpty() && T.bSelected)return Failure(TEXT("未选择对象"),TEXT("NoSelection"));
    if(T.Key.IsEmpty() || T.Key.Len()>96 || T.Id.IsEmpty() || T.Id.Len()>96 ||
        T.Id.Contains(TEXT("\n")) || T.Id.Contains(TEXT("\r")))return Failure(TEXT("任务号或操作号无效"));
    for(const auto& Other:Tasks)
        if(Other.Key==T.Key || Other.Id==T.Id || Other.Ticket==T.Id)
        {
            if(Source==Other.Source && T.Request==Other.Request)return Inspect(Other);
            return Failure(TEXT("操作号或任务号已使用，不能替换原请求"),TEXT("DuplicateOperation"));
        }
    if (Flag(Args,TEXT("requiresTraversal")) || Args->HasField(TEXT("abilityVersion")))
    {
        T.Ability=Context.Ability;
        if(T.Ability!=ActiveAbility() || String(Args,TEXT("abilityVersion"),Owner->EffectiveRun().Version())!=Owner->EffectiveRun().Version())
            return Failure(TEXT("跑图能力已改变，请重新评估路线"),TEXT("Conflict"));
    }
    if(T.bSelected && T.Selection!=Selection())return Failure(TEXT("选区已变化"),TEXT("Conflict"));
    FString Why;
    if(!BuildPlan(Args,Context,T,Why))return Failure(Why.IsEmpty()?TEXT("无法生成白盒预览"):Why);
    T.Versions=Context.Versions;
    for(const auto& Action:T.Steps)
        for(const auto& Pair:Action.Before)
        {
            const auto Key=Pair.Key;
            if(!Context.Design.Contains(Key))continue;
            auto* A=FLLCommands::Find(World.Get(),Key);
            if(!A || A!=Context.Actors.FindRef(Key).Get() || !Context.Design[Key].Same({A->Shape,A->GetActorTransform()}) ||
                T.Versions.FindRef(Key)!=Revisions.FindRef(Key))return Failure(TEXT("请重新读取已变动的对象"),TEXT("Conflict"),Key);
            T.Bound.Add(Key,A);
        }
    return Issue(MoveTemp(T));
}

FLLWorkflow::FData FLLWorkflow::Dispatch(FString Method,const FData& Request,EOrigin Source)
{
    if(!Bind())return Failure(TEXT("编辑器会话不可用或正在普通播放"),TEXT("Unavailable"));
    if(Source==EOrigin::MCP && !bAcceptExternal)return Failure(TEXT("已关闭当前工作区的外部工具"),TEXT("Disabled"));
    auto Args=Request;
    FString Raw;
    if(Request->TryGetStringField(TEXT("requestJson"),Raw))
    {
        TSharedPtr<FJsonObject> Parsed;
        if(Raw.Len()>256000 || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Raw),Parsed) || !Parsed)
            return Failure(TEXT("需要有效的 JSON 请求对象"));
        Args=Parsed.ToSharedRef();
    }
    auto* Host=GEditor->GetEditorWorldContext().World();
    auto Match=[&](const TCHAR* Key,const FString& Value){return !Args->HasField(Key) || String(Args,Key)==Value;};
    if(Number(Args,TEXT("schemaVersion"),1.)!=1. || !Match(TEXT("editorInstance"),Instance) ||
        !Match(TEXT("session"),Session) || !Match(TEXT("mapPackage"),Host->GetOutermost()->GetName()) ||
        !Match(TEXT("targetLevel"),Host->GetCurrentLevel()->GetOutermost()->GetName()) || !Match(TEXT("world"),WorldName()))
        return Failure(TEXT("实例、地图、图层、世界或会话不符"),TEXT("WrongSession"));
    if(Method==TEXT("GetContext"))return Context(int32(FMath::Clamp(Number(Args,TEXT("offset")),-1.,1.e8)),Source);
    if(Method==TEXT("GetTraversalProfile"))return Profile();
    const FString ContextId=String(Args,TEXT("contextId"));
    auto* Read=Reads.FindByPredicate([&](const FRead& Item)
    {
        return Item.Id==ContextId && Item.Session==Session && Item.Source==Source && Item.Until>FPlatformTime::Seconds();
    });
    if(Method==TEXT("GetTask") || Method==TEXT("ControlTask") || Method==TEXT("CommitEdit") ||
        Method==TEXT("CommitPreview") || Method==TEXT("RevertTask"))
    {
        const bool bCommit=Method.StartsWith(TEXT("Commit"));
        auto Key=String(Args,bCommit?TEXT("previewId"):TEXT("taskId"));
        auto* T=Lookup(Key);
        if(!T || T->Source!=Source || T->Session!=Session || (bCommit && Key!=T->Ticket))return Failure(TEXT("找不到本会话对应的票据"),TEXT("WrongSession"));
        if(Method==TEXT("GetTask"))return Inspect(*T,int32(FMath::Clamp(Number(Args,TEXT("since")),0.,1.e6)));
        if(Method==TEXT("ControlTask"))
        {
            const FString Action=String(Args,TEXT("action")).ToLower();
            // 上个回执的 current 即本次确认的游标。网络重发不能替用户确认下一笔。
            if(Action==TEXT("next") && Number(Args,TEXT("expectedCurrent"),-1.)!=double(T->Index))
            {
                auto R=Failure(TEXT("请先读取最新回执，将 current 作为 expectedCurrent 提交"),TEXT("StepMismatch"));
                R->SetStringField(TEXT("taskId"),T->Id);
                R->SetNumberField(TEXT("current"),T->Index);
                return R;
            }
            return Control(*T,Action);
        }
        if(Method==TEXT("RevertTask"))return Revert(*T,Source);
        if (Method==TEXT("CommitEdit"))
        {
            if(T->Key!=String(Args,TEXT("operationId")))return Failure(TEXT("操作号与票据不匹配"));
            if(T->Index>0 || T->State==EState::Stopped || T->State==EState::Reverted)return Inspect(*T);
        }
        return Commit(*T,Source==EOrigin::MCP);
    }
    if(!Read)return Failure(TEXT("上下文已过期或不属于此调用方，请先 GetContext"),TEXT("Expired"));
    if(Method==TEXT("PreviewFinish") || Method==TEXT("PublishNative"))
    {
        if(Source!=EOrigin::MCP || !Ready() || Owner->IsDraft() || Owner->bPlaying || Owner->Page!=ELLPage::Finish)
            return Failure(TEXT("请先在当前编辑世界打开深化页，发布只接受当前本机选区"),TEXT("ApprovalRequired"));
        auto& Native=Owner->Native;
        if(Method==TEXT("PreviewFinish"))
        {
            const TArray<TSharedPtr<FJsonValue>>* Keys=nullptr;
            if(!Args->TryGetArrayField(TEXT("ids"),Keys) || Keys->Num()!=Native.Selection.Num() ||
                !Match(TEXT("directory"),Native.Directory))return Failure(TEXT("范围或目录不符合本机选区"));
            TSet<FGuid> Ids;
            for(auto& Value:*Keys)
            {
                FGuid Id;
                if(!FGuid::Parse(Value->AsString(),Id) || !Read->Design.Contains(Id) || !Native.Selection.Contains(Id))
                    return Failure(TEXT("请选择明确的受管白盒"));
                auto* A=FLLCommands::Find(World.Get(),Id);
                if(!A || A!=Read->Actors.FindRef(Id).Get() || !Read->Design[Id].Same({A->Shape,A->GetActorTransform()}))
                    return Failure(TEXT("原件已变化"),TEXT("Conflict"),Id);
                Ids.Add(Id);
            }
            if(Ids.Num()!=Native.Selection.Num())return Failure(TEXT("选区不一致"));
            Native.Prepare(*Owner,Ids,true);
            return Native.Result();
        }
        if(!Native.bFromTool || !Native.bApproved || Native.Ticket.IsEmpty() || Native.Ticket!=String(Args,TEXT("previewId")))
            return Failure(TEXT("尚未授权此发布清单"),TEXT("ApprovalRequired"));
        if(!Native.bDone && !Native.Publish(*Owner,Native.Ticket))return Failure(Native.Message,TEXT("Conflict"));
        return Native.Result();
    }
    if(Method==TEXT("GetPlaytestFeedback"))
    {
        auto Result=Owner->RunReport.Feedback();
        Result->SetBoolField(TEXT("ok"),true);
        Result->SetStringField(TEXT("currentAbilityVersion"),Owner->EffectiveRun().Version());
        const FString Geometry=FLLRecords::SceneVersion(FLLCommands::Snapshot(World.Get()));
        Result->SetStringField(TEXT("currentGeometry"),Geometry);
        const FString Adapter=Owner->Walker.IsValid()?Owner->Walker->GetClass()->GetPathName():String(Profile(),TEXT("adapter"));
        const FString Label=Owner->Walker.IsValid()?Owner->Walker->RunnerLabel():String(Result,TEXT("runner"));
        Result->SetBoolField(TEXT("current"),String(Result,TEXT("class"))==Adapter &&
            Owner->RunReport.IsCurrent(Geometry,Owner->EffectiveRun(),Label));
        return Result;
    }
    if(Method==TEXT("CheckTraversal"))
    {
        FVector From,To;
        if(!Vector(Args,TEXT("from"),From) || !Vector(Args,TEXT("to"),To))return Failure(TEXT("需要起点和目标脚底坐标"));
        if(ActiveAbility()!=Read->Ability || !Match(TEXT("abilityVersion"),Owner->EffectiveRun().Version()))
            return Failure(TEXT("能力已变，请重读"),TEXT("Conflict"));
        auto R=FLLRunReport::Check(World.Get(),Owner->EffectiveRun(),From,To,String(Args,TEXT("action")),Owner->Walker.Get());
        R->SetBoolField(TEXT("ok"),true);R->SetStringField(TEXT("geometryVersion"),FLLRecords::SceneVersion(FLLCommands::Snapshot(World.Get())));
        return R;
    }
    if (Method==TEXT("PreviewHeight") || Method==TEXT("PreviewBox"))
    {
        Args->SetStringField(TEXT("op"),Method==TEXT("PreviewBox")?TEXT("box"):TEXT("height"));
        auto Wrapper=Data();
        Wrapper->SetArrayField(TEXT("edits"),{MakeShared<FJsonValueObject>(Args)});
        Wrapper->SetBoolField(TEXT("quick"),true);
        Wrapper->SetStringField(TEXT("title"),Method==TEXT("PreviewBox")?TEXT("外部请求 · 新建白盒"):TEXT("外部请求 · 修改高度"));
        return Preview(Wrapper,*Read,Source);
    }
    if(Method==TEXT("PreviewEdit"))return Preview(Args,*Read,Source);
    if(Method==TEXT("BeginPlaytest") || Method==TEXT("EndPlaytest") || Method==TEXT("ReviewPlayEdits"))
    {
        if (!Owner->IsOpen() || Owner->bPositioning)return Failure(TEXT("请先打开工作区，并结束定位"));
        if(Method==TEXT("ReviewPlayEdits"))
        {
            if(!Owner->bPending)return Failure(TEXT("没有待复核的修改"));
            auto R=Reply(TEXT("ReviewRequired"));
            R->SetStringField(TEXT("detail"),Owner->ReviewDetail());
            auto Ids=FLLCommands::Changes(Owner->Base,Owner->Live);
            Ids.Sort();
            const int32 Offset=int32(FMath::Clamp(Number(Args,TEXT("offset")),0.,double(Ids.Num())));
            const int32 End=FMath::Min(Offset+64,Ids.Num());
            R->SetNumberField(TEXT("affected"),Ids.Num());
            R->SetNumberField(TEXT("nextOffset"),End<Ids.Num()?End:-1);
            R->SetBoolField(TEXT("applied"),false);
            R->SetBoolField(TEXT("localReviewOnly"),true);
            auto Current=FLLCommands::Snapshot(World.Get());
            TArray<TSharedPtr<FJsonValue>> Rows;
            for(int32 I=Offset;I<End;++I)
            {
                const FGuid K=Ids[I];
                auto Row=Data();
                Row->SetStringField(TEXT("id"),K.ToString());
                Row->SetStringField(TEXT("groupId"),Owner->Journal.Membership.FindRef(K).ToString());
                const auto* Baseline=Owner->Base.Find(K);
                const auto* Simulated=Owner->Live.Find(K);
                const auto* Editor=Current.Find(K);
                const bool bTerrain=Baseline && Baseline->Shape.IsLandscape();
                if (Baseline) Row->SetObjectField(TEXT("baseline"),Describe(*Baseline));
                if (Simulated) Row->SetObjectField(TEXT("trial"),Describe(*Simulated));
                if (Editor) Row->SetObjectField(TEXT("current"),Describe(*Editor));
                Row->SetStringField(TEXT("change"),!Simulated?TEXT("remove"):!Baseline?TEXT("create"):TEXT("modify"));
                const bool Unchanged=(!Baseline && !Editor) || (Baseline && Editor && Baseline->Same(*Editor));
                const bool Aligned=(!Simulated && !Editor) || (Simulated && Editor && Simulated->Same(*Editor));
                Row->SetStringField(TEXT("comparison"),bTerrain?TEXT("RecheckLandscape"):Aligned?TEXT("AlreadyMatches"):
                    Unchanged?TEXT("Unchanged"):TEXT("Conflict"));
                Rows.Add(MakeShared<FJsonValueObject>(Row));
            }
            R->SetArrayField(TEXT("changes"),Rows);
            return R;
        }
        if(Owner->bPlaying!=(Method==TEXT("EndPlaytest")))return Failure(TEXT("当前不是对应的试跑状态"));
        FTask Plan;
        Plan.Id=FGuid::NewGuid().ToString();Plan.Key=String(Args,TEXT("operationId"),Plan.Id);
        Plan.Source=Source;Plan.Session=Session;Plan.Params=Args;
        Plan.Special=Method;Plan.Ability=Read->Ability;
        Plan.Title=Owner->bPlaying?TEXT("结束当前试跑，回到差异复核"):TEXT("以当前能力开始试跑");
        if(!Owner->bPlaying && Args->HasField(TEXT("start")))
        {
            FVector Start;
            if(!Vector(Args,TEXT("start"),Start) || Start.GetAbsMax()>1.e7) return Failure(TEXT("试跑起点须是有效的厘米坐标"));
            Plan.Title+=FString::Printf(TEXT(" · 起点 %.0f / %.0f / %.0f cm"),Start.X,Start.Y,Start.Z);
            Plan.Preview->SetObjectField(TEXT("start"),Vec(Start));
        }
        return Issue(MoveTemp(Plan));
    }
    return Failure(TEXT("未启用或不支持的操作"),TEXT("NotAllowed"));
}

FLLWorkflow::FData FLLWorkflow::Special(FTask& T)
{
    if(T.Ability!=ActiveAbility())return Conflict(T,TEXT("跑图能力已变"));
    if(T.Special==TEXT("BeginPlaytest"))
    {
        const FVector Previous=Owner->Spawn;
        const bool Marked=Owner->bSpawnMarked;
        const auto PreviousAnchor=Owner->StartAnchor;
        FVector Start;
        if(T.Params->HasField(TEXT("start")))
        {
            if(!Vector(T.Params,TEXT("start"),Start))return Conflict(T,TEXT("起点无效"));
            // 显式起点按本次请求落地，不能被上一块平台的跟随锚点覆盖。
            Owner->StartAnchor={};Owner->Spawn=Start;Owner->bSpawnMarked=true;
        }
        Owner->StartPlay();
        if(!Owner->bPlaying)
        {
            Owner->Spawn=Previous;Owner->bSpawnMarked=Marked;Owner->StartAnchor=PreviousAnchor;
            return Conflict(T,Owner->Notice);
        }
    }
    else if(T.Special==TEXT("EndPlaytest") && Owner->bPlaying)GEditor->RequestEndPlayMap();
    else return Conflict(T,TEXT("当前请求不可执行"));
    T.State=EState::Finished;
    return Reply(TEXT("PendingVerification"));
}
