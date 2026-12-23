#include "LLQuick.h"
#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "Misc/FileHelper.h"
#include "Misc/CommandLine.h"
#include "Misc/Paths.h"
#include "Serialization/JsonSerializer.h"

using namespace LLFlow;

void FLLQuick::Start()
{
    FGuid Id;
    if(!FApp::IsUnattended() || !FParse::Param(FCommandLine::Get(),TEXT("RenderOffscreen")) ||
       !FParse::Value(FCommandLine::Get(),TEXT("LLQuickJob="),Token) ||
       !FGuid::ParseExact(Token,EGuidFormats::Digits,Id))return;
    Token=Id.ToString();
    Folder=FPaths::ProjectSavedDir()/TEXT("Temp/LiveLayoutQuick")/Token;
    Began=FPlatformTime::Seconds();
}

/** 可直接粘贴白盒动作，避免 Skydive 已经给出精确坐标后再次请求模型。 */
bool FLLQuick::Submit(FLLSession& Owner,FString Text,bool bPlay,bool bShare)
{
    Text.TrimStartAndEndInline();
    Error.Empty();
    if(Text.IsEmpty() || Owner.Agent.Waiting() || Owner.Flow.Running() || bQueued || !Owner.CanEditNow() ||
       Owner.bPositioning || Owner.bConfirmTool || Owner.bPressed || !Owner.Points.IsEmpty() || (bPlay && Owner.bPlaying))
    {Error=TEXT("请先结束当前操作或补充搭建内容");return false;}
    auto Request=Data();
    if(Text.StartsWith(TEXT("{")) || Text.StartsWith(TEXT("[")))
    {
        if(Text.StartsWith(TEXT("[")))Text=TEXT("{\"edits\":")+Text+TEXT("}");
        TSharedPtr<FJsonObject> Parsed;
        if(!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text),Parsed) || !Parsed)
        {Error=TEXT("快速搭建 JSON 格式无效，未发送");return false;}
        Request=Parsed.ToSharedRef();
    }
    else Request->SetStringField(TEXT("prompt"),Text);
    if(bPlay && !Owner.IsDraft())
    {
        if(bShare && Owner.Design().Num()){Error=TEXT("原关卡请先确认编辑，再按 F7 自动跑图");return false;}
        Owner.BeginDraft();
        if(!Owner.IsDraft()){Error=TEXT("无法创建独立草案");return false;}
    }
    bRun=bPlay;Request->SetBoolField(TEXT("shareScene"),bShare);
    return Prepare(Owner,Request);
}

