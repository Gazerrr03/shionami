#include "LLAgent.h"
#include "LLSession.h"
#include "LLRecords.h"
#include "ImageUtils.h"
#include "Editor.h"
#include "Interfaces/IPluginManager.h"
#include "HAL/FileManager.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"

using namespace LLFlow;

void FLLAgent::Request(FLLSession& Owner)
{
    const auto Prompt=Input.TrimStartAndEnd().Left(4000);
    if(Prompt.IsEmpty()){Owner.Report(TEXT("请描述要搭建的关卡"));return;}
    if(!Owner.CanEditNow() || Owner.bPositioning || Owner.bConfirmTool || Owner.bPressed || !Owner.Points.IsEmpty()){Owner.Report(TEXT("请先结束当前操作"));return;}
    if(Waiting() || Owner.Flow.Running())
    {
        if(Queue.Num()<4)
        {
            Queue.Add({Prompt,bShareScene});bShareScene=false;
            Owner.Report(TEXT("已加入队列，上一轮结束后再规划"));return;
        }
        Owner.Report(TEXT("请先结束当前任务或停止"));return;
    }
    auto Context=Owner.Flow.Context(0,EOrigin::Assistant);
    if(!Flag(Context,TEXT("ok"))){Owner.Report(String(Context,TEXT("error")));return;}
    if(auto* Old=Viewed(Owner);Old && Old->State==EState::Preview && Old->Source==EOrigin::Assistant)
        Owner.Flow.Control(*Old,TEXT("stop"));
    Owner.Codex.LogTurn(Owner,*this);
    HistoryId.Reset();Deadline=0.;
    ViewedTicket.Reset();
    if(PendingSession!=String(Context,TEXT("session")))Conversation.Reset();
    Began=FPlatformTime::Seconds();
    PendingSession=String(Context,TEXT("session"));
    RequestOrigin=Owner.Spawn;
    bSentScene=bShareScene;bShareScene=false;
    if(Owner.bQA && Owner.Suite!=TEXT("Agent") && Owner.Suite!=TEXT("CodexAuto")){ReplayFixture(Owner,Context);return;}
    if(Launch(Owner,Prompt,Context))Answer=TEXT("Codex 正在规划…");
    else {Clean();Owner.Report(Answer);}
}

void FLLAgent::Preview(FLLSession& Owner,const FData& Context,const FData& Plan,const FString& Summary)
{
    Received=FPlatformTime::Seconds();
    Answer=Summary.Left(900);
    const TArray<TSharedPtr<FJsonValue>>* Edits=nullptr;
    if(!Plan->TryGetArrayField(TEXT("edits"),Edits) || Edits->IsEmpty())return;
    auto Args=Data();
    // 只接收被允许的编辑数组。实例、世界、审批、操作号和预览时限由宿主赋值。
    Args->SetStringField(TEXT("contextId"),String(Context,TEXT("contextId")));
    Args->SetStringField(TEXT("session"),String(Context,TEXT("session")));
    Args->SetStringField(TEXT("editorInstance"),String(Context,TEXT("editorInstance")));
    Args->SetStringField(TEXT("title"),TEXT("Codex · 关卡提案"));
    Args->SetBoolField(TEXT("requiresTraversal"),true);
    Args->SetBoolField(TEXT("selectionBound"),Owner.bQA && Flag(Plan,TEXT("selectionBound")));
    if(Owner.bQA && Plan->HasField(TEXT("expectedVersions")))
        Args->SetObjectField(TEXT("expectedVersions"),Plan->GetObjectField(TEXT("expectedVersions")));
    Args->SetArrayField(TEXT("edits"),*Edits);
    auto R=Owner.Flow.Dispatch(TEXT("PreviewEdit"),Args,EOrigin::Assistant);
    if(!Flag(R,TEXT("ok")))
    {
        Answer=TEXT("预览未通过 · ")+String(R,TEXT("error"));Owner.Report(Answer);
        return;
    }
    ViewedTicket=String(R,TEXT("previewId"));InspectorIndex=0;
    if (auto* Task=Viewed(Owner))
    {
        if (Flag(Plan,TEXT("startOnFirst")))Task->SuggestedStart=RequestOrigin;
        if (!Owner.bPlaying && Task->Scope.IsValid && (Owner.Codex.bOpen || (Owner.IsDraft() && Owner.Design().IsEmpty())))
            Owner.FrameBounds(Task->Scope);
    }
    if(auto* T=Viewed(Owner))Owner.Report(FLLMcpStep::Path(*T)+TEXT(" · 请核对三色框并确认全部"));
    UE_LOG(LogTemp,Display,TEXT("LiveLayout assistant preview steps=%d elapsed=%.3f"),Edits->Num(),Received-Began);
}

