#include "LLSession.h"
#include "EngineUtils.h"
#include "Engine/PointLight.h"

using namespace LLFlow;

/** 在独立 NewMap 的未保存实例验证两种路径及回执。 */
void FLLSession::CheckCodexRoute()
{
    if(Timer<.45 || QAFrames<5)return;
    const bool Real=Suite==TEXT("CodexAuto");
    auto Next=[this](int N){Stage=N;Timer=0.;QAFrames=0;};
    auto* T=Agent.Viewed(*this);
    auto Fail=[&](FString Why){TestExit(false,FString::Printf(TEXT("stage=%d %s | %s | %s | %s"),Stage,*Why,*Agent.Answer,*Notice,T?*T->Reason:TEXT("-")));};
    const FString Label=TEXT("RouteLamp");
    auto Count=[&]{
        int32 N=0;
        for(TActorIterator<APointLight> It(Level.Get());It;++It)if(It->GetActorLabel()==Label)++N;
        return N;
    };
    auto LightIntent=Data();
    LightIntent->SetStringField(TEXT("op"),TEXT("ue"));
    LightIntent->SetStringField(TEXT("label"),Label);
    LightIntent->SetStringField(TEXT("tool"),TEXT("AddToSceneFromClass"));
    LightIntent->SetStringField(TEXT("kind"),TEXT("PointLight"));
    LightIntent->SetObjectField(TEXT("positionCm"),Vec(Spawn+FVector(600.,0.,400.)));
    auto Box=Data();
    Box->SetStringField(TEXT("op"),TEXT("box"));
    Box->SetObjectField(TEXT("baseCenterCm"),Vec(Spawn+FVector(600.,0.,0.)));
    Box->SetObjectField(TEXT("sizeCm"),Vec(FVector(400.,400.,100.)));
    auto Preview=[&](TArray<FData> Actions)
    {
        auto Plan=Data();
        TArray<TSharedPtr<FJsonValue>> Edits;
        for(auto& A:Actions)Edits.Add(MakeShared<FJsonValueObject>(A));
        Plan->SetArrayField(TEXT("edits"),Edits);
        Agent.ViewedTicket.Reset();Agent.Began=FPlatformTime::Seconds();
        Agent.Preview(*this,Flow.Context(0,EOrigin::Assistant),Plan,TEXT("在白盒上方添加点光源"));
        T=Agent.Viewed(*this);
    };
    switch(Stage)
    {
    case 0:
    {
        if(Count() || !Design().IsEmpty() || IsDraft())return Fail(TEXT("dirty fixture"));
        const auto Tools=FLLMcpStep::Available();
        UE_LOG(LogTemp,Display,TEXT("LLQA tools=%s"),*FString::Join(Tools,TEXT(",")));
        if(!Tools.Contains(TEXT("AddToSceneFromClass")))return Fail(TEXT("tools not registered"));
        Flow.bUseMcp=false;
        Preview({Box,LightIntent});
        if(T || Count() || !Design().IsEmpty())return Fail(TEXT("disabled MCP"));
        Flow.bUseMcp=true;
        Action(EKeys::Enter,false);
        if(!Codex.bOpen || !Codex.EditorEntry.IsValid())return Fail(TEXT("inline key"));
        Codex.Question=TEXT("在平台上方放一盏点光源。");
        if(Real)
        {
            Codex.Model=TEXT("gpt-6.3-astra");Codex.Effort=TEXT("medium");
            Agent.Input=TEXT("仅两项操作。沿 X 正向在底面中心 [600,0,0] 创建 400×400×100 厘米的一个长方体白盒，再在 [600,0,400] 放置一个名称为 RouteLamp 的 UE 原生 PointLight。");
            Agent.Request(*this);
            if(!Agent.Waiting())return Fail(TEXT("CLI not started"));
        }
        else Preview({Box,LightIntent});
        Next(1);break;
    }
    case 1:
        if(Agent.Waiting())return;
        if(!T || T->State!=EState::Preview || T->Steps.Num()!=2 || Count() || !Design().IsEmpty() ||
           FLLMcpStep::Path(*T,0)!=TEXT("快速编辑") || FLLMcpStep::Path(*T,1)!=TEXT("UE MCP"))return Fail(TEXT("mixed preview"));
        FrameBounds(T->Scope);
        Next(2);break;
    case 2:
    {
        int32 Lines=0,Markers=0;
        Flow.Draw([&](FVector,FVector,FColor,float){++Lines;},[&](FVector,int32,FColor){++Markers;});
        if(Lines<60 || Markers!=2)return Fail(TEXT("3D route geometry"));
        Capture(TEXT("route-preview"));Agent.Act(*this,TEXT("allow"));Next(3);break;
    }
    case 3:
        if(!T || T->State==EState::Conflict)return Fail(TEXT("execution conflict"));
        if(!T->Final())return;
        if(Count()!=1 || T->Index!=2 || Design().Num()!=1 || T->Steps[1].NativeTool->Receipt.IsEmpty())return Fail(TEXT("receipt"));
        Capture(TEXT("route-complete"));
        UE_LOG(LogTemp,Display,TEXT("LLQA mixed=%s model=%s"),*FLLMcpStep::Path(*T),*Agent.ModelUsed);
        if(Real)return TestExit(Agent.ModelUsed.Contains(Codex.Model),TEXT("real Codex model / mixed proposal / verified native light"));
        Next(4);break;
    case 4:
    {
        auto Read=Data();Read->SetStringField(TEXT("op"),TEXT("ue"));Read->SetStringField(TEXT("tool"),TEXT("GetActorTransform"));Read->SetStringField(TEXT("target"),Label);
        Preview({Read});
        if(!T || FLLMcpStep::Path(*T)!=TEXT("UE MCP"))return Fail(TEXT("native read"));
        Agent.Act(*this,TEXT("allow"));Next(5);break;
    }
    case 5:
        if(T && !T->Final() && T->State!=EState::Conflict)return;
        if(!T || T->State!=EState::Finished || T->Steps[0].NativeTool->Receipt.IsEmpty())return Fail(TEXT("native receipt"));
        Preview({LightIntent});
        if(T || Count()!=1)return Fail(TEXT("duplicate"));
        BeginDraft();
        LightIntent->SetStringField(TEXT("label"),TEXT("DraftOnly"));
        Preview({LightIntent});
        if(!IsDraft() || !T || !T->Steps[0].NativeTool->bStage)return Fail(TEXT("draft boundary"));
        Agent.Act(*this,TEXT("allow"));Next(6);break;
    case 6:
        if(T && !T->Final() && T->State!=EState::Conflict)return;
        if(!T || McpQueue.Draft.Num()!=1 || Count()!=1 || !Design().IsEmpty())return Fail(TEXT("unexpected draft write"));
        StashDraft(false);
        DropDraft();
        if(!McpQueue.Draft.IsEmpty())return Fail(TEXT("draft leak"));
        ListDrafts();RestoreDraft();
        if(!IsDraft() || McpQueue.Draft.Num()!=1)return Fail(TEXT("native-only stash"));
        if(!Vector(McpQueue.Draft[0],TEXT("positionCm"),QAStart))return Fail(TEXT("deferred pose"));
        QAStart+=FVector(250,-125,75);
        PositionDraft();DraftTarget=FVector(250,-125,75);bPositionChosen=true;CommitDraft();
        if(IsDraft() || McpQueue.Pending.Num()!=1)return Fail(TEXT("deferred placement"));
        Next(10);break;
    case 10:
        if(!T || T->State!=EState::Preview || T->Steps.Num()!=1 || !T->Steps[0].NativeTool ||
            T->Steps[0].NativeTool->bStage || !T->Steps[0].NativeTool->Pose.GetLocation().Equals(QAStart,.1))
            return Fail(TEXT("deferred offset or confirmation"));
        for(TActorIterator<APointLight> It(Level.Get());It;++It)
            if(It->GetActorLabel()==TEXT("DraftOnly"))return Fail(TEXT("approval reused"));
        Agent.Stop(*this);BeginDraft();Codex.Show(*this);
        Preview({Box});
        Next(7);break;
    case 7:
        if(Timer<1.4)return;
        if(!T || T->State!=EState::Preview || !Design().IsEmpty())return Fail(TEXT("no implicit approval"));
        Agent.Stop(*this);
        Sample();QABaseline=Design();
        if(QABaseline.Num()<3)return Fail(TEXT("sample"));
        {
            TArray<FGuid> IDs;QABaseline.GetKeys(IDs);
            // 按位置而非随机生成的 ID 固定演示目标，便于跨分辨率比对。
            IDs.Sort([this](const FGuid& L,const FGuid& R){
                auto Rank=[this](FGuid Key){
                    const auto P=QABaseline[Key].Pose.GetLocation();
                    if(P.X<0. && P.Y>400.)return 0;
                    if(FMath::IsNearlyEqual(P.X,600.,1.) && FMath::Abs(P.Y)<10.)return 1;
                    return 2;
                };
                return Rank(L)<Rank(R);
            });
            QABlock=IDs[0];
            auto Change=Data();Change->SetStringField(TEXT("op"),TEXT("height"));Change->SetStringField(TEXT("id"),IDs[1].ToString());
            Change->SetNumberField(TEXT("heightCm"),QABaseline[IDs[1]].Shape.Height+35.);
            auto Delete=Data();Delete->SetStringField(TEXT("op"),TEXT("delete"));Delete->SetStringField(TEXT("id"),QABlock.ToString());
            Box->SetObjectField(TEXT("baseCenterCm"),Vec(Spawn+FVector(170.,-560.,0.)));
            Codex.Question=TEXT("左侧加一块落脚台，后方平台升高 35 厘米，删掉右边的矮台。");
            Preview({Box,Change,Delete});
            Agent.Answer=TEXT("绿框是新增的落脚台，黄框标出调整后的高度，红框是要移除的矮台。点击清单可以逐项定位。");
            if(!T || !T->bDestructive || T->Steps.Num()!=3)return Fail(TEXT("review plan"));
            FrameBounds(T->Scope);
        }
        Next(8);break;
    case 8:
    {
        TSet<FColor> Colors;
        Flow.Draw([](FVector,FVector,FColor,float){},[&](FVector,int32,FColor Color){Colors.Add(Color);});
        if(Colors.Num()!=3 || !Colors.Contains(ChangeColor(EChange::Remove)) ||
           !Colors.Contains(ChangeColor(EChange::Create)) || !Colors.Contains(ChangeColor(EChange::Adjust)))return Fail(TEXT("semantic colors"));
        Capture(TEXT("route-colors"));
        Agent.Act(*this,TEXT("allow"));
        if(!T || T->State!=EState::Preview || !FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("missing destructive gate"));
        Agent.Act(*this,TEXT("confirm"));Next(11);break;
    }
    case 11:
        if(T && T->State==EState::Running)return;
        if(!T || T->State!=EState::Finished || Design().Contains(QABlock) || FLLCommands::Changes(QABaseline,Design()).Num()!=3)
            return Fail(TEXT("batch receipt"));
        for(int32 I=0;I<3;++I)Edit(TEXT("undo"));
        if(!FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("undo batch"));
        Chosen=QABlock;Codex.PreviewDelete(*this,false,TEXT("删除这个"));
        T=Agent.Viewed(*this);
        if(!T || !T->bDestructive || !Design().Contains(QABlock) || Agent.Waiting())return Fail(TEXT("delete preview"));
        Agent.Stop(*this);
        if(!FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("cancelled delete"));
        Codex.Hide(*this);DropDraft();
        TestExit(!bQABadImage,TEXT("fast first / MCP light / 3 colors / final approval / protected removal gate / undo / cancel"));break;
    }
}