bool FLLQuick::Prepare(FLLSession& Owner,const FData& Request)
{
    auto& A=Owner.Agent;
    LastTicket=A.ViewedTicket;Ticket.Reset();Error.Reset();
    auto& Pilot=Owner.Pilot;
    const TArray<TSharedPtr<FJsonValue>>* Points=nullptr;
    TArray<FLLCourse::FPoint> Route;
    if(Request->HasField(TEXT("route")))
    {
        if(!Request->TryGetArrayField(TEXT("route"),Points) || Points->Num()>512)
        {Error=TEXT("路线最多支持 512 个落点");return false;}
        for(auto& V:*Points)
        {
            const TSharedPtr<FJsonObject>* P=nullptr;
            if(!V || !V->TryGetObject(P) || !*P){Error=TEXT("落点格式无效");return false;}
            auto Way=P->ToSharedRef();
            auto Action=String(Way,TEXT("action"),TEXT("walk"));
            FVector Target;
            const double Edge=Number(Way,TEXT("edgeCm"));
            if(!Vector(Way,TEXT("targetCm"),Target) || Target.GetAbsMax()>1.e7 || Edge<0. || Edge>1.e5 ||
                (Action!=TEXT("walk") && Action!=TEXT("climb") && Action!=TEXT("jump") && Action!=TEXT("drop")))
            {Error=TEXT("路线需要 targetCm 与合法的动作类型");return false;}
            Route.Add({Target,Action,Edge,0,TEXT("快速搭建")});
        }
    }
    auto Prompt=String(Request,TEXT("prompt")).TrimStartAndEnd();
    if(!Prompt.IsEmpty() && Request->HasField(TEXT("edits"))){Error=TEXT("请选择文字或 JSON 操作之一");return false;}
    if(!Prompt.IsEmpty())
    {
        if(Prompt.Len()>4000){Error=TEXT("文字输入最多 4000 字");return false;}
        A.Input=Prompt;A.bShareScene=Flag(Request,TEXT("shareScene"));A.Request(Owner);
        if(!A.Waiting() && (LastTicket==A.ViewedTicket || !A.Viewed(Owner))){Error=Owner.Notice;return false;}
    }
    else if(Request->HasField(TEXT("edits")))
    {
        const TArray<TSharedPtr<FJsonValue>>* Edits=nullptr;
        if(!Request->TryGetArrayField(TEXT("edits"),Edits) || Edits->IsEmpty() || Edits->Num()>128)
        {Error=TEXT("请提交 1 到 128 个白盒操作");return false;}
        for(auto& V:*Edits)
        {
            const TSharedPtr<FJsonObject>* Value=nullptr;
            if(!V || !V->TryGetObject(Value) || !*Value || String(Value->ToSharedRef(),TEXT("op")).Equals(TEXT("ue"),ESearchCase::IgnoreCase))
            {Error=TEXT("快速搭建 JSON 仅允许白盒操作");return false;}
        }
        auto C=Owner.Flow.Context(0,EOrigin::Assistant);
        if(!Flag(C,TEXT("ok"))){Error=String(C,TEXT("error"));return false;}
        if(auto* Old=A.Viewed(Owner);Old && Old->Source==EOrigin::Assistant && Old->State==EState::Preview)
            Owner.Flow.Control(*Old,TEXT("stop"));
        Owner.Codex.LogTurn(Owner,A);
        A.HistoryId.Reset();A.Deadline=0.;
        A.ViewedTicket.Reset();A.ModelUsed=TEXT("结构化输入 · 本机");A.Began=FPlatformTime::Seconds();
        A.Preview(Owner,C,Request,FString::Printf(TEXT("直接输入 · %d 项操作"),Edits->Num()));
        if(!A.Viewed(Owner)){Error=A.Answer;return false;}
        A.LastPrompt=bRun?TEXT("搭建并跑图 · JSON"):TEXT("快速搭建 · JSON");
        Owner.Codex.LogTurn(Owner,A,true);
        Owner.Codex.LogTurn(Owner,A);
    }
    else if(!(Headless() && !Base.IsEmpty())){Error=TEXT("需要文字描述或 edits 操作");return false;}
    else Stage=2;
    if(Stage!=2)Stage=1;
    if(bRun || Headless())
    {
        bQueued=true;
        if(Request->HasField(TEXT("route")))Pilot.Custom=MoveTemp(Route);
    }
    if(!Headless() && !bQueued)Stage=0;
    return true;
}

