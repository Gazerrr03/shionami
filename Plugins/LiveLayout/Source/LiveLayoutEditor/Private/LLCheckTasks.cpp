#include "LLSession.h"
#include "LLWorkflow.h"
#include "LLRecords.h"
#include "Editor.h"
#include "Engine/World.h"
#include "ScopedTransaction.h"
#include "GameFramework/CharacterMovementComponent.h"

using namespace LLFlow;

/** 在单次真实编辑器进程内交替使用原生变换、白盒命令、工作台确认及结构化请求。 */
void FLLSession::CheckTasks()
{
    if (Timer<.25 || QAFrames<4) return;
    int32 Total=0;
    auto Require=[&](bool Ok,const TCHAR* Label)
    {
        if(Ok)
        {
            ++Total;
            UE_LOG(LogTemp,Display,TEXT("LLQA task %s"),Label);
        }
        else TestExit(false,FString(Label)+TEXT(" / ")+Notice);
        return Ok;
    };
    auto Call=[&](const TCHAR* Key,FData In){return Flow.Dispatch(Key,In,EOrigin::MCP);};
    auto Context=[&]{return Call(TEXT("GetContext"),Data());};
    auto MakeRequest=[&](const FData& Read,FString Id)
    {
        auto O=Data(); O->SetStringField(TEXT("taskId"),Id);O->SetStringField(TEXT("operationId"),Id+TEXT("-01"));
        O->SetStringField(TEXT("contextId"),String(Read,TEXT("contextId")));
        O->SetStringField(TEXT("session"),String(Read,TEXT("session")));
        O->SetStringField(TEXT("editorInstance"),String(Read,TEXT("editorInstance")));
        return O;
    };
    auto PreviewHeight=[&](FGuid Id)
    {
        auto Args=MakeRequest(Context(),TEXT("probe"));
        Args->SetNumberField(TEXT("heightCm"),333.);
        Args->SetStringField(TEXT("id"),Id.ToString());
        return Call(TEXT("PreviewHeight"),Args);
    };
    auto NativeMove=[&](FGuid Id,FVector To)
    {
        FScopedTransaction Transaction(FText::FromString(TEXT("原生移动终点")));
        auto* A=FLLCommands::Find(Current(),Id);
        A->Modify();A->SetActorLocation(To);A->PostEditMove(true);
    };
    auto Approve=[&](FData Ticket)
    {
        return Flag(Flow.Review(String(Ticket,TEXT("previewId")),true),TEXT("ok"));
    };
    auto Control=[&](FString Id,FString Action)
    {
        auto O=Data();O->SetStringField(TEXT("taskId"),Id);O->SetStringField(TEXT("action"),Action);
        if(auto* T=Flow.Lookup(Id))O->SetNumberField(TEXT("expectedCurrent"),T->Index);
        return Call(TEXT("ControlTask"),O);
    };
    if(Stage==0)
    {
        if (Timer<1.)return;
        const auto A=Box(FVector(-680,0,Ground),380,440,125), B=Box(FVector(680,0,Ground),380,440,125);
        const auto Keep=Box(FVector(0,760,Ground),500,420,75);
        const auto From=A.Shape.Id,To=B.Shape.Id,Side=Keep.Shape.Id;
        QABlock=To;
        if(!Require(Change({{From,A},{To,B},{Side,Keep}},To),TEXT("three stable design blocks")))return;
        auto Ticket=PreviewHeight(To);
        if(!Require(Flag(Ticket,TEXT("ok")) && !Flag(Ticket,TEXT("applied")) && Selected()->Shape.Height==125.,TEXT("preview only")))return;
        if(!Require(String(Call(TEXT("CommitPreview"),Ticket),TEXT("status"))==TEXT("ApprovalRequired"),TEXT("default read-only")))return;
        if(!Require(Approve(Ticket),TEXT("consent to exact ticket")))return;
        NativeMove(To,FVector(720,0,Ground));
        auto Conflict=Call(TEXT("CommitPreview"),Ticket);
        if(!Require(!Flag(Conflict,TEXT("ok")) && String(Conflict,TEXT("reread"))==To.ToString() &&
            Selected()->Shape.Height==125.,TEXT("reject stale after native move")))return;
        Ticket=PreviewHeight(To);
        if(!Approve(Ticket))return TestExit(false,TEXT("undo setup"));
        Edit(TEXT("undo"));
        if(!Require(!Flag(Call(TEXT("CommitPreview"),Ticket),TEXT("ok")) && Selected() &&
            Selected()->GetActorLocation().Equals(B.Pose.GetLocation(),.2),TEXT("invalidate on editor undo")))return;
        Ticket=PreviewHeight(Side);
        if(!Approve(Ticket))return TestExit(false,TEXT("delete setup"));
        auto WithoutSide=Design();WithoutSide.Remove(Side);
        Change(MoveTemp(WithoutSide),To);
        if(!Require(!Flag(Call(TEXT("CommitPreview"),Ticket),TEXT("ok")) && !Design().Contains(Side),TEXT("never resurrect deleted target")))return;
        Edit(TEXT("undo"));
        auto Read=Context();
        auto Request=MakeRequest(Read,TEXT("crossing"));
        auto Bridge=Data();Bridge->SetStringField(TEXT("op"),TEXT("connect"));
        Bridge->SetStringField(TEXT("from"),From.ToString());Bridge->SetStringField(TEXT("to"),To.ToString());
        Bridge->SetNumberField(TEXT("segments"),5);Bridge->SetNumberField(TEXT("widthCm"),180);
        Request->SetArrayField(TEXT("edits"),{MakeShared<FJsonValueObject>(Bridge)});
        Request->SetBoolField(TEXT("requiresTraversal"),true);
        Request->SetStringField(TEXT("mapPackage"),TEXT("/Game/Unrelated/NewMap"));
        if(!Require(String(Call(TEXT("PreviewEdit"),Request),TEXT("status"))==TEXT("WrongSession"),TEXT("same map name different package refused")))return;
        Request->RemoveField(TEXT("mapPackage"));
        Request->SetStringField(TEXT("editorInstance"),FGuid::NewGuid().ToString());
        if(!Require(!Flag(Call(TEXT("PreviewEdit"),Request),TEXT("ok")),TEXT("wrong editor refused")))return;
        Request->SetStringField(TEXT("editorInstance"),String(Read,TEXT("editorInstance")));
        if(!Require(!Flag(Flow.Dispatch(TEXT("PreviewEdit"),Request,EOrigin::Assistant),TEXT("ok")),TEXT("agent cannot use external grant")))return;
        auto Plan=Call(TEXT("PreviewEdit"),Request);
        if(!Require(Flag(Plan,TEXT("ok")) && Number(Plan,TEXT("total"))==5 && Design().Num()==3,TEXT("five-step bridge preview")))return;
        auto Duplicate=Call(TEXT("PreviewEdit"),Request);
        if(!Require(String(Plan,TEXT("previewId"))==String(Duplicate,TEXT("previewId")),TEXT("retry same proposal")))return;
        Bridge->SetNumberField(TEXT("widthCm"),220.);
        if(!Require(!Flag(Call(TEXT("PreviewEdit"),Request),TEXT("ok")),TEXT("operation replay altered data")))return;
        Bridge->SetNumberField(TEXT("widthCm"),180.);
        if(!Require(Approve(Plan),TEXT("approve bridge")))return;
        auto Commit=Call(TEXT("CommitEdit"),Plan);
        if(!Require(Flag(Commit,TEXT("applied")) && Design().Num()==4,TEXT("first visible step")))return;
        Call(TEXT("CommitEdit"),Plan);
        if(!Require(Design().Num()==4,TEXT("no repeat first step")))return;
        Control(TEXT("crossing"),TEXT("pause"));
        NativeMove(To,{680,145,Ground+70});
        Control(TEXT("crossing"),TEXT("next"));
        if(!Require(Design().Num()==4,TEXT("paused after hand edit")))return;
        Control(TEXT("crossing"),TEXT("resume"));
        for(int I=1;I<5;++I)
        {
            auto Replay=Data();Replay->SetStringField(TEXT("taskId"),TEXT("crossing"));Replay->SetStringField(TEXT("action"),TEXT("next"));
            if(!Require(String(Call(TEXT("ControlTask"),Replay),TEXT("status"))==TEXT("StepMismatch"),TEXT("missing step refused")))return;
            auto Step=Control(TEXT("crossing"),TEXT("next"));
            Replay->SetNumberField(TEXT("expectedCurrent"),I);
            if(!Require(String(Call(TEXT("ControlTask"),Replay),TEXT("status"))==TEXT("StepMismatch"),TEXT("duplicate step refused")))return;
            if(!Require(Flag(Step,TEXT("ok")) && Design().Num()==4+I,TEXT("acknowledged bridge step")))return;
        }
        if(!Require(Design().Num()==8,TEXT("only expected steps created")))return;
        auto* Built=Flow.Lookup(TEXT("crossing"));
        const auto Last=Built->Steps.Last().JoinPoint;
        if(!Require(Built->Final() && Built->Steps[1].bRecomputed && Last.Y>65. && FMath::Abs(Last.Z-Ground-195.)<.2,
            TEXT("actual bridge follows new endpoint")))return;
        auto Saved=Built->Steps[0].After.CreateConstIterator().Key();
        auto Hand=Design();
        Hand[Saved].Shape.Height=65.;Hand[Side].Pose.AddToTranslation({100,0,0});
        if(!Require(Change(Hand,Side),TEXT("human edits first segment and unrelated side")))return;
        auto Undo=Call(TEXT("RevertTask"),Plan);
        if(!Require(Flag(Undo,TEXT("destructive")) && Number(Undo,TEXT("remove"))==4 && Approve(Undo),TEXT("reverse only untouched work")))return;
        auto Outcome=Call(TEXT("CommitEdit"),Undo);
        if(!Require(Flag(Outcome,TEXT("ok")) && Design().Num()==4 && Design()[Saved].Same(Hand[Saved]) &&
            Design()[Side].Same(Hand[Side]) && Design()[To].Same(Hand[To]),TEXT("manual work preserved")))return;
        auto NewPlan=MakeRequest(Context(),TEXT("changed-preset"));
        NewPlan->SetArrayField(TEXT("edits"),{MakeShared<FJsonValueObject>(Bridge)});
        NewPlan->SetBoolField(TEXT("requiresTraversal"),true);
        auto Pending=Call(TEXT("PreviewEdit"),NewPlan);
        Preset(0);
        if(!Require(!Approve(Pending),TEXT("capability invalidation")))return;
        Preset(3);
        auto StopPlan=MakeRequest(Context(),TEXT("stop"));
        auto Drop=Data(); Drop->SetStringField(TEXT("op"),TEXT("box"));
        Drop->SetObjectField(TEXT("baseCenterCm"),Vec({300,750,Ground}));
        Drop->SetObjectField(TEXT("sizeCm"),Vec({100,150,125}));
        StopPlan->SetArrayField(TEXT("edits"),{MakeShared<FJsonValueObject>(Drop),MakeShared<FJsonValueObject>(Bridge)});
        auto Ready=Call(TEXT("PreviewEdit"),StopPlan);
        if(!Require(Approve(Ready) && Flag(Call(TEXT("CommitEdit"),Ready),TEXT("ok")),TEXT("start cancellable chain")))return;
        Control(TEXT("stop"),TEXT("stop"));
        Call(TEXT("CommitEdit"),Ready);
        Control(TEXT("stop"),TEXT("resume"));Control(TEXT("stop"),TEXT("next"));
        QABaseline=Design();
        if(!Require(QABaseline.Num()==5,TEXT("stopped no immediate writes")))return;
        Stage=1; Timer=0; QAFrames=0; return;
    }
    if(Stage==1)
    {
        if(Timer<1.2)return;
        if(!Require(FLLCommands::Changes(QABaseline,Design()).IsEmpty(),TEXT("no delayed writes")))return;
        auto Old=PreviewHeight(QABlock);
        BeginDraft();
        if(!Require(!Flag(Call(TEXT("CommitPreview"),Old),TEXT("ok")) && Design().IsEmpty(),TEXT("preview world isolated")))return;
        DropDraft();
        auto External=PreviewHeight(QABlock);
        if(!Require(Approve(External),TEXT("external grant before disconnect")))return;
        Flow.bAcceptExternal=false;Flow.PauseExternal();
        if(!Require(!Flag(Context(),TEXT("ok")),TEXT("disabled external calls blocked")))return;
        auto New=Design();
        New[QABlock].Shape.Height+=25.;
        if(!Require(Change(New,QABlock),TEXT("manual edit still available")))return;
        Flow.bAcceptExternal=true;
        if(!Require(!Flag(Call(TEXT("CommitPreview"),External),TEXT("ok")),TEXT("external grant revoked")))return;
        auto Earlier=MakeRequest(Context(),TEXT("first-final"));
        auto BoxEdit=Data();BoxEdit->SetStringField(TEXT("op"),TEXT("box"));
        BoxEdit->SetObjectField(TEXT("baseCenterCm"),Vec({-1300,0,Ground}));
        BoxEdit->SetObjectField(TEXT("sizeCm"),Vec({120,120,120}));
        Earlier->SetArrayField(TEXT("edits"),{MakeShared<FJsonValueObject>(BoxEdit)});
        for(int I=0;I<=50;++I)
        {
            auto R=MakeRequest(Context(),I==0?FString(TEXT("first-final")):FString::Printf(TEXT("evict-%d"),I));
            R->SetArrayField(TEXT("edits"),Earlier->GetArrayField(TEXT("edits")));
            auto Ticket=Call(TEXT("PreviewEdit"),R);
            if(!Require(Flag(Ticket,TEXT("ok")),TEXT("history preview")))return;
            Control(String(R,TEXT("taskId")),TEXT("stop"));
        }
        Earlier->SetStringField(TEXT("contextId"),String(Context(),TEXT("contextId")));
        if(!Require(!Flow.Lookup(TEXT("first-final")) &&
            String(Call(TEXT("PreviewEdit"),Earlier),TEXT("status"))==TEXT("DuplicateOperation"),TEXT("evicted id replay refused")))return;
        return TestExit(true,TEXT("native move-delete-undo / version / scope / bridge recompute / pause-stop-retry / step cursor / 51 evictions / revoke grants / preserve hand edits / disconnected manual"));
    }
}
