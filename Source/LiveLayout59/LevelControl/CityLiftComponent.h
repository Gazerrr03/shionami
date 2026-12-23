#pragma once

#include "Components/SceneComponent.h"
#include "CityLiftComponent.generated.h"

class ACharacter;
class UStaticMeshComponent;
class UMaterialInterface;
class UGameViewportClient;
class SWidget;
class STextBlock;

/** 单机 PIE 中的客梯。随楼体定位点销毁，仅本层对站后才能开启层门。 */
UCLASS()
class UCityLiftComponent final : public USceneComponent
{
    GENERATED_BODY()
public:
    UCityLiftComponent();

    /** 位置是世界厘米坐标，标高是各站完成面相对于楼底的高度。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|电梯", meta=(DisplayName="安装建筑电梯"))
    static UCityLiftComponent* InstallLift(UStaticMeshComponent* Anchor, FVector Origin, double Heading,
        const TArray<int32>& Floors, const TArray<double>& Levels,
        const TMap<FString, UMaterialInterface*>& Finishes);

    /** 按本次提交的执行器清理，其他执行器与编辑器世界不受影响。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|电梯", meta=(DisplayName="清理建筑电梯"))
    static int32 ClearLifts(AActor* Executor);

    /** 近场使用。方向 -1 / 1 切换相邻开放站，0 召梯或确认。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|电梯", meta=(DisplayName="操作就近电梯"))
    bool InteractLift(ACharacter* Rider, int32 Direction);

    /** 回读已对站楼层、目标站、选中站、轿厢标高和开门比例。移动时对站楼层为 0。 */
    UFUNCTION(BlueprintPure, Category="关卡协作|电梯", meta=(DisplayName="读取电梯状态"))
    TArray<double> LiftState() const;

    UFUNCTION(BlueprintPure, Category="关卡协作|电梯", meta=(DisplayName="读取电梯提示"))
    FString LiftPrompt() const;

private:
    virtual void TickComponent(float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* TickFn) override;
    virtual void OnComponentDestroyed(bool bDestroyingHierarchy) override;
    virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;

    /** 判断候梯与乘梯区域，仅最近的一台设备取得交互。 */
    int32 Nearby(const ACharacter* Rider, bool& bInside, double& Distance) const;
    bool Focused(const ACharacter* Rider, bool& bInside, int32& Station) const;
    bool Obstructed() const;
    void UpdateDoors();
    void Prompt(const FString& Message);
    bool Build(const TMap<FString, UMaterialInterface*>& Finishes);

    UPROPERTY(Transient) TObjectPtr<USceneComponent> Cabin;
    UPROPERTY(Transient) TObjectPtr<UStaticMeshComponent> Deck;
    UPROPERTY(Transient) TArray<TObjectPtr<UStaticMeshComponent>> Doors;
    UPROPERTY(Transient) TArray<TObjectPtr<USceneComponent>> Pieces;

    TArray<int32> Numbers;
    TArray<double> Heights;
    int32 Current=0, Destination=0, Selected=0;
    double Openness=0, Travel=0, Duration=0;
    bool bMoving=false, bOpening=false;
    TWeakObjectPtr<UGameViewportClient> View;
    TSharedPtr<SWidget> Overlay;
    TSharedPtr<STextBlock> Caption;
    FString LastPrompt;
};