/** 无头模式只接受本机临时请求。正式地图永不保存，暂存采用新的身份，避免覆盖基线。 */
void FLLQuick::Complete(FLLSession& Owner,bool Success,FString Reason)
{
    bQueued=false;
    Stage=0;
    if(!Headless())
    {
        if(!Success){Owner.Codex.Note=Reason;Owner.Report(Reason);}
        bRun=false;return;
    }
    if(bDone)return;
    bDone=true;
    auto ReplyObject=Success?Reply(TEXT("complete")):Failure(Reason);
    ReplyObject->SetStringField(TEXT("token"),Token);
    ReplyObject->SetStringField(TEXT("route"),TEXT("快速编辑"));
    ReplyObject->SetStringField(TEXT("model"),Owner.Agent.ModelUsed);
    if(!Owner.Pilot.Status.IsEmpty())ReplyObject->SetObjectField(TEXT("run"),Owner.Pilot.Report());
    if(Success && Owner.IsDraft() && !Owner.bPlaying)
    {
        auto State=Owner.Design();
        if(!bPreview && !bInspect && !State.IsEmpty())
        {
            Owner.StashFile.Reset();
            if(Owner.WriteDraftSnapshot(State))
            {
                const auto Destination=FPaths::ProjectSavedDir()/TEXT("LiveLayout/Plugin")/FPaths::GetCleanFilename(FLLRecords::Directory(Owner.Level.Get()))/TEXT("Drafts");
                const FString Id=FPaths::GetBaseFilename(Owner.StashFile);
                const auto File=Destination/(Id+TEXT(".json"));
                auto O=FLLRecords::Read(Owner.StashFile);
                if(O)
                {
                    O->SetStringField(TEXT("source"),TEXT("QuickBuild"));
                    if(!FPaths::FileExists(File) && FLLRecords::Write(File,O.ToSharedRef()))ReplyObject->SetStringField(TEXT("draftId"),Id);
                }
            }
            if(!ReplyObject->HasField(TEXT("draftId"))){ReplyObject->SetBoolField(TEXT("ok"),false);ReplyObject->SetStringField(TEXT("error"),TEXT("草案写入失败"));}
        }
        if(bPreview && !bInspect)
        {
            if(auto* Task=Owner.Agent.Viewed(Owner))for(auto& Step:Task->Steps)for(auto Key:Step.Edits)
            {
                if(auto* Item=Step.After.Find(Key))State.Add(Key,*Item);else State.Remove(Key);
            }
        }
        TArray<TSharedPtr<FJsonValue>> Blocks;
        TArray<FGuid> Keys;State.GetKeys(Keys);Keys.Sort();
        for(auto Key:Keys)Blocks.Add(MakeShared<FJsonValueObject>(Describe(State[Key])));
        ReplyObject->SetArrayField(TEXT("blocks"),Blocks);
        ReplyObject->SetStringField(TEXT("version"),FLLRecords::SceneVersion(State));
        ReplyObject->SetStringField(TEXT("status"),bInspect?TEXT("inspect"):bPreview?TEXT("preview"):TEXT("draft"));
        ReplyObject->SetNumberField(TEXT("count"),State.Num());
        if(auto* Task=Owner.Agent.Viewed(Owner))ReplyObject->SetNumberField(TEXT("steps"),Task->Steps.Num());
        else if(Input)ReplyObject->SetNumberField(TEXT("steps"),Number(Input.ToSharedRef(),TEXT("finishedSteps")));
    }
    FLLRecords::Write(Folder/TEXT("result.json"),ReplyObject);
    Owner.bDraftDirty=false;
    UE_LOG(LogTemp,Display,TEXT("LiveLayout quick job complete ok=%d"),Flag(ReplyObject,TEXT("ok")));
    FPlatformMisc::RequestExit(false);
}

