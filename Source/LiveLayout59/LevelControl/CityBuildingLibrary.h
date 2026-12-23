#pragma once

#include "Kismet/BlueprintFunctionLibrary.h"
#include "CityBuildingLibrary.generated.h"

class UMaterialInterface;
class UStaticMesh;
class UStaticMeshComponent;

/** 播放期间的参数楼体。蓝图只持有一个可移动定位组件，所有门窗和实体模块按网格、材质与碰撞合批。 */
UCLASS()
class UCityBuildingLibrary : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    /**
     * 接收已校验的局部厘米装配表并返回实际实例数。使用空定位组件时只做临时无碰撞预览。
     * 参数楼使用标准形体，固定立面按入端定位共享母件，保持原比例、碰撞与 PBR 材质槽。
     * 不写网格包、不产生长期关卡对象。错误时撤下本次创建的全部批次。
     */
    UFUNCTION(BlueprintCallable, Category="关卡协作|建筑", meta=(DisplayName="装配建筑实例"))
    static int32 AssembleBuilding(AActor* Executor, UStaticMeshComponent* Anchor, FVector Base, float Heading,
        const FString& Modules, const TMap<FString, UMaterialInterface*>& Finishes, bool bCollision);

    /** 按正式外壳的静态网格路径试装已入库的外壳或广告。沿用原材质槽，不要求招牌和玻璃支持实例化着色。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|建筑", meta=(DisplayName="试装原楼广告与外壳"))
    static UStaticMeshComponent* PreviewFacade(AActor* Executor, UStaticMesh* Unit, FVector Location, float Heading, FVector Scale);

    /** 只清理当前执行器下带有指定标记的楼体批次，临时预览与正式楼体互相独立。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|建筑", meta=(DisplayName="清理建筑实例"))
    static int32 ClearBuildings(AActor* Executor, bool bTrial);

    /** 逐个实例微扩铺装碰撞边界，返回处理的物理体数量。渲染面、地界、高度和共享网格保持原值。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|道路", meta=(DisplayName="衔接路面碰撞"))
    static int32 SealStreetSeams(AActor* Executor, const TArray<UStaticMeshComponent*>& Surfaces);

    /** 对已登记实例做回读。用于回执和再次进入播放时的数量核验。 */
    UFUNCTION(BlueprintPure, Category="关卡协作|建筑", meta=(DisplayName="统计建筑实例"))
    static int32 CountBuildingInstances(AActor* Executor, bool bTrial);
};
