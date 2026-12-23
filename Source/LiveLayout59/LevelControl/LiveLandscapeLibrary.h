#pragma once

#include "Kismet/BlueprintFunctionLibrary.h"
#include "LiveLandscapeLibrary.generated.h"

/** 编辑器内已加载地形的快照。坐标为世界厘米，先沿 X 再沿 Y 排列。 */
USTRUCT(BlueprintType)
struct FLiveLandscapeGrid
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") bool bPresent = false;
    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") bool bManaged = false;
    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") bool bPending = false;
    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") FString Error;
    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") FString TerrainId;
    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") FVector Origin = FVector::ZeroVector;
    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") int32 Columns = 0;
    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") int32 Rows = 0;
    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") double Spacing = 0.;
    UPROPERTY(BlueprintReadOnly, Category="关卡协作|地形") TArray<double> Heights;
};

/** 只操作编辑器 NewMap。临时地形由当前进程持有，禁止接管或覆盖用户地形。 */
UCLASS()
class ULiveLandscapeLibrary : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    /** 读取最终合成高度。未加载完整或绘制层正在更新时不返回部分采样。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|地形", meta=(DisplayName="读取已加载地形"))
    static FLiveLandscapeGrid ReadTerrain(UWorld* EditorWorld, bool bReadHeights);

    /** 生成单分区原生临时地形，或清除当前进程创建的临时地形。未保存地图。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|地形", meta=(DisplayName="设置工作台临时地形"))
    static FLiveLandscapeGrid SetTemporaryTerrain(UWorld* EditorWorld, bool bClear, const FString& TerrainId,
        FVector Origin, double Spacing, int32 Columns, int32 Rows, const TArray<double>& Heights);
};

