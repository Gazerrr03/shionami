#pragma once

#include "Subsystems/WorldSubsystem.h"
#include "STLiveLayoutSketchSubsystem.generated.h"

class APlayerController;
class UInputComponent;
class SSTLiveLayoutPanel;

/**
 * 为 LiveLayout 工作台的本地玩家绑定 P 键。在游戏持续运行时显示玩家当前高度的水平剖面，
 * 以每格 10 米的世界坐标网格作底图，并将用户矢量以世界厘米保存到当前地图的草图文件。
 */
UCLASS()
class USTLiveLayoutSketchSubsystem : public UTickableWorldSubsystem
{
    GENERATED_BODY()

public:
    virtual bool DoesSupportWorldType(EWorldType::Type WorldType) const override;
    virtual void OnWorldBeginPlay(UWorld& World) override;
    virtual void OnWorldEndPlay(UWorld& World) override;
    virtual void Deinitialize() override;
    virtual void Tick(float DeltaTime) override;
    virtual TStatId GetStatId() const override;

private:
#if WITH_DEV_AUTOMATION_TESTS
    friend class FSTLiveLayoutSketchRuntimeTest;
#endif
    void TogglePanel();
    void ClosePanel();
    void UnbindPlayer();

    UPROPERTY(Transient)
    TObjectPtr<UInputComponent> Input;

    TWeakObjectPtr<APlayerController> Controller;
    TSharedPtr<SSTLiveLayoutPanel> Panel;
    FString SketchPath;
    FString PlacementDirectory;
    bool bPreviousMouseCursor = false;
};
