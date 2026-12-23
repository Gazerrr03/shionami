#pragma once

#include "CoreMinimal.h"

/** 仅在用户发起导出时，把白盒快照交给开发工程的导入器。 */
struct FStudioExport
{
    /** 成功表示已入队。编辑器内确认、导入及保存关卡是后续独立操作。 */
    static bool Send(const FString& AbsoluteFile, FString& Feedback);
};
