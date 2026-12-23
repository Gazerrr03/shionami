#include "LLWorkflow.h"
#include "LLSession.h"
#include "LLModel.h"
#include "LevelUtils.h"
#include "Components/DynamicMeshComponent.h"
#include "Engine/World.h"
#include "DrawDebugHelpers.h"

using namespace LLFlow;

FLLWorkflow::FTask* FLLWorkflow::Lookup(const FString& Id)
{
    return Tasks.FindByPredicate([&](const FTask& T){return T.Id==Id || T.Ticket==Id;});
}
FLLWorkflow::FTask* FLLWorkflow::Latest()
{
    return Lookup(LastId);
}
FLLWorkflow::FTask* FLLWorkflow::Running()
{
    return Tasks.FindByPredicate([](const FTask& T){return T.State==EState::Running || T.State==EState::Paused;});
}

void FLLWorkflow::Log(const FTask& T,const FString& Event) const
{
    if(Owner->Level.IsValid()) FLLRecords::Append(Owner->Level.Get(),Event,
        FString::Printf(TEXT("%s/%s %s %d/%d %s"),*Session,*T.Id,*T.Status(),T.Index,T.Steps.Num(),*T.Reason));
}

FLLWorkflow::FData FLLWorkflow::Conflict(FTask& T,const FString& Reason,FGuid Id)
{
    if(T.Steps.IsValidIndex(T.Index) && T.Steps[T.Index].NativeTool)T.Steps[T.Index].NativeTool->Abort();
    T.State=EState::Conflict; T.Reason=Reason;
    if (Owner && Owner->IsOpen()) Owner->Report(Reason);
    auto R=Failure(Reason,T.Status(),Id);
    R->SetStringField(TEXT("taskId"),T.Id);
    if(auto* Block=FLLCommands::Find(World.Get(),Id))
        R->SetObjectField(TEXT("current"),Describe({Block->Shape,Block->GetActorTransform()}));
    Log(T,TEXT("conflict"));
    return R;
}

/** 审批只通过本机工作台入口。新步骤不得超出已预览的对象、地图、期限和空间范围。 */
FLLWorkflow::FData FLLWorkflow::Review(FString Ticket,bool bAllowDestructive)
{
    if(!Bind() || !Ready())return Failure(TEXT("请先打开工作区，完成当前绘制或差异复核"));
    auto* T=Lookup(Ticket);
    if(!T || T->Session!=Session || T->Ticket!=Ticket || T->State!=EState::Preview ||
        FPlatformTime::Seconds()>T->Until)return Failure(TEXT("预览已失效，请重新预览"),TEXT("Expired"));
    if(T->Source==EOrigin::MCP && !bAcceptExternal)return Failure(TEXT("当前工作区已关闭外部工具"));
    if(T->bDestructive && !bAllowDestructive)return Failure(TEXT("需要单独确认删除、替换或发布"),TEXT("ApprovalRequired"));
    if(Running())return Failure(TEXT("已有进行中的任务，请先停止或完成"));
    if(!T->Ability.IsEmpty() && T->Ability!=ActiveAbility())return Conflict(*T,TEXT("角色或跑图能力已变，需重新检查路线"));
    if(T->bSelected && T->Selection!=Selection())return Conflict(*T,TEXT("选区已改变，请重新预览"));
    // 含移除的整批提案在首笔前先检查所有原件，跳过本批新建件和中间状态。
    if(T->Source==EOrigin::Assistant && T->bDestructive)
    {
        FStep Initial;
        for(const auto& S:T->Steps)
        {
            for(auto Key:S.Edits)Initial.Edits.Add(Key);
            for(const auto& Pair:S.Before)
                if(T->Bound.Contains(Pair.Key) && !Initial.Before.Contains(Pair.Key))
                    Initial.Before.Add(Pair.Key,Pair.Value);
        }
        FGuid Key;FString Problem;
        if(!Verify(*T,Initial,Key,Problem))return Conflict(*T,Problem,Key);
    }
    // 在第一笔快速编辑之前重查整批原生依赖，避免明知权限撤回或目标变化还执行前半段。
    for(const auto& S:T->Steps)if(auto Native=S.NativeTool)
    {
        FLLMcpStep Recheck;
        FString Error;
        if(!Recheck.Prepare(*Owner,Native->Intent,Error))return Conflict(*T,Error);
        if(Recheck.Target!=Native->Target || Recheck.Original!=Native->Original || Recheck.bStage!=Native->bStage)
            return Conflict(*T,TEXT("UE MCP · 目标已经改变，请重新预览"));
    }
    T->State=EState::Approved; T->Until=FPlatformTime::Seconds()+180.;
    Log(*T,TEXT("approved"));
    return Inspect(*T);
}

