#pragma once

#include "CoreMinimal.h"
#include "LLBlock.h"

/** 单件白盒在某一帧的状态。只保存参数，不保留世界和网格的引用。 */
struct FLLItem
{
    FLLShape Shape;
    FTransform Pose;
    bool Same(const FLLItem& B) const
    {
        return Pose.Equals(B.Pose, 0.0001) && Shape == B.Shape;
    }
};
using FLLState = TMap<FGuid, FLLItem>;

/** 手工工具、UE Toolsets 和试跑回写共用的场景操作。 */
class LIVELAYOUTEDITOR_API FLLCommands
{
public:
    static ALLBlock* Find(UWorld* World, FGuid Id);
    /** 工具查询优先使用白盒工作区选中项，关闭后回到原生选择。 */
    static bool IsSelected(const ALLBlock* Block);
    static void SetWorkspaceSelection(UWorld* World, FGuid Id);
    static bool Apply(UWorld* World, const FLLShape& Shape, const FTransform& Transform, FString& Error);
    static FLLState Snapshot(UWorld* World);
    static TArray<FGuid> Changes(const FLLState& From, const FLLState& To);
    /** 仅更新发生变化的身份，整批先验冲突，再在一次事务中提交。 */
    static bool Commit(UWorld* World, const FLLState& From, const FLLState& To, FString& Error, class ALLPlayCharacter* Player = nullptr,
                       bool bLocalProtectionChange = false);
};
