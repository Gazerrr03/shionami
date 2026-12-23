#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "LLBlock.generated.h"

class UDynamicMeshComponent;
namespace UE::Geometry { class FDynamicMesh3; }

/** 依次作用在白盒局部空间的实体运算。工具实体自带截面与方向，后续无需保留原刀具对象。 */
UENUM()
enum class ELLSolid : uint8
{
    Remove UMETA(DisplayName="挖空"),
    Merge UMETA(DisplayName="合并"),
    Keep UMETA(DisplayName="保留交集")
};

USTRUCT()
struct LIVELAYOUTRUNTIME_API FLLVolume
{
    GENERATED_BODY()

    /** 工具的局部截面。 */
    UPROPERTY() TArray<FVector2D> Ring;
    /** 从截面出发的深度，厘米。 */
    UPROPERTY() double Depth = 1.;
    /** 相对白盒的旋转、平移和缩放。 */
    UPROPERTY() FTransform Local = FTransform::Identity;
    /** 依次应用的实体变换。 */
    UPROPERTY() ELLSolid Kind = ELLSolid::Remove;
    UPROPERTY() bool bSlope = false;

    bool operator==(const FLLVolume& B) const
    {
        return Ring == B.Ring && Depth == B.Depth && Kind == B.Kind && bSlope == B.bSlope && Local.Equals(B.Local,1.e-6);
    }
};

/** 白盒的可编辑参数。基准为 Actor 局部底面，长度均为厘米。 */
USTRUCT()
struct LIVELAYOUTRUNTIME_API FLLShape
{
    GENERATED_BODY()

    /** 手改和进入播放保留身份，普通复制另行分配。 */
    UPROPERTY()
    FGuid Id;

    /** 局部底面边界，顺逆时针均可。 */
    UPROPERTY(EditAnywhere, Category="白盒搭建", meta=(DisplayName="底面轮廓", ToolTip="按轮廓顺序填写局部 XY 坐标，单位厘米。首尾自动相连，边不能自交。"))
    TArray<FVector2D> Points;

    /** 底面至最高处的垂直距离。 */
    UPROPERTY(EditAnywhere, Category="白盒搭建", meta=(DisplayName="高度", ToolTip="从底面向上拉伸的高度，坡道为总高差，单位厘米。", Units="cm", ClampMin="0.1"))
    double Height = 180;

    /** 坡面从最小 Y 处升至最大 Y 处。 */
    UPROPERTY(EditAnywhere, Category="白盒搭建", meta=(DisplayName="坡道", ToolTip="沿局部 Y 正方向升高。旋转白盒可改变上坡方向。"))
    bool bRamp = false;

    /** 在矩形长边中央留出真正可通行的门洞。 */
    UPROPERTY(EditAnywhere, Category="白盒搭建", meta=(DisplayName="居中门洞", ToolTip="沿矩形长边居中开出宽 150、高 230 厘米的洞口。墙须比洞口更宽、更高，且不能是坡道。"))
    bool bDoor = false;

    /** 逐笔保存挖孔、合并和斜切操作，保留可逆参数。 */
    UPROPERTY() TArray<FLLVolume> Modifiers;
    /** 地形网格每边的单元数，为零时是普通体块。 */
    UPROPERTY() int32 Cells = 0;
    /** 各格点相对于顶部的偏移，行优先。 */
    UPROPERTY() TArray<double> Elevation;
    /** 只有试跑期间的原生地表替代块使用这些字段，恢复记录据此核对图层与网格。 */
    UPROPERTY() FGuid SourceLandscape;
    UPROPERTY() FGuid SourceLayer;
    UPROPERTY() FIntPoint SourceSection = FIntPoint::ZeroValue;
    UPROPERTY() uint32 SourceHash = 0;
    UPROPERTY() double VerticalUnit = 0.;
    bool IsLandscape() const {return SourceLandscape.IsValid();}
    /** 用户在编辑器里显式锁定后，AI、试跑与建模命令均保留它。 */
    UPROPERTY(EditAnywhere, Category="白盒搭建", meta=(DisplayName="锁定白盒",ToolTip="锁定白盒以防止插件、现场编辑和助手修改。可在细节面板解锁。"))
    bool bProtected = false;

    bool SameGeometry(const FLLShape& B) const
    {
        return Points==B.Points && Height==B.Height && bRamp==B.bRamp && bDoor==B.bDoor
            && SourceLandscape==B.SourceLandscape && SourceLayer==B.SourceLayer && SourceSection==B.SourceSection
            && SourceHash==B.SourceHash && VerticalUnit==B.VerticalUnit && Cells==B.Cells && Elevation==B.Elevation && Modifiers==B.Modifiers;
    }
    bool operator==(const FLLShape& B) const { return Id==B.Id && bProtected==B.bProtected && SameGeometry(B); }

    /** 按当前参数生成完全闭合的实体，用于提交前的试算、发布和碰撞复验。 */
    bool Build(UE::Geometry::FDynamicMesh3& Result,FString& Error) const;
    /** 按局部平面拆分任意实体，并为第二件分配新身份。 */
    bool Slice(FVector PlanePoint,FVector Normal,FLLShape& First,FLLShape& Second,FString& Error) const;
    /** 返回地形顶点本地坐标。 */
    FVector SamplePoint(int32 X,int32 Y) const;
};

/** 场景中的参数白盒。几何、选择和角色碰撞共用同一个动态网格。 */
UCLASS(meta=(DisplayName="关卡白盒", PrioritizeCategories="Transform 白盒搭建"))
class LIVELAYOUTRUNTIME_API ALLBlock : public AActor
{
    GENERATED_BODY()

public:
    ALLBlock();

    /** 保存白盒造型及稳定标识。底面中心对应演员位置。 */
    UPROPERTY(EditAnywhere, Category="白盒搭建", meta=(DisplayName="白盒参数", ToolTip="调整白盒底面、高度、斜坡或门洞，网格与碰撞会同时更新。", ShowOnlyInnerProperties))
    FLLShape Shape;

    /** 先生成并验证新网格，失败时保持当前状态。由编辑器调用方划分事务。 */
    bool ApplyShape(const FLLShape& In);

    /** 校验轮廓和开口，失败时返回中文原因。 */
    static bool Validate(const FLLShape& In, FString& Out);

    /** 沿局部直线 AB 切为两件并保留坐标系。左侧保留原 ID。 */
    static bool Split(const FLLShape& In, FVector2D A, FVector2D B, FLLShape& L, FLLShape& R);

    /** 返回用于原生拾取及碰撞的实际网格。 */
    UDynamicMeshComponent* Mesh() const;

    virtual void PostLoad() override;
    virtual void PostDuplicate(EDuplicateMode::Type DuplicateMode) override;
    virtual void PostRegisterAllComponents() override;
    virtual void OnConstruction(const FTransform& Transform) override;
#if WITH_EDITOR
    virtual void PostEditImport() override;
    virtual void PostEditUndo() override;
    virtual void PostEditChangeProperty(FPropertyChangedEvent& Event) override;
#endif

private:
    /** 唯一根组件，变换由 UE 原生工具负责。 */
    UPROPERTY()
    TObjectPtr<UDynamicMeshComponent> Surface;

    /** 仅作缓存，重载及事务恢复时以 Shape 为准。 */
    FLLShape BuiltShape;
    bool Rebuild(const FLLShape& In, bool bRecord);
};
