#pragma once

#include "CoreMinimal.h"
#include "LLCommands.h"
#include "Dom/JsonObject.h"

/** 只编码设计参数，避免把世界、控制器、角色或碰撞资源写进恢复记录。 */
class LIVELAYOUTEDITOR_API FLLRecords
{
public:
    static TSharedRef<FJsonObject> Encode(const FLLItem& Item);
    static bool Decode(const TSharedPtr<FJsonObject>& Object,FLLItem& Item);
    static FString EncodeText(const TSharedRef<FJsonObject>& Object);
    static TSharedPtr<FJsonObject> Read(const FString& Path);
    static bool Write(const FString& Path,const TSharedRef<FJsonObject>& Data);
    static FString Directory(UWorld* World);
    static FString Identity(UWorld* World);
    static FString Fingerprint(const FLLItem& Item);
    static FString SceneVersion(const FLLState& State);
    static void Append(UWorld* W,const FString& Event,const FString& Description);
};
