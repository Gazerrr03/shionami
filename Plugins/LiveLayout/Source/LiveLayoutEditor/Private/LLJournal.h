#pragma once
#include "LLRecords.h"

/** 待采纳的试跑变更。记录每个多件操作的依赖，切割、连接或跨块雕刻不能被拆开回写。 */
struct FLLJournal
{
    TMap<FGuid,FGuid> Membership;
    FString File;
    int64 Revision=0;
    int32 Row=0;
    bool bRestored=false;
    // 草案会话需要完整的编辑副本，未修改件不能从宿主地图推断。
    TOptional<FLLState> Draft;
    /** 仅用于独立草案。旧版未写此字段时仍然恢复几何和试跑起点。 */
    TSharedPtr<FJsonObject> DraftNotes;
    FVector DraftSpawn=FVector::ZeroVector;
    FRotator DraftLook=FRotator(-12,0,0);
    bool bDraftMarked=false;

    void Link(const TArray<FGuid>& Ids);
    bool Save(UWorld* World,const FLLState& Base,const FLLState& Live);
    bool Restore(UWorld* World,FLLState& Base,FLLState& Live,FString& Issue);
    bool Resolve();
    TArray<FGuid> Group(const FLLState& Base,const FLLState& Live) const;
    static bool Plan(const TArray<FGuid>& Target,const FLLState& Base,const FLLState& Live,const FLLState& Now,
                     FLLState& Next,FString& Issue,bool bRebase);
    static FString Describe(const FLLItem* Item);
    /** 按基线和现场参数生成可读的变更摘要。 */
    static FString DescribeChange(const FLLItem* Before,const FLLItem* After);
};