bool FLLAgent::RequestView(FLLSession& Owner,const FString& Text,const FLLPlayerFrame& Frame,const TArray<FString>& Turns)
{
    if(!Owner.bPlaying || Owner.bField || !Owner.PlayChat.Open() || Owner.Current()!=GEditor->PlayWorld ||
       Waiting() || Owner.Flow.Running() || Owner.Busy() || Frame.Pixels.IsEmpty() || FPlatformTime::Seconds()-Frame.Time>2.)
    {Answer=TEXT("当前试跑画面不可用或仍在搭建，请稍后再试");return false;}
    TGuardValue<FGuid> KeepAim(Owner.Chosen,Frame.Target);
    auto Context=Owner.Flow.Context(0,EOrigin::Assistant);
    if(!Flag(Context,TEXT("ok"))){Answer=String(Context,TEXT("error"));return false;}
    Began=FPlatformTime::Seconds();
    PendingSession=String(Context,TEXT("session"));
    RequestOrigin=Frame.Feet;
    bSentScene=true;
    if(!Launch(Owner,Text,Context,&Frame,&Turns)){Clean();return false;}
    Answer=TEXT("Codex 正在看图…");
    return true;
}

bool FLLAgent::Launch(FLLSession& Owner,const FString& Prompt,const FData& Context,const FLLPlayerFrame* Frame,const TArray<FString>* Turns)
{
    auto Plugin=IPluginManager::Get().FindPlugin(TEXT("LiveLayout"));
    if(!Plugin){Answer=TEXT("助手组件不可用");return false;}
    const auto Helper=FPaths::ConvertRelativePathToFull(Plugin->GetBaseDir()/TEXT("Resources/Assistant/studio_agent.py"));
    const auto Python=FPaths::ConvertRelativePathToFull(FPaths::EngineDir()/TEXT("Binaries/ThirdParty/Python3/3.13/Win64/python.exe"));
    if (!FPaths::FileExists(Helper) || !FPaths::FileExists(Python))
    {Answer=TEXT("缺少引擎 Python 或 Codex 连接组件。");return false;}
    PendingId=FGuid::NewGuid().ToString();
    Folder=FPaths::ConvertRelativePathToFull(FPaths::ProjectSavedDir()/TEXT("Temp/LiveLayoutAgent")/PendingId);
    auto Job=Data();
    LastPrompt=Prompt;
    bTrial=Frame!=nullptr;
    RequestTarget=Frame?Frame->Target:Owner.Chosen;
    Budget=Owner.Quick.Headless()?120:Owner.Codex.Budget;
    Deadline=(bTrial && Owner.PlayChat.RequestedAt>0.?Owner.PlayChat.RequestedAt:Began)+Budget;
    Job->SetNumberField(TEXT("budgetSeconds"),Budget);
    ModelUsed=Owner.Codex.Caption();
    Job->SetStringField(TEXT("model"),Owner.Codex.Model);
    Job->SetStringField(TEXT("effort"),Owner.Codex.Effort);
    if(!Frame && bSentScene && Conversation.Num())
    {
        TArray<TSharedPtr<FJsonValue>> History;
        for(const auto& Line:Conversation)History.Add(MakeShared<FJsonValueString>(Line.Left(800)));
        Job->SetArrayField(TEXT("editorTurns"),History);
    }
    Job->SetStringField(TEXT("token"),PendingId);Job->SetStringField(TEXT("prompt"),Prompt);
    Job->SetBoolField(TEXT("shareScene"),bSentScene);
    Job->SetStringField(TEXT("world"),Owner.Flow.WorldName());
    TArray<TSharedPtr<FJsonValue>> Native;
    if(Owner.Flow.bUseMcp)
        for(const auto& Tool:FLLMcpStep::Available())Native.Add(MakeShared<FJsonValueString>(Tool));
    Job->SetArrayField(TEXT("mcpTools"),Native);
    if(bSentScene)
    {
        // 摘要不传工程名、文件路径、原生对象名或编辑器实例号。仅试跑主动发送另附游戏帧。
        auto Minimal=Data();
        Minimal->SetObjectField(TEXT("start"),Vec(RequestOrigin));
        Minimal->SetObjectField(TEXT("abilities"),Owner.Flow.Profile()->GetObjectField(TEXT("effective")));
        TArray<TSharedPtr<FJsonValue>> Blocks;
        for(auto& V:Context->GetArrayField(TEXT("blocks")))
        {
            auto Reduced=Data();
            for(auto Key:{TEXT("id"),TEXT("kind"),TEXT("baseCenterCm"),TEXT("localSizeCm"),TEXT("rotationEulerDegrees"),TEXT("protected"),TEXT("selected"),TEXT("locked")})
                Reduced->SetField(Key,V->AsObject()->TryGetField(Key));
            Blocks.Add(MakeShared<FJsonValueObject>(Reduced));
        }
        Minimal->SetArrayField(TEXT("blocks"),Blocks);
        Minimal->SetBoolField(TEXT("partial"),Number(Context,TEXT("nextOffset"))>=0);
        Job->SetObjectField(TEXT("scene"),Minimal);
    }
    if(Frame && Turns && bSentScene)
    {
        Job->SetObjectField(TEXT("playerView"),Frame->Describe());
        TArray<TSharedPtr<FJsonValue>> History;
        for(const auto& Line:*Turns)History.Add(MakeShared<FJsonValueString>(Line.Left(800)));
        Job->SetArrayField(TEXT("turns"),History);
    }
    if(!FLLRecords::Write(Folder/TEXT("request.json"),Job))
    {Answer=TEXT("本机临时请求写入失败");return false;}
    if(Frame)
    {
        TArray64<uint8> Png;
        FImageUtils::PNGCompressImageArray(Frame->Size.X,Frame->Size.Y,Frame->Pixels,Png);
        if(Png.IsEmpty() || !FFileHelper::SaveArrayToFile(Png,*(Folder/TEXT("view.png"))))
        {Answer=TEXT("游戏帧编码失败，未发送");return false;}
    }
    const FString Args=FString::Printf(TEXT("-I -B -X utf8 \"%s\" \"%s\""),*Helper,*PendingId);
    Process=FPlatformProcess::CreateProc(*Python,*Args,false,true,true,nullptr,0,*Folder,nullptr);
    if(!Process.IsValid()) {Answer=TEXT("本机规划进程没有启动");return false;}
    RequestedContext=Context;
    Owner.Codex.LogTurn(Owner,*this,true);
    return true;
}

