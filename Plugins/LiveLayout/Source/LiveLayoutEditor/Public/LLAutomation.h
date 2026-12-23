#pragma once
#include "CoreMinimal.h"
#include "Dom/JsonObject.h"

/** 唯一编辑器调用边界。工具模块只能递交结构性请求，无法伪造工作台确认事件。 */
class LIVELAYOUTEDITOR_API FLLAutomation
{
public:
    static FString Invoke(const FString& Method,const TSharedRef<FJsonObject>& Arguments);
};
