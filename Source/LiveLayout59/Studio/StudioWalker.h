#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "StudioWalker.generated.h"

/** 独立关卡工作室的第一人称试跑角色。挂边、转角和翻上全程保留胶囊碰撞。 */
UCLASS()
class LIVELAYOUT59_API AStudioWalker : public ACharacter
{
    GENERATED_BODY()

public:
    AStudioWalker();

    /** 切换建造和试跑时保留角色、站位与视角。 */
    void SetWalkingInput(bool bActive);
    /** 由本地控制器逐帧提供方向、跳跃按下事件和松手状态。 */
    void Drive(float Forward, float Right, bool bPressJump, bool bDrop);
    /** 空中或仍依附边缘时，控制器应推迟切换建造模式。 */
    bool IsTraversalBusy() const;
    /** 查询当前脚下、手边或翻上目标是否被占用，供编辑器保护支撑。 */
    bool UsesSupport(const UPrimitiveComponent* Component) const;
    FString TraversalHint() const;
    FString GetTraversalState() const;
    bool IsHanging() const { return Phase == EPhase::Hang; }
    bool IsMantling() const { return Phase == EPhase::Mantle; }

protected:
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;

private:
    enum class EPhase : uint8 { Free, Hang, Turn, Mantle };
    struct FGrip
    {
        FVector Edge = FVector::ZeroVector;
        FVector Out = FVector::ZeroVector;
        TWeakObjectPtr<UPrimitiveComponent> Face;
        TWeakObjectPtr<UPrimitiveComponent> Top;
        bool IsValid() const;
    };

    EPhase Phase = EPhase::Free;
    FGrip Grip;
    FGrip NextGrip;
    TWeakObjectPtr<UPrimitiveComponent> Landing;
    bool bWalkingInput = true;
    double RegrabTime = 0.;
    double ClimbTime = 0.;
    double HintUntil = 0.;
    FString Notice;
    FVector RespawnPoint = FVector::ZeroVector;
    FVector StartPoint = FVector::ZeroVector;
    double NextCheckpoint = 0.;

    /** 转角与翻越均先检测完整路径，实际移动时仍逐段扫掠。 */
    TArray<FVector> Path;
    double PathTime = 0.;
    double PathDuration = 0.;
    double TurnYaw = 0.;
    bool BeginPath(EPhase Kind, double Duration, double Yaw = 0.);
    void AdvancePath(double Dt);
    void Release();
    void ShowHint(const TCHAR* Text);
    bool MoveSwept(const FVector& Target);
    bool IsClear(const FVector& P) const;
    bool Ray(const FVector& A, const FVector& B, FHitResult& Hit) const;
    /** 同时核对近竖直立面与其上沿承重面，避免抓住屋檐下的空隙。 */
    bool Probe(const FVector& From, const FVector& In, double Reach, double MinZ, double MaxZ, FGrip& Result) const;
    void TryCatch(const FVector& Forward);
    void Shimmy(double Distance);
    void TryMantle();
    /** 只记录实际有支撑的安全位置，离开场地后重新验证位置与净空。 */
    void UpdateRecovery();
};
