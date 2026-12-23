#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "LLProfile.h"
#include "LLPlayCharacter.generated.h"

/** 关卡插件临时试跑角色，可选用项目中的 ALS 4 模型和动作。挂边、转角和翻上全程保留胶囊碰撞。 */
UCLASS()
class LIVELAYOUTRUNTIME_API ALLPlayCharacter : public ACharacter, public ILLRunner
{
    GENERATED_BODY()

public:
    ALLPlayCharacter();

    /** 切换建造和试跑时保留角色、站位与视角。 */
    void SetWalkingInput(bool bActive);
    /** 只限制后续动作。正在挂边或翻上时，始终可安全完成或松手。 */
    void SetAbilities(bool bSprint, bool bJump, bool bClimb);
    virtual void ConfigureRun(FLLProfile Profile) override;
    virtual void ConfigureCamera(FLLCamera Preferences) override;
    virtual const FLLProfile& ActiveProfile() const override {return Running;}
    virtual bool IsConfigPending() const override {return bQueued;}
    virtual FString RunnerLabel() const override;
    const FLLCamera& ActiveCamera() const {return CameraSetup;}
    /** 当前只支持地面主动蹲伏和翻滚，姿态变化由角色移动组件处理。 */
    void ToggleCrouch();
    bool StartRoll();
    bool IsRolling() const {return RollLeft>0.;}
    /** 已经装载角色和核心移动、跳跃、翻上动画。 */
    bool HasALS() const { return bALSReady; }
    /** 具备可用的肩后视角。白盒人偶和 ALS 动画使用同一套碰撞与移动。 */
    bool HasBody() const { return bALSReady || !ProxyParts.IsEmpty(); }
    /** 在肩后跟随和第一人称之间切换，保持相机朝向和当前动作。 */
    void ToggleCamera();
    bool IsFirstPerson() const { return bFirstPerson; }
    /** 由本地控制器逐帧提供方向、跳跃按下事件和松手状态。 */
    void Drive(float Forward, float Right, bool bPressJump, bool bDrop);
    /** 空中或仍依附边缘时，控制器应推迟切换建造模式。 */
    bool IsTraversalBusy() const;
    /** 自由下落可主动重跑。挂边、转角、翻上和翻滚仍须先完成或松开。 */
    bool CanRestartRun() const { return Phase == EPhase::Free && !IsRolling(); }
    /** 调用方已确认起点有支撑和站立空间。清空上次坠落的速度、落地动画与救回路径。 */
    void RestartAt(const FVector& Point, const FRotator& Facing);
    /** 只统计跌出场地后的自动救回，供外部划分轨迹，避免记为正常落地。 */
    uint32 GetRecoveryCount() const { return RecoveryCount; }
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
    FLLProfile Running,Requested;
    FLLCamera CameraSetup;
    bool bQueued=false;
    double RollLeft=0.;
    FVector RollDirection=FVector::ZeroVector;
    void ApplyDeferred();
    void AdvanceRoll(double Dt);
    bool bALSReady = false;
    bool bWasFalling = false;
    bool bHighMantle = true;
    bool bFirstPerson = false;
    bool bBodyHidden = false;
    bool bHardLand = false;
    double DownSpeed = 0.;
    double ViewAlpha = 0.;
    /** 窄缝坠落时肩后镜头临时上移的角度，不写入镜头预设或控制器朝向。 */
    double FallTilt = 0.;
    void AdjustFallView(float Dt);
    /** 沿墙实际移动量决定左右手轮流抓握，遇到断边停住时不继续播放横移动作。 */
    double GripDistance=0.;
    double PreviousDistance=0.;
    double HandShift=0.;
    void UpdateHands(struct FLLPoseInput& Pose);
    double AirSince = 0.;
    FName JumpClip;
    double LandUntil = 0.;
    double RecoverRetry = 0.;

    /** 本机资产仅在试跑时查找，不要求宿主安装角色蓝图或改动 GameMode。 */
    void LoadLocomotion();
    /** 无角色资源时，仅在本次试跑创建没有碰撞的关节人偶。 */
    void CreateProxyBody();
    void PoseProxyBody();
    UPROPERTY(Transient)
    TArray<TObjectPtr<class UStaticMeshComponent>> ProxyParts;
    double StridePhase = 0.;
    void UpdateAnimation();
    void UpdateCamera(float Dt);
    UPROPERTY(Transient)
    TObjectPtr<class UCameraComponent> Eye;
    UPROPERTY(Transient)
    TObjectPtr<class UCurveFloat> CameraBlend;
    UPROPERTY(Transient)
    TObjectPtr<class USpringArmComponent> Boom;
    UPROPERTY(Transient)
    TMap<FName, TObjectPtr<class UAnimSequence>> Clips;
    double RegrabTime = 0.;
    double ClimbTime = 0.;
    double HintUntil = 0.;
    FString Notice;
    FVector RespawnPoint = FVector::ZeroVector;
    FVector StartPoint = FVector::ZeroVector;
    double NextCheckpoint = 0.;
    uint32 RecoveryCount = 0;
    /** 最近确实走过的站位。被挪动或切掉的支撑在返回前还要重新检查。 */
    TArray<FVector> SafeSteps;
    void ResetFallState(const FVector& Point);
    bool CheckRecoveryFloor(const FVector& Point, FVector& Safe) const;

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
