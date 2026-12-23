#pragma once

#include "Kismet/BlueprintFunctionLibrary.h"
#include "PCGSettings.h"
#include "CityFrontagePcg.generated.h"

class UMaterialInterface;
class UStaticMesh;

/** 单栋临街面的局部参数。只接收数值，无资产名及路径。负的入口比例表示沿用原始白盒装配。 */
USTRUCT(BlueprintType)
struct FCityFrontageStyle
{
    GENERATED_BODY()

    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="立面组合"))
    int32 Facade = 0;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="开间数"))
    int32 Bays = 0;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="屋面做法"))
    int32 Roof = 0;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="首层布局"))
    int32 Interior = 0;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="主入口比例"))
    double Entry = -1.;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="后勤门比例"))
    double Service = -1.;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="合顶方向"))
    int32 JoinSide = 0;
    /** 相对于自身临街面的共有屋面进深，保留其余外露女儿墙。 */
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="共边起点"))
    double JoinStart = 0.;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="共边终点"))
    double JoinEnd = 0.;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="贯穿首层"))
    bool bCorridor = false;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="白模回退"))
    bool bFallback = false;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="重点体块"))
    bool bPriority = false;
    /** 招牌、分层开间与摆放表只存本地枚举和尺寸比例，不由调用端指定资源。 */
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="招牌样式"))
    int32 Signage = 0;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="二层起逐层开间窗型"))
    TArray<int32> WindowKinds;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="二层起逐层用途"))
    TArray<int32> LevelUses;
    /** 每组为楼层、模型序号、X 百分比、Y 百分比、顺时针四分之一圈数。 */
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="屋面与室内单品"))
    TArray<int32> Furnishings;
    /** 旧编辑器的参数构件。框架使用楼底中心的局部厘米坐标，槽号由宿主按材质与母形复用。 */
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="原版参数构件"))
    TArray<FTransform> AuthorFrames;
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="原版构件槽"))
    TArray<int32> AuthorSlots;
    /** 亮窗片按实例传入宽、高、图集序号、亮度与相位。 */
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="原版亮窗数据"))
    TArray<float> AuthorRoomData;
    /** 室内墙板、门套和收边按实例传入 U/V 比例及偏移。 */
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="原版内墙纹理比例与偏移"))
    TArray<float> AuthorPanelData;
    /** 从临街面开始沿基底四边排列，每面分别指定开间数。空表保留旧版精修方式。 */
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="四面立面开间"))
    TArray<int32> ModuleColumns;
    /** 按面、楼层、开间顺序。每对数值为替换槽号和类型，其余槽位由节点自动生成。 */
    UPROPERTY(BlueprintReadWrite, Category="街坊精修", meta=(DisplayName="立面模块替换"))
    TArray<int32> ModuleOverrides;
};

/** 以点的局部 X 轴为临街方向，按面宽、进深和层数展开店面、窗格、檐口及屋顶。 */
UCLASS(BlueprintType, ClassGroup=(Procedural))
class UCityFrontageSettings : public UPCGSettings
{
    GENERATED_BODY()
public:
    /** 地面图按用途划分铺装层。与建筑分开调度，保留独立的输出点和回执。 */
    UPROPERTY()
    bool bGround = false;
    /** 与输入包络点一一对应，实际装配和各件实例化仍由节点完成。 */
    UPROPERTY()
    TArray<FCityFrontageStyle> Styles;
    /** 临时图共享的原版饰面及固定母形，引用仅来自宿主中的城市材质库。 */
    UPROPERTY()
    TArray<TObjectPtr<UMaterialInterface>> Finishes;
    UPROPERTY()
    TArray<TObjectPtr<UStaticMesh>> Units;
#if WITH_EDITOR
    virtual FName GetDefaultNodeName() const override { return TEXT("CityFrontage"); }
    virtual FText GetDefaultNodeTitle() const override { return NSLOCTEXT("CityFrontage", "Title", "沿街建筑装配"); }
    virtual FText GetNodeTooltipText() const override { return NSLOCTEXT("CityFrontage", "Tip", "在临时测试宿主上按包络生成楼层、门窗和屋顶实例。"); }
    virtual EPCGSettingsType GetType() const override { return EPCGSettingsType::PointOps; }
#endif
protected:
    virtual TArray<FPCGPinProperties> InputPinProperties() const override { return DefaultPointInputPinProperties(); }
    virtual TArray<FPCGPinProperties> OutputPinProperties() const override { return DefaultPointOutputPinProperties(); }
    virtual FPCGElementPtr CreateElement() const override;
};

/** 沿街建筑 PCG 图调度与几何回读。输入不包含资产路径，输出只存在于当前编辑器世界。 */
UCLASS()
class UCityFrontagePcg : public UBlueprintFunctionLibrary
{
    GENERATED_BODY()
public:
    /** 离屏截图等待材质编译完成，避免以编译期间的默认棋盘格作为验收。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="待编译的预览资源数"))
    static int32 PendingPreviewAssets();

    /** 变换平移是底面中心，局部缩放依次表示面宽厘米、进深厘米及层数。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="生成临街建筑"))
    static int64 BeginFrontage(AActor* Host, const TArray<FTransform>& Envelopes, const TArray<int32>& Seeds,
                               const TArray<FCityFrontageStyle>& Styles, bool bGround = false);

    /** 使用原始建筑编辑器的材质和模型表生成临街建筑。原有非精修楼继续共用当前 PCG 图。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="按原有材质生成临街建筑"))
    static int64 BeginArtFrontage(AActor* Host, const TArray<FTransform>& Envelopes, const TArray<int32>& Seeds,
                                  const TArray<FCityFrontageStyle>& Styles,
                                  const TArray<UMaterialInterface*>& Finishes, const TArray<UStaticMesh*>& Units);

    /** 回读按用途分层的街坊地面，输出点供三角铺装和矩形铺装共用。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="回读街坊铺装"))
    static int32 ReadGround(AActor* Host, TArray<FTransform>& OutFrames);

    /** 完成后核验实际实例、世界包围盒及几何指纹，-2 表示仍在生成，-1 表示失败。 */
    UFUNCTION(BlueprintCallable, Category="城市测试", meta=(DisplayName="回读临街建筑"))
    static int32 ReadFrontage(AActor* Host, int32& Instances, int32& Batches, FString& Fingerprint, FVector& Low, FVector& High,
                              TArray<int32>& RoleCounts, TArray<FVector>& Entries, TArray<FVector>& Services,
                              TArray<int32>& StudioKeys, TArray<FTransform>& StudioFrames, TArray<FVector>& AuthorBounds);
};
