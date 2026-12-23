#pragma once

#include "Kismet/BlueprintFunctionLibrary.h"
#include "CityRoadPreviewLibrary.generated.h"

/** 仅编入隔离 QA 工程，按几何与材质为测试图生成临时道路实例。 */
UCLASS()
class UCityRoadPreviewLibrary : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    /** 复用测试图的立方体与材质，三角柱直接合面，返回已注册件数和实测世界范围。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="创建临时道路批次"))
    static int32 AddBatch(AActor* Host, const TArray<FTransform>& Instances, bool bWedge, FVector& Low, FVector& High);
};
