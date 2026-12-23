#pragma once

#include "LLCommands.h"
#include "LLRecords.h"
#include "LLProfile.h"

class FLLSession;
struct FLLMcpStep;

namespace LLFlow
{
    using FData=TSharedRef<FJsonObject>;
    inline FData Data(){return MakeShared<FJsonObject>();}
    FString String(const FData& O,const TCHAR* Key,FString Default=FString());
    double Number(const FData& O,const TCHAR* Key,double Default=0.);
    bool Flag(const FData& O,const TCHAR* Key);
    bool Vector(const FData& O,const TCHAR* Key,FVector& Out);
    FData Vec(FVector Value);
    FData Failure(FString Error,FString Code=TEXT("InvalidRequest"),FGuid Target=FGuid());
    FData Reply(FString Status);
    FData Describe(const FLLItem& Item);
    FBox Bounds(const FLLItem& Item);

    /** 工具调用来源分开记账。只有工作台上的按钮能批准新增、编辑、删除和发布。 */
    enum class EOrigin:uint8 { MCP, Assistant, Manual };
    enum class EState:uint8 { Preview, Approved, Running, Paused, Conflict, Stopped, Finished, Reverted, Expired };

    /** 仅读快照，既检查 Actor 实例，也检查局部形状、位姿和审批时的版本。 */
    struct FRead
    {
        FString Id=FGuid::NewGuid().ToString(), Session,Selection;
        double Until=FPlatformTime::Seconds()+180.;
        EOrigin Source=EOrigin::MCP;
        FLLState Design;
        TMap<FGuid,TWeakObjectPtr<ALLBlock>> Actors;
        TMap<FGuid,uint64> Versions;
        TSet<FGuid> Locked;
        FString Ability;
    };

    struct FStep
    {
        TSharedPtr<FLLMcpStep> NativeTool;
        FString Op;
        FLLState Before,After;
        TSet<FGuid> Edits;
        FGuid From,To;
        int32 Segment=0,Count=0;
        double Width=0.,Depth=0.;
        bool bRecomputed=false;
        bool BuildLink(const FLLItem& A,const FLLItem& B,FVector Join,bool bFirst,FString& Why);
        FVector JoinPoint=FVector::ZeroVector;
    };

    /** 物件级变化分类。切割同一步中的旧件调整和新件分开着色。 */
    enum class EChange:uint8 { Create, Adjust, Remove };
    EChange ChangeOf(const FStep& Step,FGuid Id);
    FColor ChangeColor(EChange Change);

    /** 单个请求生成固定的动作集合。可适配移动后的连接端口，不扩大用户允许的范围。 */
    struct FTask
    {
        FString Id,Key,Request,Title,Reason,Session,Ability,Selection;
        FString Ticket=FGuid::NewGuid().ToString();
        EOrigin Source=EOrigin::MCP;
        EState State=EState::Preview;
        TArray<FStep> Steps;
        int32 Index=0;
        double Until=0.,LastSeen=0.,NextStep=0.,FinishedAt=0.;
        bool bDestructive=false,bRevert=false,bQuick=false,bSelected=false;
        bool bExternalDrive=false;
        // 只有本机快速路线会建议起点，用户在确认前重新标记时不覆盖。
        TOptional<FVector> SuggestedStart;
        FString Reverts,Special;
        FBox Scope=FBox(ForceInit);
        TMap<FGuid,TWeakObjectPtr<ALLBlock>> Bound;
        TMap<FGuid,uint64> Versions;
        TSet<FGuid> Touched,Retained;
        FLLState Originals,Applied;
        TArray<TSharedPtr<FJsonValue>> History;
        FData Params=Data(),Preview=Data();
        FString Status() const;
        bool Final() const;
    };
}

/** 会话工具路由。工具、助手与手工界面在同一游戏线程、同一套修改命令上协作。 */
class FLLWorkflow
{
public:
    using FData=LLFlow::FData;
    using EOrigin=LLFlow::EOrigin;
    using FTask=LLFlow::FTask;
    using FRead=LLFlow::FRead;
    void Start(FLLSession& In);
    void Shutdown();
    void Reset();
    void Tick();
    FData Dispatch(FString Method,const FData& Arguments,EOrigin Origin);
    FData Context(int32 Offset,EOrigin Origin);
    FData Profile() const;
    FData Review(FString Ticket,bool bAllowDestructive=false);
    FData Control(FTask& Task,FString Action);
    FData Commit(FTask& Task,bool bRemote);
    void Invalidate();
    void ManualChange(const FLLState& Before,const FLLState& After);
    void PauseExternal();
    /** 预览、执行和回执共用同一份世界坐标线框，编辑器投影到 Slate，试跑画在原视口。 */
    void Draw(TFunctionRef<void(FVector,FVector,FColor,float)> Line,TFunctionRef<void(FVector,int32,FColor)> Mark);
    FTask* Latest();
    FTask* Running();
    FTask* Lookup(const FString& Id);
    FString SessionId() const {return Session;}
    FString WorldName() const;
    FString ActiveAbility() const;
    FLLSession* Owner=nullptr;
    bool bAcceptExternal=true;
    /** 仅控制 Codex 主动调用当前实例的 UE MCP，和外部客户端的写入授权互相独立。 */
    bool bUseMcp=true;
    bool bAutoPreview=true;
    FString LastId;
    TMap<FGuid,uint64> Revisions;

private:
    FDelegateHandle UndoHandle,MoveHandle,MapHandle,PropertyHandle;
    FString Instance=FGuid::NewGuid().ToString(),Session;
    FString Selection() const;
    TWeakObjectPtr<UWorld> World;
    TWeakObjectPtr<ULevel> Layer;
    TArray<FRead> Reads;
    TArray<FTask> Tasks;
    /** 已从可见历史移除的编号仍占用到本次工作区结束。 */
    TSet<FString> PastKeys,PastIds;
    bool bExecuting=false;
    bool Bind();
    bool Ready() const;
    FData Preview(const FData& Arguments,const FRead& Context,EOrigin Source);
    FData Issue(FTask&& Plan);
    FData Step(FTask& Task);
    FData Inspect(const FTask& Task,int32 Since=0) const;
    FData Revert(FTask& Original,EOrigin Source);
    FData Special(FTask& Task);
    FData Conflict(FTask& Task,const FString& Reason,FGuid Id=FGuid());
    void AdvanceVersion(ALLBlock* Actor);
    bool BuildPlan(const FData& Arguments,const FRead& Context,FTask& Plan,FString& Error);
    bool Verify(FTask& Task,LLFlow::FStep& Action,FGuid& Id,FString& Error);
    void Remember(FTask& Task,LLFlow::FStep& Action);
    void Log(const FTask& Task,const FString& Event) const;
};