void FLLQuick::Tick(FLLSession& Owner)
{
    if(bDone || (!Headless() && !bQueued))return;
    auto& A=Owner.Agent;
    if(Headless() && FPlatformTime::Seconds()-Began>1950.){Complete(Owner,false,TEXT("快速搭建超时"));return;}
    if(Stage==0 && Headless())
    {
        if(!Owner.EditSurface.IsValid() || Owner.EditSurface.Pin()->GetCachedGeometry().GetLocalSize().X<100)return;
        Input=FLLRecords::Read(Folder/TEXT("input.json"));
        if(!Input || String(Input.ToSharedRef(),TEXT("token"))!=Token ||
            String(Input.ToSharedRef(),TEXT("map"))!=Owner.Level->GetOutermost()->GetName() || Owner.bPending)
            return Complete(Owner,false,TEXT("请求、地图或会话不匹配"));
        auto Request=Input.ToSharedRef();
        Owner.Flow.bUseMcp=false;Owner.Flow.bAcceptExternal=false;
        bRun=Flag(Request,TEXT("run"));bPreview=Flag(Request,TEXT("preview"));bInspect=Flag(Request,TEXT("inspect"));
        Base=String(Request,TEXT("base"));
        if(!Base.IsEmpty())
        {
            FGuid Id;
            if(!FGuid::ParseExact(Base,EGuidFormats::Digits,Id))return Complete(Owner,false,TEXT("草案编号无效"));
            const FString Dir=FLLRecords::Directory(Owner.Level.Get());
            const FString Name=Id.ToString()+TEXT(".json");
            auto Saved=FLLRecords::Read(FPaths::ProjectSavedDir()/TEXT("LiveLayout/Plugin")/FPaths::GetCleanFilename(Dir)/TEXT("Drafts")/Name);
            if(!Saved || !FLLRecords::Write(Dir/TEXT("Drafts")/Name,Saved.ToSharedRef()))return Complete(Owner,false,TEXT("未找到本地图草案"));
            Owner.ListDrafts();Owner.RestoreDraft();
        }
        else Owner.BeginDraft();
        if(!Owner.IsDraft())return Complete(Owner,false,TEXT("草案未就绪"));
        if(Request->HasField(TEXT("version")) && String(Request,TEXT("version"))!=FLLRecords::SceneVersion(Owner.Design()))
            return Complete(Owner,false,TEXT("基线版本已改变"));
        if(bInspect)return Complete(Owner,true,FString());
        if(bPreview && bRun)return Complete(Owner,false,TEXT("预览和实跑不能同时使用"));
        if(!Prepare(Owner,Request))return Complete(Owner,false,Error);
        return;
    }
    if(Stage==1)
    {
        if(A.Waiting())return;
        auto* T=A.Viewed(Owner);
        if(!Headless() && T && T->Ticket!=LastTicket && T->Source==EOrigin::Assistant)
        {
            // 点击“搭建并跑图”后仍由用户在清单上确认，完成整批才接管角色。
            if(T->State==EState::Preview || T->State==EState::Paused)return;
            if(T->State==EState::Running || T->State==EState::Finished){Ticket=T->Ticket;Stage=2;return;}
            return Complete(Owner,false,T->Reason.IsEmpty()?TEXT("已取消本轮搭建和跑图"):T->Reason);
        }
        if(!T || T->Ticket==LastTicket || T->Source!=EOrigin::Assistant || T->State!=EState::Preview)
            return Complete(Owner,false,A.Answer.IsEmpty()?TEXT("没有可执行的提案"):A.Answer);
        if(bPreview)return Complete(Owner,true,FString());
        if(!Owner.IsDraft() || T->bDestructive || T->Steps.ContainsByPredicate([](const FStep& S){return S.NativeTool.IsValid();}))
            return Complete(Owner,false,TEXT("自动搭建仅在草案里执行白盒操作，原生或移除操作请单独核对"));
        Ticket=T->Ticket;A.Act(Owner,TEXT("allow"));Stage=2;return;
    }
    if(Stage==2)
    {
        if(!Ticket.IsEmpty())
        {
            auto* T=Owner.Flow.Lookup(Ticket);
            if(T && T->State==EState::Running)return;
            if(!T || T->State!=EState::Finished)return Complete(Owner,false,T && !T->Reason.IsEmpty()?T->Reason:TEXT("搭建已停止"));
            if(Headless() && Input)Input->SetNumberField(TEXT("finishedSteps"),T->Steps.Num());
        }
        if(!bRun)return Complete(Owner,true,FString());
        Owner.Pilot.Toggle(Owner);
        if(!Owner.Pilot.bActive)return Complete(Owner,false,Owner.Notice);
        if(!Headless())return Complete(Owner,true,FString());
        Stage=3;return;
    }
    if(Stage==3 && !Owner.Pilot.bActive)
    {
        if(Owner.bPlaying && GEditor->PlayWorld)GEditor->RequestEndPlayMap();
        Stage=4;return;
    }
    if(Stage==4 && !Owner.bPlaying && !GEditor->PlayWorld)
        Complete(Owner,Owner.Pilot.Status==TEXT("passed") || Owner.Pilot.Status==TEXT("blocked"),Owner.Pilot.Message);
}
