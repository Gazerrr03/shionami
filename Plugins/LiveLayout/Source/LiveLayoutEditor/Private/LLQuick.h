#pragma once
#include "LLCourse.h"
#include "LLWorkflow.h"

class FLLSession;

/** 实际使用试跑角色输入，绝不改角色坐标、碰撞或能力。 */
struct FLLPilot
{
    TArray<FLLCourse::FPoint> Goals,Custom;
    TArray<TSharedPtr<FJsonValue>> Events;
    FString Message,Status,RouteName;
    /** 仅供本次自动试跑生成角色。保留用户在草案中单独设置的手动起点。 */
    FVector Entry=FVector::ZeroVector,Previous=FVector::ZeroVector;
    FRotator Heading=FRotator::ZeroRotator;
    int32 Offset=0;
    int32 Index=0,Air=0,Hang=0,Recoveries=0,Jumps=0,Climbs=0;
    double Last=-1.,Best=1.e10,Idle=0.,Elapsed=0.,Distance=0.;
    bool bActive=false,bJumped=false,bCourse=false;
    void Toggle(FLLSession& Owner);
    void Tick(FLLSession& Owner);
    void Stop(FLLSession& Owner,FString Result,FString Reason);
    TSharedRef<FJsonObject> Report() const;
    bool Plan(FLLSession& Owner,FString& Error);
};

/** 桌面输入与离屏批处理共享预览和校验，离屏请求只产生新的本机草案。 */
struct FLLQuick
{
    using FData=LLFlow::FData;
    FString Folder,Token,Ticket,Error,Base,LastTicket;
    TSharedPtr<FJsonObject> Input;
    double Began=0.;
    int32 Stage=0;
    bool bQueued=false,bRun=false,bPreview=false,bInspect=false,bDone=false;
    bool Headless() const {return !Folder.IsEmpty();}
    void Start();
    void Tick(FLLSession& Owner);
    bool Submit(FLLSession& Owner,FString Text,bool bPlay,bool bShare);
    bool Prepare(FLLSession& Owner,const FData& Request);
    void Complete(FLLSession& Owner,bool Success,FString Reason);
};
