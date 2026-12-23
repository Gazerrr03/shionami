#pragma once

#include "LLCommands.h"
#include "LLProfile.h"
#include "Dom/JsonObject.h"

/** 测试报告只读角色实际轨迹。在切换到自由视口、重试或改版时明确分段。 */
struct FLLRunReport
{
    FGuid Target;
    FString Geometry,Id,File,LastMessage;
    int32 Completed=0,Successes=0;
    /** 自动救回要另起一段。落地前经过空中抓边的动作也与直接跳过分别标注。 */
    uint32 Recoveries=0;
    bool bLastLedgeAssist=false;
    TSharedPtr<FJsonObject> Report;
    void Open(UWorld* Editor,const FLLState& Initial);
    void Changed(const FLLState& Revised);
    void Observe(class ALLPlayCharacter* Runner);
    void Interrupt(const FString& Reason);
    void Finish();
    /** 超长轨迹按同动作内的相邻点降采样，保留每次分段及起落的位置。返回移除的采样数。 */
    static int32 ReduceTrail(TArray<TSharedPtr<FJsonValue>>& Samples);
    void Load(UWorld* Editor);
    bool IsCurrent(FString Revision,const FLLProfile& Profile,const FString& Role) const;
    TSharedRef<FJsonObject> Feedback() const;

    /** 几何估算不出具实走结论，沿直线检查起跳位置、净空、离地和着陆。 */
    static TSharedRef<FJsonObject> Check(UWorld* World,const FLLProfile& Settings,FVector From,FVector To,
        FString Action,const AActor* Ignore=nullptr);

private:
    TArray<TSharedPtr<FJsonValue>> Events,Trail;
    TSharedPtr<FJsonObject> Motion;
    FVector LastFoot=FVector::ZeroVector;
    FGuid LastSupport,Goal;
    double LastTime=-1.,Peak=0.,Interval=.1;
    int32 Reduced=0;
    bool bReady=false;
    FString LastPose,Capabilities,ActorType;
    void AddPoint(FVector Where,double Seconds,const FString& State);
    void FinalizeEvent(FVector Position,double Seconds,FGuid Floor,FString Result);
    void Save();
};