bool FLLWorkflow::Verify(FTask& T,FStep& Action,FGuid& Id,FString& Error)
{
    if(T.Session!=Session || !World.IsValid()){Error=TEXT("地图或世界已切换");return false;}
    if(!T.Ability.IsEmpty() && T.Ability!=ActiveAbility()){Error=TEXT("依赖的跑图能力已变，请重算");return false;}
    if(T.bSelected && T.Index==0 && Selection()!=T.Selection){Error=TEXT("选区已变化");return false;}
    bool bMoved=false;
    for(const auto& Pair:Action.Before)
    {
        Id=Pair.Key;
        auto* Actor=FLLCommands::Find(World.Get(),Id);
        if(!Actor || Actor!=T.Bound.FindRef(Id).Get() || Actor->IsActorBeingDestroyed())
        {Error=TEXT("目标被删除、替换或卸载，请重读目标");return false;}
        if(Actor->GetLevel()!=Layer.Get() || Actor->IsLockLocation() || FLevelUtils::IsLevelLocked(Actor) ||
            (Actor->Shape.bProtected && Action.Edits.Contains(Id)))
        {Error=TEXT("目标已锁定或不是当前关卡对象");return false;}
        const FLLItem Actual{Actor->Shape,Actor->GetActorTransform()};
        if(Actual.Same(Pair.Value) && Revisions.FindRef(Id)==T.Versions.FindRef(Id))continue;
        // 只允许已经开始铺设的桥随未完成的终点移动，普通编辑票据一律拒绝。
        if(Action.Op==TEXT("connect") && Id==Action.To && T.Index>0 && Action.Segment>0 &&
            Actual.Shape==Pair.Value.Shape && !Actual.Pose.Equals(Pair.Value.Pose))bMoved=true;
        else {Error=TEXT("几何、原生变换或版本已变，保留现场内容");return false;}
    }
    if(bMoved)
    {
        auto* End=FLLCommands::Find(World.Get(),Action.To);
        const FLLItem Target{End->Shape,End->GetActorTransform()};
        auto Last=T.Steps[T.Index-1].JoinPoint;
        Id=Action.To;
        for(int32 I=T.Index;I<T.Steps.Num();++I)
        {
            auto& Link=T.Steps[I];
            if(Link.Op!=TEXT("connect") || Link.To!=Id || Link.Segment==0)break;
            const auto Start=Link.Before.FindChecked(Link.From);
            if(!Link.BuildLink(Start,Target,Last,false,Error))return false;
            for(auto& Piece:Link.After)
                if(!T.Scope.IsInsideOrOn(Bounds(Piece.Value).Min) || !T.Scope.IsInsideOrOn(Bounds(Piece.Value).Max))
                {Error=TEXT("新终点超出确认范围，需重新预览");return false;}
            Last=Link.JoinPoint;Link.bRecomputed=true;
        }
        T.Versions.Add(Id,Revisions.FindRef(Id));
    }
    for(auto Key:Action.Edits)
    {
        Id=Key;
        if(!Action.Before.Contains(Key) && FLLCommands::Find(World.Get(),Key))
        {Error=TEXT("待创建身份已被占用");return false;}
    }
    return true;
}

