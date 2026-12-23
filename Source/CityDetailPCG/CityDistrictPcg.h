#pragma once

#include "Kismet/BlueprintFunctionLibrary.h"
#include "PCGSettings.h"
#include "CityDistrictPcg.generated.h"

/** 以两个对角点确定中心线框。片区格网由引擎在 PCG 图中计算，不创建道路对象。 */
UCLASS(BlueprintType, ClassGroup=(Procedural))
class UCityDistrictSettings : public UPCGSettings
{
    GENERATED_BODY()
public:
    /** X 方向街坊数，输出列数加一条纵路。 */
    UPROPERTY()
    int32 Columns = 1;

    /** Y 方向街坊数，输出行数加一条横路。 */
    UPROPERTY()
    int32 Rows = 1;

#if WITH_EDITOR
    virtual FName GetDefaultNodeName() const override { return TEXT("CityDistrict"); }
    virtual FText GetDefaultNodeTitle() const override { return NSLOCTEXT("CityDistrict", "Name", "片区道路中心线"); }
    virtual FText GetNodeTooltipText() const override { return NSLOCTEXT("CityDistrict", "Tip", "按整数厘米均分中心线框，横路在前、纵路在后，每两个点组成一条路。"); }
    virtual EPCGSettingsType GetType() const override { return EPCGSettingsType::PointOps; }
#endif
protected:
    virtual TArray<FPCGPinProperties> InputPinProperties() const override { return DefaultPointInputPinProperties(); }
    virtual TArray<FPCGPinProperties> OutputPinProperties() const override { return DefaultPointOutputPinProperties(); }
    virtual FPCGElementPtr CreateElement() const override;
};

/** 仅在临时宿主上运行片区图，输出供已有道路系统处理断面、路口与地块。 */
UCLASS()
class UCityDistrictPcg : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    /** 以世界厘米坐标启动片区 PCG 任务。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="试算片区路网"))
    static int64 BeginDistrict(AActor* Host, FVector Low, FVector High, int32 Columns, int32 Rows);

    /** 从图输出引脚读取中心线端点。返回路数，-2 为未完成，-1 为失败。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="回读片区中心线"))
    static int32 ReadDistrict(AActor* Host, TArray<FVector>& Endpoints);
};
