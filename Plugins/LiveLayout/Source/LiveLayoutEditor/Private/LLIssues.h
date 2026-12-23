#pragma once
#include "CoreMinimal.h"
#include "Dom/JsonObject.h"

/** 只记测试时的状态、位置和稳定 ID。无关卡对象引用，不在游戏世界生成标记 Actor。 */
struct FLLIssueList
{
    TArray<TSharedPtr<FJsonValue>> Items;
    int32 Index=0;
    bool bShow=false;
    static constexpr int32 MaxNotes=128;
    bool Has() const {return Items.IsValidIndex(Index);}
    TSharedPtr<FJsonObject> Current() const {return Has()?Items[Index]->AsObject():nullptr;}
    void Read(const TSharedRef<FJsonObject>& Data);
    void Save(const TSharedRef<FJsonObject>& Data) const;
    FString Title() const;
};