FString FLLAgent::Remaining() const
{
    return FString::Printf(TEXT("剩余 %d / %d 秒"),FMath::CeilToInt(static_cast<float>(FMath::Clamp(Deadline-FPlatformTime::Seconds(),0.,double(Budget)))),Budget);
}

void FLLAgent::Tick(FLLSession& Owner)
{
    if(!Waiting())
    {
        if (Answer.IsEmpty() && !Viewed(Owner) && Owner.Flow.Latest() && (!Owner.bPlaying || Owner.bField))Focus(Owner);
        if(!Queue.Num() || Owner.Flow.Running() || !Owner.CanEditNow() || Owner.bPressed ||
            (Viewed(Owner) && !Viewed(Owner)->Final()))return;
        if(Owner.Flow.SessionId()!=PendingSession){Queue.Reset();return;}
        auto First=Queue[0];Queue.RemoveAt(0);
        Input=First.Prompt;bShareScene=First.bInclude;
        Request(Owner);return;
    }
    if(Owner.Flow.SessionId()!=PendingSession || FPlatformTime::Seconds()>=Deadline)
    {
        const bool Late=FPlatformTime::Seconds()>=Deadline;
        Stop(Owner);
        Answer=Late?FString::Printf(TEXT("%d 秒已到，已停止，本轮没有修改。"),Budget):TEXT("会话已切换，本轮没有修改。");
        return;
    }
    if(FPlatformProcess::IsProcRunning(Process))return;
    FPlatformProcess::CloseProc(Process);Process.Reset();
    auto Response=FLLRecords::Read(Folder/TEXT("reply.json"));
    if(!Response || String(Response.ToSharedRef(),TEXT("token"))!=PendingId)
        Answer=TEXT("Codex 连接中断，已保留场景，请重发。");
    else if(!Flag(Response.ToSharedRef(),TEXT("ok"))) Answer=String(Response.ToSharedRef(),TEXT("error"),TEXT("本轮未完成"));
    else
    {
        TSharedRef<FJsonObject> Plan=Response.ToSharedRef();
        const TArray<TSharedPtr<FJsonValue>>* Edits=nullptr;
        bool Valid=Plan->TryGetArrayField(TEXT("edits"),Edits) && Edits->Num()<=96;
        if (Valid && !bSentScene)
        {
            // 仅文字模式不允许引用或修改原场景里的任何对象，以试跑起点作局部原点。
            for (const auto& V:*Edits)
            {
                const TSharedPtr<FJsonObject>* O=nullptr;
                if(!V.IsValid() || !V->TryGetObject(O) || !*O){Valid=false;break;}
                const auto E=O->ToSharedRef();
                const auto Op=String(E,TEXT("op")).ToLower();
                if(Op==TEXT("ue"))
                {
                    const auto Tool=String(E,TEXT("tool"));
                    if(Tool.StartsWith(TEXT("Get")) || Tool==TEXT("FindActors"))continue;
                    FVector Location;
                    if((Tool!=TEXT("AddToSceneFromClass") && Tool!=TEXT("AddToSceneFromAsset")) ||
                       !Vector(E,TEXT("positionCm"),Location)){Valid=false;break;}
                    E->SetObjectField(TEXT("positionCm"),Vec(Location+RequestOrigin));
                    continue;
                }
                if (Op!=TEXT("box") && Op!=TEXT("polygon") && Op!=TEXT("door") && Op!=TEXT("ramp") && Op!=TEXT("terrain"))
                {Valid=false;break;}
                FVector Base;
                if(!Vector(E,TEXT("baseCenterCm"),Base)){Valid=false;break;}
                E->SetObjectField(TEXT("baseCenterCm"),Vec(Base+RequestOrigin));
            }
        }
        // 助手删除只允许本次发送绑定的唯一白盒。
        if(Valid)
        {
            bool Removed=false;
            for(const auto& V:*Edits)
            {
                const TSharedPtr<FJsonObject>* O=nullptr;
                if(!V || !V->TryGetObject(O) || !*O){Valid=false;break;}
                const auto E=O->ToSharedRef();
                if(!String(E,TEXT("op")).Equals(TEXT("delete"),ESearchCase::IgnoreCase))continue;
                FGuid Id;
                if(Removed || !bSentScene || !RequestTarget.IsValid() || !FGuid::Parse(String(E,TEXT("id")),Id) ||
                   Id!=RequestTarget){Valid=false;break;}
                Removed=true;
            }
        }
        if(Valid && RequestedContext)
        {
            auto ReplyText=String(Plan,TEXT("reply")).Left(800);
            auto Actual=String(Plan,TEXT("model"));
            if(!Actual.IsEmpty())
            {
                const auto Job=FLLRecords::Read(Folder/TEXT("request.json"));
                if(Job)
                {
                    ModelUsed=Actual+TEXT(" · ")+String(Job.ToSharedRef(),TEXT("effort"));
                    if(String(Job.ToSharedRef(),TEXT("model")).IsEmpty() && Actual!=Owner.Codex.LastDefault)
                    {Owner.Codex.LastDefault=Actual;Owner.Codex.Save(Owner);}
                }
            }
            if(bSentScene)
            {
                Conversation.Add(TEXT("用户 ")+LastPrompt.Left(800));Conversation.Add(TEXT("Codex ")+ReplyText);
                while(Conversation.Num()>4)Conversation.RemoveAt(0);
            }
            else Conversation.Reset();
            Preview(Owner,RequestedContext.ToSharedRef(),Plan,ReplyText);
        }
        else Answer=TEXT("回复超出本轮数据范围，请重新描述");
    }
    Clean();
}

