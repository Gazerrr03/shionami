#pragma once

#include "Kismet/BlueprintFunctionLibrary.h"
#include "PCGSettings.h"
#include "CityHudsonPcg.generated.h"

class UStaticMesh;

/** 单栋 Hudson 配方的装配节点。每个点携带真实母件枢轴的世界变换，种子为母件下标加一。 */
UCLASS(BlueprintType, ClassGroup=(Procedural))
class UCityHudsonSettings : public UPCGSettings
{
    GENERATED_BODY()
public:
    /** 由隔离测试宿主读取已入库的原尺母件，保留模型原有的多材质槽。 */
    UPROPERTY()
    TArray<TObjectPtr<UStaticMesh>> Units;

#if WITH_EDITOR
    virtual FName GetDefaultNodeName() const override { return TEXT("CityHudson"); }
    virtual FText GetDefaultNodeTitle() const override { return NSLOCTEXT("CityHudson", "Name", "纽约街景构件装配"); }
    virtual FText GetNodeTooltipText() const override { return NSLOCTEXT("CityHudson", "Tip", "将配方点按 Hudson 母件合批，保留装配顺序、枢轴和原始材质。"); }
    virtual EPCGSettingsType GetType() const override { return EPCGSettingsType::PointOps; }
#endif
protected:
    virtual TArray<FPCGPinProperties> InputPinProperties() const override { return DefaultPointInputPinProperties(); }
    virtual TArray<FPCGPinProperties> OutputPinProperties() const override { return DefaultPointOutputPinProperties(); }
    virtual FPCGElementPtr CreateElement() const override;
};

/** 仅在独立城市测试图内调度 Hudson 街景装配，不保存图、临时宿主或组件。 */
UCLASS()
class UCityHudsonPcg : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    /** 变换使用世界厘米坐标和单位缩放。每个点在 Slots 中对应一个从零开始的母件下标。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="装配纽约街景构件"))
    static int64 BeginHudson(AActor* Host, const TArray<FTransform>& Frames,
                             const TArray<int32>& Slots, const TArray<UStaticMesh*>& Units);

    /** 按输入顺序从场景实例回读变换和母件下标。返回点数，-2 为生成中，-1 为校验失败。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="回读纽约街景构件"))
    static int32 ReadHudson(AActor* Host, TArray<FTransform>& OutFrames, TArray<int32>& OutSlots);
};