void FLLWorkflow::Remember(FTask& T,FStep& Action)
{
    auto Row=Data();
    Row->SetNumberField(TEXT("sequence"),T.Index+1);
    Row->SetStringField(TEXT("op"),Action.Op);
    Row->SetStringField(TEXT("route"),FLLMcpStep::Path(T,T.Index));
    if(Action.NativeTool)
    {
        Row->SetStringField(TEXT("tool"),Action.NativeTool->Tool);
        Row->SetBoolField(TEXT("deferred"),Action.NativeTool->bStage);
        Row->SetStringField(TEXT("receipt"),Action.NativeTool->Receipt.Left(240));
    }
    Row->SetBoolField(TEXT("recomputed"),Action.bRecomputed);
    TArray<TSharedPtr<FJsonValue>> Changed;
    for(auto Id:Action.Edits)
    {
        if(!T.Touched.Contains(Id) && Action.Before.Contains(Id)) T.Originals.Add(Id,Action.Before[Id]);
        T.Touched.Add(Id);
        auto* A=FLLCommands::Find(World.Get(),Id);
        auto V=Data();V->SetStringField(TEXT("id"),Id.ToString());
        if(A)
        {
            const FLLItem Actual{A->Shape,A->GetActorTransform()};
            T.Bound.Add(Id,A);T.Applied.Add(Id,Actual);V=Describe(Actual);
            V->SetBoolField(TEXT("collision"),A->Mesh() && A->Mesh()->IsQueryCollisionEnabled());
        }
        else
        {
            T.Applied.Remove(Id); T.Bound.Remove(Id);
            V->SetBoolField(TEXT("deleted"),true);
        }
        T.Versions.Add(Id,++Revisions.FindOrAdd(Id));
        Changed.Add(MakeShared<FJsonValueObject>(V));
    }
    Row->SetArrayField(TEXT("results"),Changed);
    Row->SetStringField(TEXT("transaction"),Owner->bPlaying?TEXT("PlayJournal"):Owner->IsDraft()?TEXT("Draft"):TEXT("Editor"));
    Row->SetStringField(TEXT("at"),FDateTime::UtcNow().ToIso8601());
    T.History.Add(MakeShared<FJsonValueObject>(Row));
    ++T.Index;
}

/** 当前一笔完整成功后才推进，失败保留现场并阻止所有迟到的后续写入。 */
FLLWorkflow::FData FLLWorkflow::Step(FTask& T)
{
    if(T.State!=EState::Running)return Failure(TEXT("任务未运行"));
    if(FPlatformTime::Seconds()>T.Until){T.State=EState::Expired;return Failure(TEXT("授权已过期"),T.Status());}
    if(!Ready())return Failure(TEXT("当前操作尚未结束，本步未执行"),TEXT("Busy"));
    if(!T.Special.IsEmpty())return Special(T);
    if(!T.Steps.IsValidIndex(T.Index))return Conflict(T,TEXT("未找到下一步"));
    auto& Action=T.Steps[T.Index];
    FGuid Id;
    FString Error;
    if(!Verify(T,Action,Id,Error))return Conflict(T,Error,Id);
    TGuardValue<bool> Guard(bExecuting,true);
    if(auto Native=Action.NativeTool)
    {
        if(T.Source!=EOrigin::Assistant || T.bExternalDrive)return Conflict(T,TEXT("禁止借用 Codex 授权"));
        bool bDone=false;
        if(!Native->Advance(*Owner,bDone,Error))return Conflict(T,Error);
        if(!bDone){T.NextStep=FPlatformTime::Seconds()+.03;return Inspect(T);}
    }
    else
    {
        auto Current=Owner->Design();
        for(auto Key:Action.Edits)
        {
            if(const auto* Item=Action.After.Find(Key))Current.Add(Key,*Item);
            else Current.Remove(Key);
        }
        if(!FLLModel::ValidateSeams(Current,Action.Edits,Error))return Conflict(T,Error);
        if(!Owner->Change(MoveTemp(Current),Owner->Chosen))return Conflict(T,Owner->Notice,Id);
    }
    if (T.Index==0 && T.SuggestedStart && Owner->Spawn.Equals(*T.SuggestedStart,1.) &&
        !Owner->bPlaying && Action.Op==TEXT("box") && Action.After.Num()==1)
    {
        const auto& First=Action.After.CreateConstIterator().Value();
        Owner->Spawn=First.Pose.TransformPosition(FVector(0,0,First.Shape.Height));
        Owner->SpawnLook=FRotator(-12,First.Pose.Rotator().Yaw,0);
        Owner->AnchorStart(FLLCommands::Find(World.Get(),First.Shape.Id));
    }
    Remember(T,Action);
    T.NextStep=FPlatformTime::Seconds()+.35;
    if(T.Index>=T.Steps.Num())
    {
        T.State=EState::Finished;T.FinishedAt=FPlatformTime::Seconds();
        FString Completion=T.bRevert?TEXT("已回退本轮，保留手工修改"):FString::Printf(TEXT("已完成 %d 步，碰撞已更新"),T.Index);
        if(Action.NativeTool)Completion=FLLMcpStep::Path(T)+TEXT(" · ")+(Action.NativeTool->bStage?Action.NativeTool->Receipt:TEXT("已核验完成"));
        else if (Owner->bPlaying) Completion+=TEXT(" · 结束试跑后复核");
        else if(Owner->IsDraft())Completion+=TEXT(" · 草案可直接试跑");
        else Completion+=TEXT(" · 尚未保存关卡");
        Owner->Report(Completion);
        if(T.bRevert)
            if(auto* Original=Lookup(T.Reverts))Original->State=EState::Reverted;
    }
    Log(T,TEXT("step"));
    auto Result=Inspect(T,T.Index-1);
    Result->SetBoolField(TEXT("applied"),!Action.NativeTool || (!Action.NativeTool->bStage && !Action.NativeTool->bRead));
    Result->SetStringField(TEXT("result"),Owner->bPlaying?TEXT("AppliedInPlay"):Owner->IsDraft()?TEXT("AppliedInDraft"):TEXT("CommittedToEditor"));
    if(T.bQuick && Action.After.Num()==1)Result->SetStringField(TEXT("id"),Action.After.CreateConstIterator().Key().ToString());
    return Result;
}

