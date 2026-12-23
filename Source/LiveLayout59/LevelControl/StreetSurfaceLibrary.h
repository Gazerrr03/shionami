#pragma once

#include "Components/DynamicMeshComponent.h"
#include "Kismet/BlueprintFunctionLibrary.h"
#include "StreetSurfaceLibrary.generated.h"

class UMaterialInterface;
class UStaticMeshComponent;

/** 仅在物理烹饪阶段微搭接铺装顶面，避免单精度射线从精确共边穿透。 */
UCLASS(Transient, NotBlueprintable)
class UStreetDrapeMeshComponent final : public UDynamicMeshComponent
{
    GENERATED_BODY()
public:
    /** 仅记录逻辑件边界顶点的物理偏移，保留共享内部格点和索引。 */
    TMap<int32,FVector3f> BoundaryOffsets;
    virtual bool GetPhysicsTriMeshData(FTriMeshCollisionData* Data, bool bUseAll) override;
};

/** 播放时沿原生地形三角面生成道路铺装，材质和碰撞分别合批，不生成资产。 */
UCLASS()
class UStreetSurfaceLibrary : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    /** 高度为逐行世界 Z，构件中心 Z 相对地表。一次成功返回逻辑件数，负值表示整批失败。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|道路", meta=(DisplayName="铺装贴合地形"))
    static int32 DrapeSurfaces(AActor* Executor, UStaticMeshComponent* Anchor, FVector Base,
        const FString& Modules, const TMap<FString, UMaterialInterface*>& Finishes,
        FVector GridOrigin, float StepCm, int32 Cols, int32 Rows, const TArray<float>& Heights);

    /** 只清理本库在指定执行器下登记的动态铺装，返回销毁的组件数。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|道路", meta=(DisplayName="清理贴地铺装"))
    static int32 ClearSurfaces(AActor* Executor);

    /** 返回已成功注册并仍处于场景中的铺装逻辑件数。 */
    UFUNCTION(BlueprintPure, Category="关卡协作|道路", meta=(DisplayName="统计贴地铺装"))
    static int32 CountSurfaces(AActor* Executor);
};
