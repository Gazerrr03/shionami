#pragma once
#include "LLWorkflow.h"
#include "HAL/PlatformProcess.h"

class FLLSession;

/** 工作区的关卡助手。外部模型只有值数据，不能执行命令或直接修改关卡。 */
struct FLLAgent
{
    using FData=LLFlow::FData;
    FString Input,Answer,ViewedTicket,PendingId;
    FString PendingSession,Folder,SelectedReply;
    bool bShareScene=false;
    double Began=0.,Received=0.;
    FProcHandle Process;
    struct FQueued { FString Prompt; bool bInclude=false; };
    TArray<FQueued> Queue;
    bool bSentScene=false;
    FString LastPrompt,ModelUsed;
    /** 请求独占的时间预算。后续切换偏好不影响正在执行的请求。 */
    FString HistoryId;
    bool bTrial=false;
    double Deadline=0.;
    int32 Budget=30;
    FString Remaining() const;
    FGuid RequestTarget;
    FVector RequestOrigin=FVector::ZeroVector;
    TArray<FString> Conversation;
    TSharedPtr<FJsonObject> RequestedContext;
    int32 InspectorIndex=0;
    void Request(FLLSession& Owner);
    /** 附当前玩家视口，只允许试跑对话主动发送。 */
    bool RequestView(FLLSession& Owner,const FString& Text,const struct FLLPlayerFrame& Frame,const TArray<FString>& Turns);
    void Tick(FLLSession& Owner);
    void Stop(FLLSession& Owner);
    void Close();
    void Focus(FLLSession& Owner);
    void Act(FLLSession& Owner,FString Action);
    void Preview(FLLSession& Owner,const FData& Context,const FData& Plan,const FString& Summary);
    /** 隔离验收使用固定数据回放，不读用户输入。 */
    void ReplayFixture(FLLSession& Owner,const FData& Context);
    FString Status(FLLSession& Owner) const;
    FString Detail(FLLSession& Owner) const;
    bool Waiting() const {return Process.IsValid();}
    LLFlow::FTask* Viewed(FLLSession& Owner) const;

private:
    void Clean();
    bool Launch(FLLSession& Owner,const FString& Text,const FData& Context,const FLLPlayerFrame* Frame=nullptr,const TArray<FString>* Turns=nullptr);
};
