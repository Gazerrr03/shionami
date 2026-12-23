#pragma once

#include "Kismet/BlueprintFunctionLibrary.h"
#include "PCGSettings.h"
#include "CityParcelPcg.generated.h"

class UMaterialInterface;
class UStaticMesh;

/** 由母件拼装的本地候选。+Y 面向街道，范围包含墙体以外的消防梯、雨篷和其他挑出部分。 */
USTRUCT(BlueprintType)
struct FCityParcelTemplate
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite, Category="地块装配", meta=(DisplayName="构件变换", ToolTip="按装配顺序给出每个构件枢轴的本地变换。"))
    TArray<FTransform> Frames;
    UPROPERTY(BlueprintReadWrite, Category="地块装配", meta=(DisplayName="母件下标", ToolTip="与构件变换同序，从零开始。"))
    TArray<int32> Slots;
    /** 每件五个整数，依次为联动组号和四个可互换母件下标。-1 补齐。组号相同的窗框、墙洞和窗衬同步选型。 */
    UPROPERTY(BlueprintReadWrite, Category="地块装配", meta=(DisplayName="开间组合", ToolTip="同一联动组使用同一选择，只允许互换已验证的同接口构件。"))
    TArray<int32> Options;
    UPROPERTY(BlueprintReadWrite, Category="地块装配", meta=(DisplayName="包围下界", ToolTip="原尺装配范围的最小坐标，单位厘米。"))
    FVector Low = FVector::ZeroVector;
    UPROPERTY(BlueprintReadWrite, Category="地块装配", meta=(DisplayName="包围上界", ToolTip="原尺装配范围的最大坐标，单位厘米。"))
    FVector High = FVector::ZeroVector;
    UPROPERTY(BlueprintReadWrite, Category="地块装配", meta=(DisplayName="楼层数", ToolTip="候选楼栋的实际层数。"))
    int32 Floors = 0;
    UPROPERTY(BlueprintReadWrite, Category="地块装配", meta=(DisplayName="开间数", ToolTip="临街面包含的完整开间数。"))
    int32 Bays = 0;
    UPROPERTY(BlueprintReadWrite, Category="地块装配", meta=(DisplayName="进深格数", ToolTip="从街道往内的模块格数。"))
    int32 DepthBays = 0;
    UPROPERTY(BlueprintReadWrite, Category="地块装配", meta=(DisplayName="立面风格", ToolTip="依次为书店、咖啡馆、石灰岩老楼、公共图书馆。"))
    int32 Style = 0;
};

/** 每个输入点代表一块临街地，按实测尺寸选型后输出原尺组件点和合批实例。 */
UCLASS(BlueprintType, ClassGroup=(Procedural))
class UCityParcelSettings : public UPCGSettings
{
    GENERATED_BODY()
public:
    UPROPERTY()
    TArray<FCityParcelTemplate> Templates;
    UPROPERTY()
    TArray<TObjectPtr<UStaticMesh>> Units;
    UPROPERTY()
    TObjectPtr<UMaterialInterface> SlabMaterial;
    UPROPERTY()
    int32 ParcelCount = 0;
    /** 用于回读时独立重算每个开间的选择。 */
    UPROPERTY()
    TArray<int32> LotSeeds;

#if WITH_EDITOR
    virtual FName GetDefaultNodeName() const override { return TEXT("CityParcel"); }
    virtual FText GetDefaultNodeTitle() const override { return NSLOCTEXT("CityParcel", "Name", "地块模块装配"); }
    virtual FText GetNodeTooltipText() const override { return NSLOCTEXT("CityParcel", "Tip", "根据每块地的面宽、进深、目标层数和种子选型，按母件原尺寸合批。"); }
    virtual EPCGSettingsType GetType() const override { return EPCGSettingsType::PointOps; }
#endif
protected:
    virtual TArray<FPCGPinProperties> InputPinProperties() const override { return DefaultPointInputPinProperties(); }
    virtual TArray<FPCGPinProperties> OutputPinProperties() const override { return DefaultPointOutputPinProperties(); }
    virtual FPCGElementPtr CreateElement() const override;
};

/** 独立城市测试图的地块装配入口。宿主、图和实例均为临时对象。 */
UCLASS()
class UCityParcelPcg : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    /** 输入变换的平移是临街边中点，局部 +Y 朝街。缩放字段仅传递宽、深、目标层数。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="按地块生成模块街区"))
    static int64 BeginParcels(AActor* Host, const TArray<FTransform>& Parcels, const TArray<int32>& Seeds,
                               const TArray<FCityParcelTemplate>& Templates, const TArray<UStaticMesh*>& Units);

    /** 返回实际实例数，生成中为 -2，回读失败为 -1。每地块一个候选下标，每实例一个变换和母件下标。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="回读地块模块街区"))
    static int32 ReadParcels(AActor* Host, TArray<FTransform>& OutFrames, TArray<int32>& OutSlots,
                              TArray<int32>& OutTemplateIndices);
};
