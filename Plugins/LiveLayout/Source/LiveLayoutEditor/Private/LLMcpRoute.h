#pragma once

#include "LLWorkflow.h"

/** Codex 只能提交声明式意图。工具集、对象引用、参数以及实际调用时机全部由当前工程确定。 */
struct FLLMcpStep
{
    LLFlow::FData Intent=LLFlow::Data(),Args=LLFlow::Data();
    FString Group,Tool,Description,Receipt,Label,Original,Asset;
    TWeakObjectPtr<AActor> Target;
    FTransform Pose=FTransform::Identity;
    TSharedPtr<struct FLLMcpInvocation> Call;
    bool bPlace=false,bRead=false,bStage=false,bStarted=false;
    /** 检查当前实例的真实 MCP 目录和目标，预览时不写世界。 */
    bool Prepare(FLLSession& Owner,const LLFlow::FData& Edit,FString& Error);
    /** 只发起一次调用。回执未到时不重新提交。 */
    bool Advance(FLLSession& Owner,bool& bDone,FString& Error);
    void Abort();
    static TArray<FString> Available();
    static FString Path(const LLFlow::FTask& Task,int32 Index=INDEX_NONE);
    static FString Summary(const LLFlow::FTask& Task);
};

/** 草案与 PIE 的原生放置先保留意图，换世界后重建预览，绝不把原票据带入宿主。 */
struct FLLMcpQueue
{
    using FData=LLFlow::FData;
    TArray<FData> Draft,Trial,Pending;
    TWeakObjectPtr<UWorld> Host;
    TWeakObjectPtr<ULevel> Level;
    bool bDiscardTrial=false;
    void EndTrial(FLLSession& Owner,bool bKeep);
    void Promote(FLLSession& Owner,TArray<FData> Items,FVector Offset);
    void Tick(FLLSession& Owner);
    void Save(const FData& File) const;
    void Load(const FData& File);
    void Draw(FLLSession& Owner) const;
};
