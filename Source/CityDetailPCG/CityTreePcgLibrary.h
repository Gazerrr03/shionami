#pragma once

#include "Kismet/BlueprintFunctionLibrary.h"
#include "CityTreePcgLibrary.generated.h"

/** 独立人行道 PCG 生成接口，生成与显示分离，由引擎异步返回最终点集。 */
UCLASS()
class UCityTreePcgLibrary : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    /** 启动生成并返回引擎任务号。仅限编辑器测试图的临时宿主。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="试排行道树点位"))
    static int64 BeginTrees(AActor* Host, const TArray<FVector>& Candidates, double SpacingCm, int32 Seed);

    /** 异步回读 PCG 输出引脚。-1 为失败，-2 为仍在执行，其他值为真实输出点数。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="回读行道树点位"))
    static int32 ReadTrees(AActor* Host, TArray<FVector>& Locations);
};
