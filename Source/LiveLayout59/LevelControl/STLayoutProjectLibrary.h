#pragma once

#include "Kismet/BlueprintFunctionLibrary.h"
#include "STLayoutProjectLibrary.generated.h"

/** 为独立工作台绑定执行器的命令与回执文件。蓝图原有属性仅允许编辑类默认值，需在编辑器播放前为当前关卡实例注入本地路径。 */
UCLASS()
class USTLayoutProjectLibrary : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()

public:
    /** 路径为当前独立工程中的绝对文件路径。任一属性不存在或类型不符时返回 false，不进行写入。 */
    UFUNCTION(BlueprintCallable, Category = "关卡协作")
    static bool BindExecutorFiles(AActor* Executor, const FString& CommandPath, const FString& ReceiptPath);

    /** 只在当前播放世界，用隔离文件运行原蓝图的预览或建造。旧实体一直保留到核对回执。 */
    UFUNCTION(BlueprintCallable, Category = "关卡协作")
    static bool PollPlayBatch(AActor* Executor, bool bPreview);

    /** 按完整子件顺序重新绑定，不重建无关实体。失败时也可用原数组恢复。 */
    UFUNCTION(BlueprintCallable, Category = "关卡协作")
    static bool BindPlayParts(AActor* Executor, const TArray<UActorComponent*>& Solids, int32 Sequence);

    /** 只有本地游戏视口持有输入焦点时，才允许按键收音。 */
    UFUNCTION(BlueprintPure, Category = "关卡协作")
    static bool PlayInputFocused(AActor* Executor);

    /** 在已运行的播放视口中同步验证 P 键和平面草图。仅开发构建支持；失败时写入编辑器日志。 */
    UFUNCTION(BlueprintCallable, Category = "关卡协作")
    static bool VerifySketchInPlay();
};
