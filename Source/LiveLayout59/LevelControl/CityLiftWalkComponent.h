#pragma once

#include "Components/ActorComponent.h"
#include "CityLiftWalkComponent.generated.h"

class ACharacter;
class ADefaultPawn;
class APlayerController;
class UGameViewportClient;
class SWidget;
class STextBlock;

/** 可进入建筑的场景步行工具，仅服务当前 NewMap PIE，不修改默认游戏模式或玩家出生点。 */
UCLASS()
class UCityLiftWalkComponent final : public UActorComponent
{
    GENERATED_BODY()
public:
    UCityLiftWalkComponent();

    /** 一个执行器共用一份步行控制，不需要导入第三人称资源。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|步行", meta=(DisplayName="启用建筑步行"))
    static bool EnableWalking(AActor* Executor);

    UFUNCTION(BlueprintCallable, Category="关卡协作|步行", meta=(DisplayName="清理建筑步行"))
    static void ClearWalking(AActor* Executor);

    /** 与 F6 使用同一条入口。只允许从自由飞行转入，或交还自己暂借的控制权。 */
    UFUNCTION(BlueprintCallable, Category="关卡协作|步行", meta=(DisplayName="切换临时步行"))
    bool ToggleWalking();

    UFUNCTION(BlueprintPure, Category="关卡协作|步行", meta=(DisplayName="获取建筑步行提示"))
    FString WalkingPrompt() const;

private:
    virtual void TickComponent(float Dt, ELevelTick TickType, FActorComponentTickFunction* TickFn) override;
    virtual void OnComponentDestroyed(bool bDestroyingHierarchy) override;
    virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;

    bool ReturnControl();
    void Hint(const FString& Message);

    TWeakObjectPtr<ADefaultPawn> Flight;
    TWeakObjectPtr<ACharacter> Walker;
    TWeakObjectPtr<APlayerController> Local;
    FRotator SavedRotation=FRotator::ZeroRotator;
    bool bSavedHidden=false, bSavedCollision=false;
    double ErrorUntil=0;
    FString LastHint;
    TWeakObjectPtr<UGameViewportClient> View;
    TSharedPtr<SWidget> Overlay;
    TSharedPtr<STextBlock> Caption;
};