FLLWorkflow::FData FLLWorkflow::Commit(FTask& T,bool bRemote)
{
    if(T.State==EState::Preview)return Failure(TEXT("请在工作区核对该任务的操作范围并授权"),TEXT("ApprovalRequired"));
    if(T.State!=EState::Approved || T.Session!=Session)return Failure(TEXT("预览已消费、停止或过期"),T.Status());
    if (Running() || !Ready())return Failure(TEXT("有未完成的任务、复核或工具操作"),TEXT("Busy"));
    if (bRemote && T.Source!=EOrigin::MCP)return Failure(TEXT("不能使用其他调用方的授权"));
    T.bExternalDrive=bRemote;
    T.State=EState::Running;
    T.LastSeen=FPlatformTime::Seconds();
    return Step(T);
}

FLLWorkflow::FData FLLWorkflow::Control(FTask& T,FString Action)
{
    Action.ToLowerInline();
    if(T.Final())return Failure(TEXT("任务已结束，不能重新启动"),T.Status());
    if(T.Source==EOrigin::MCP && !bAcceptExternal && Action!=TEXT("stop"))return Failure(TEXT("当前工作区已关闭外部工具"));
    if(Action==TEXT("stop"))
    {
        if(T.Steps.IsValidIndex(T.Index) && T.Steps[T.Index].NativeTool)T.Steps[T.Index].NativeTool->Abort();
        T.State=EState::Stopped;T.Reason=TEXT("任务已取消，保留已落地的部分");
    }
    else if (Action==TEXT("pause") && T.State==EState::Running)T.State=EState::Paused;
    else if (Action==TEXT("resume") && T.State==EState::Paused) {T.State=EState::Running;T.Reason.Reset();T.NextStep=FPlatformTime::Seconds()+.25;}
    else if(Action==TEXT("next") && T.State==EState::Running && T.bExternalDrive)
    {
        T.LastSeen=FPlatformTime::Seconds();
        return Step(T);
    }
    else return Failure(TEXT("当前状态不允许该动作"),T.Status());
    T.LastSeen=FPlatformTime::Seconds();
    Log(T,Action);return Inspect(T);
}