void FLLAgent::Clean()
{
    RequestedContext.Reset();
    if(!Folder.IsEmpty() && !PendingId.IsEmpty() && Folder.EndsWith(TEXT("/LiveLayoutAgent/")+PendingId))
    {
        // 仅清理本次分配的目录和已知文件。CLI 会在 log_dir 下附带创建 SQLite 日志。
        for(const auto Name:{TEXT("request.json"),TEXT("reply.json"),TEXT("schema.json"),TEXT("result.json"),TEXT("view.png"),
            TEXT("logs_2.sqlite"),TEXT("logs_2.sqlite-shm"),TEXT("logs_2.sqlite-wal")})
            IFileManager::Get().Delete(*(Folder/Name),false,false,true);
        IFileManager::Get().DeleteDirectory(*Folder,false,false);
    }
    PendingId.Empty();Folder.Empty();
}

void FLLAgent::Close()
{
    if(Process.IsValid())
    {
        if(FPlatformProcess::IsProcRunning(Process))FPlatformProcess::TerminateProc(Process,true);
        FPlatformProcess::CloseProc(Process);
        Process.Reset();
    }
    Clean(); Queue.Reset(); Conversation.Reset(); ViewedTicket.Reset();
    PendingSession.Empty();Answer.Empty();Input.Empty();bShareScene=false;
    HistoryId.Reset();Deadline=0.;LastPrompt.Empty();ModelUsed.Reset();RequestTarget.Invalidate();
}

void FLLAgent::Stop(FLLSession& Owner)
{
    if(Waiting())
    {
        auto Text=Input,Turn=HistoryId;Close();Input=Text;HistoryId=Turn; Answer=TEXT("已停止规划，保留已搭建的内容");return;
    }
    Queue.Reset();
    auto* T=Owner.Flow.Running();
    if(!T)T=Viewed(Owner);
    if(T && !T->Final()) Owner.Flow.Control(*T,TEXT("stop"));
    Owner.Report(TEXT("已停止，已确认的部分仍在，可预览回退"));
}