void FLLWorkflow::PauseExternal()
{
    if(!bAcceptExternal)
    {
        // 手动关闭入口即收回所有尚未消费的外部授权，不影响 Codex 预览。
        Reads.RemoveAll([](const FRead& R){return R.Source==EOrigin::MCP;});
        for(auto& Entry:Tasks)if(Entry.Source==EOrigin::MCP && !Entry.Final())Control(Entry,TEXT("stop"));
        if(Owner && Owner->Native.bFromTool && !Owner->Native.bDone)Owner->Native.Clear();
        return;
    }
    if(auto* T=Running();T && T->Source==EOrigin::MCP && T->State==EState::Running)
    {
        T->Reason=TEXT("已断开，待核对后继续"); Control(*T,TEXT("pause"));
    }
}

void FLLWorkflow::Tick()
{
    if(!Bind())return;
    const double Now=FPlatformTime::Seconds();
    for(auto& T:Tasks)
        if(!T.Final() && T.Until<Now)
        {
            if(T.Steps.IsValidIndex(T.Index) && T.Steps[T.Index].NativeTool)T.Steps[T.Index].NativeTool->Abort();
            T.State=EState::Expired;
        }
    auto* T=Running();
    if(!T || T->State!=EState::Running)return;
    // 外部任务每次确认一笔。断线不会自主铺设剩余操作。
    if(T->bExternalDrive)
    {
        if(Now-T->LastSeen>10.)PauseExternal();
        return;
    }
    if(Now>=T->NextStep && Ready())Step(*T);
}

FLLWorkflow::FData FLLWorkflow::Revert(FTask& Original,EOrigin Source)
{
    if(!Original.Final() || Original.bRevert || Original.State==EState::Reverted || !Original.Touched.Num())
        return Failure(TEXT("请先结束任务，并选择尚未回退的原任务"));
    FTask Plan;
    Plan.Id=FGuid::NewGuid().ToString();Plan.Key=Plan.Id;Plan.Source=Source;Plan.Session=Session;
    Plan.Title=TEXT("回退上一轮，保留已手改部分");Plan.bRevert=true;Plan.Reverts=Original.Id;
    Plan.Versions=Revisions;
    FStep Action; Action.Op=TEXT("revert");
    for(auto Key:Original.Touched)
    {
        auto* A=FLLCommands::Find(World.Get(),Key);
        auto* Expected=Original.Applied.Find(Key);
        if(A && (!Expected || A!=Original.Bound.FindRef(Key).Get() || !Expected->Same({A->Shape,A->GetActorTransform()}) ||
            A->Shape.bProtected || A->IsLockLocation() || Revisions.FindRef(Key)!=Original.Versions.FindRef(Key)))
            Plan.Retained.Add(Key);
        else if (!A && Expected)Plan.Retained.Add(Key);
    }
    // 一次切割或笔刷影响的对象必须一起回退，否则保留整组。
    for(int32 Loop=0;Loop<Original.Index;++Loop)
    {
        const int32 Previous=Plan.Retained.Num();
        for(int32 I=0;I<Original.Index;++I)
            if(Original.Steps.IsValidIndex(I) && Original.Steps[I].Edits.Intersect(Plan.Retained).Num())
                Plan.Retained.Append(Original.Steps[I].Edits);
        if(Previous==Plan.Retained.Num())break;
    }
    for(auto Key:Original.Touched)
    {
        if(Plan.Retained.Contains(Key))continue;
        if(auto* A=FLLCommands::Find(World.Get(),Key))
        {
            Plan.Bound.Add(Key,A);Action.Before.Add(Key,{A->Shape,A->GetActorTransform()});
            Plan.Scope+=Bounds(Action.Before[Key]);
        }
        if(auto* Old=Original.Originals.Find(Key)) {Action.After.Add(Key,*Old);Plan.Scope+=Bounds(*Old);}
        else if(Action.Before.Contains(Key))Plan.bDestructive=true;
        else continue;
        Action.Edits.Add(Key);
    }
    if(Action.Edits.IsEmpty())return Failure(TEXT("本轮对象均已被手改或移除，未回退"),TEXT("Conflict"));
    Plan.Steps.Add(MoveTemp(Action));return Issue(MoveTemp(Plan));
}

