#include "LLPlayCharacter.h"

#include "Animation/AnimSequence.h"
#include "LLRunnerAnim.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Curves/CurveFloat.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/Controller.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "InputCoreTypes.h"
#include "Misc/PackageName.h"

namespace LLTraversal
{
    constexpr double Radius = 34.;
    constexpr double Half = 88.;
    constexpr double Gap = Radius + 6.;
    constexpr double Reach = 206.;
    constexpr double Speed = 132.;

    // 优先使用插件挂载点。缺少插件内的可选角色时兼容早期宿主模式。
    FString LocomotionRoot()
    {
        return FPackageName::DoesPackageExist(TEXT("/LiveLayout/ALS4/CharacterAssets/MannequinSkeleton/Meshes/AnimMan"))?
            TEXT("/LiveLayout/ALS4/"):TEXT("/Game/AdvancedLocomotionV4/");
    }

    template<class T>
    T* LoadAsset(const TCHAR* RelativePath)
    {
        const FString Package = LocomotionRoot()+TEXT("CharacterAssets/MannequinSkeleton/") + RelativePath;
        if (!FPackageName::DoesPackageExist(Package)) return nullptr;
        const FString Path = Package + TEXT(".") + FPackageName::GetShortName(Package);
        return LoadObject<T>(nullptr, *Path);
    }

    double Ease(double T)
    {
        T = FMath::Clamp(T, 0., 1.);
        return T * T * (3. - 2. * T);
    }
}

ALLPlayCharacter::ALLPlayCharacter()
{
    PrimaryActorTick.bCanEverTick = true;
    GetCapsuleComponent()->InitCapsuleSize(LLTraversal::Radius, LLTraversal::Half);
    BaseEyeHeight = 66.f;
    bUseControllerRotationYaw = false;
    Boom = CreateDefaultSubobject<USpringArmComponent>(TEXT("CameraArm"));
    Boom->SetupAttachment(GetCapsuleComponent());
    Boom->bUsePawnControlRotation = true;
    Boom->TargetOffset = FVector(0, 0, 52);
    Boom->SocketOffset = FVector(0, 28, 4);
    Boom->TargetArmLength = 305.f;
    Boom->bDoCollisionTest = true;
    Boom->ProbeSize = 15.f;
    Boom->ProbeChannel = ECC_Camera;
    Boom->bEnableCameraLag = true;
    Boom->CameraLagSpeed = 16.f;
    Boom->CameraLagMaxDistance = 30.f;
    Eye = CreateDefaultSubobject<UCameraComponent>(TEXT("FollowCamera"));
    Eye->SetupAttachment(Boom, USpringArmComponent::SocketName);
    Eye->FieldOfView = 85.f;
    // 观察转角与落脚点时保持轮廓清楚，仅作用于试跑相机。
    Eye->PostProcessSettings.bOverride_MotionBlurAmount=true;
    Eye->PostProcessSettings.MotionBlurAmount=0.f;
    GetMesh()->SetRelativeLocationAndRotation(FVector(0, 0, -LLTraversal::Half), FRotator(0, -90, 0));
    GetMesh()->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    GetMesh()->SetGenerateOverlapEvents(false);
    auto* Move = GetCharacterMovement();
    Move->bOrientRotationToMovement = true;
    Move->RotationRate = FRotator(0, 720, 0);
    Move->MaxWalkSpeed = 375.f;
    Move->MaxAcceleration = 2400.f;
    Move->BrakingDecelerationWalking = 2200.f;
    Move->MaxStepHeight = 42.f;
    Move->GetNavAgentPropertiesRef().bCanCrouch=true;
    Move->SetCrouchedHalfHeight(54.f);
    Move->MaxWalkSpeedCrouched=114.f;
    Move->JumpZVelocity = 530.f;
    Move->GravityScale = 1.35f;
    Move->AirControl = .42f;
    JumpMaxCount = 1;
}

void ALLPlayCharacter::BeginPlay()
{
    Super::BeginPlay();
    StartPoint = RespawnPoint = GetActorLocation();
    LoadLocomotion();
    UpdateAnimation();
}

void ALLPlayCharacter::LoadLocomotion()
{
    auto* Model = LLTraversal::LoadAsset<USkeletalMesh>(TEXT("Meshes/AnimMan"));
    if (!Model) Model = LLTraversal::LoadAsset<USkeletalMesh>(TEXT("Meshes/Mannequin"));
    if (Model)
    {
        const auto Add = [this, Model](FName Key, const TCHAR* Name)
        {
            const FString Asset = FString(TEXT("AnimationExamples/")) + Name;
            UAnimSequence* Clip = LLTraversal::LoadAsset<UAnimSequence>(*Asset);
            if (Clip && Clip->GetSkeleton() == Model->GetSkeleton() && !Clip->IsValidAdditive())
                Clips.Add(Key, Clip);
        };
        Add(TEXT("Idle"), TEXT("Base/BasePoses/ALS_N_Pose"));
        Add(TEXT("Walk"), TEXT("Base/Locomotion/ALS_N_Walk_F"));
        Add(TEXT("Run"), TEXT("Base/Locomotion/ALS_N_Run_F"));
        Add(TEXT("Crouch"), TEXT("Base/BasePoses/ALS_CLF_Pose"));
        Add(TEXT("CrouchWalk"), TEXT("Base/Locomotion/ALS_CLF_Walk_F"));
        Add(TEXT("Roll"), TEXT("Actions/ALS_N_LandRoll_F"));
        Add(TEXT("Sprint"), TEXT("Base/Locomotion/ALS_N_Sprint_F"));
        Add(TEXT("Jump"), TEXT("Base/InAir/ALS_N_JumpLoop"));
        Add(TEXT("JumpLeft"), TEXT("Base/InAir/ALS_N_JumpRun_LF"));
        Add(TEXT("JumpRight"), TEXT("Base/InAir/ALS_N_JumpRun_RF"));
        Add(TEXT("Fall"), TEXT("Base/InAir/ALS_N_FallLoop"));
        Add(TEXT("FallFast"), TEXT("Base/InAir/ALS_N_FallLoop_Fast"));
        Add(TEXT("Land"), TEXT("Base/InAir/ALS_N_Land_Light"));
        Add(TEXT("LandHeavy"), TEXT("Base/InAir/ALS_N_Land_Heavy"));
        Add(TEXT("High"), TEXT("Actions/ALS_N_Mantle_2m"));
        Add(TEXT("Low"), TEXT("Actions/ALS_N_Mantle_1m_RH"));
        bALSReady = Clips.Contains(TEXT("Idle")) && Clips.Contains(TEXT("Run")) &&
            Clips.Contains(TEXT("Jump")) && Clips.Contains(TEXT("High"));
    }
    if (bALSReady)
    {
        const FString Curve = LLTraversal::LocomotionRoot()+TEXT("Data/Curves/CameraBlendCurves/CameraLerp_1");
        if (FPackageName::DoesPackageExist(Curve))
            CameraBlend = LoadObject<UCurveFloat>(nullptr, *(Curve + TEXT(".CameraLerp_1")));
        GetMesh()->SetSkeletalMeshAsset(Model);
        GetMesh()->SetAnimInstanceClass(ULLRunnerAnim::StaticClass());
        GetMesh()->SetCastHiddenShadow(true);
        return;
    }
    CreateProxyBody();
    if (HasBody()) return;
    Boom->TargetArmLength = 0.f;
    Boom->TargetOffset = FVector(0, 0, BaseEyeHeight);
    Boom->SocketOffset = FVector::ZeroVector;
    Boom->bEnableCameraLag = false;
    bFirstPerson = true;
}

void ALLPlayCharacter::ToggleCamera()
{
    if (!HasBody())
    {
        ShowHint(TEXT("未能加载角色外观，保留第一人称"));
        return;
    }
    bFirstPerson = !bFirstPerson;
    CameraSetup.bFirst=bFirstPerson;
    ShowHint(bFirstPerson ? TEXT("第一人称") : TEXT("第三人称"));
}

/** 夹在两面墙间快速下落时，绕肩部向上转动弹簧臂。保持操控方向和玩家的镜头偏好。 */
void ALLPlayCharacter::AdjustFallView(float Dt)
{
    if (bFirstPerson || ViewAlpha>0. || !bWalkingInput || Phase!=EPhase::Free)
    {
        FallTilt=0.;
        Eye->SetRelativeRotation(FRotator::ZeroRotator);
        return;
    }
    const FRotator Look=Boom->GetTargetRotation().GetNormalized();
    double Want=0.;
    if (GetCharacterMovement()->IsFalling() && GetVelocity().Z < -400. && Look.Pitch<16. && Look.Pitch>-80.)
    {
        const FVector Pivot=GetActorLocation()+Boom->TargetOffset;
        const FVector Facing=FRotator(0,Look.Yaw,0).Vector();
        const FCollisionQueryParams Query(SCENE_QUERY_STAT(LLFallView),false,this);
        FHitResult Back, Front;
        const auto RearWall=[&](const FVector& At)
        {
            return GetWorld()->LineTraceSingleByChannel(Back,At,At-Facing*190.,ECC_Camera,Query) &&
                Back.IsValidBlockingHit() && FVector::DotProduct(Back.ImpactNormal,Facing)>.72 &&
                Back.Distance<CameraSetup.Distance*.72;
        };
        // 初次介入必须有前后两面近墙。前墙较短时，等抬高后的镜头也越过后墙再回到肩后。
        const bool bRaised=FallTilt>1.;
        const bool bBehind=RearWall(Pivot) ||
            (bRaised && RearWall(Pivot+FVector::UpVector*FMath::Min(CameraSetup.Distance,310.f)));
        if (bBehind && (bRaised ||
            (GetWorld()->LineTraceSingleByChannel(Front,Pivot,Pivot+Facing*190.,ECC_Camera,Query) &&
             Front.IsValidBlockingHit() && FVector::DotProduct(Front.ImpactNormal,Facing)<-.72 &&
             Back.Distance+Front.Distance<270.)))
        {
            const double Clear=FMath::Max(12.,double(Back.Distance-Boom->ProbeSize)-18.);
            const double Pitch=FMath::RadiansToDegrees(FMath::Acos(FMath::Clamp(Clear/CameraSetup.Distance,0.,1.)));
            Want=FMath::Clamp(Pitch+Look.Pitch,0.,FMath::Min(79.,82.+Look.Pitch));
        }
    }
    FallTilt=FMath::FInterpTo(FallTilt,Want,double(Dt),Want>FallTilt?13.:9.);
    FallTilt=FMath::Min(FallTilt,FMath::Max(0.,82.+Look.Pitch));
    if (FallTilt<.05) FallTilt=0.;
    if (FallTilt>0.)
    {
        const double Angle=FMath::DegreesToRadians(FallTilt);
        Boom->TargetArmLength=float(CameraSetup.Distance*FMath::Cos(Angle));
        Boom->SocketOffset.Z+=CameraSetup.Distance*FMath::Sin(Angle);
    }
    Eye->SetRelativeRotation(FRotator(-FallTilt,0.,0.));
}

void ALLPlayCharacter::UpdateCamera(float Dt)
{
    if (!HasBody())
    {
        Boom->TargetOffset=FVector(0,0,BaseEyeHeight);
        return;
    }
    ViewAlpha = FMath::Clamp(ViewAlpha + (bFirstPerson ? 1. : -1.) * Dt / .28, 0., 1.);
    double A = LLTraversal::Ease(ViewAlpha);
    if (CameraBlend && ViewAlpha > 0. && ViewAlpha < 1.)
    {
        float First = 0.f, Last = 0.f;
        CameraBlend->GetTimeRange(First, Last);
        const float V = CameraBlend->GetFloatValue(First);
        const float Range = CameraBlend->GetFloatValue(Last) - V;
        if (FMath::Abs(Range) > .01f)
            A = FMath::Clamp((CameraBlend->GetFloatValue(FMath::Lerp(First, Last, float(ViewAlpha))) - V) / Range, 0.f, 1.f);
    }
    Boom->TargetArmLength = float(CameraSetup.Distance * (1. - A));
    Boom->TargetOffset = FVector(0, 0, 52. + (BaseEyeHeight - 52.) * A);
    // 降低第三人称取景中心，起跳时也留出脚底与断口，第一人称仍沿用眼高。
    Boom->SocketOffset = FVector(0, CameraSetup.bLeft?-28:28, 4) * (1. - A);
    AdjustFallView(Dt);
    Boom->bEnableCameraLag = A < .5;
    const float Sprint = FMath::Clamp((float(GetVelocity().Size2D()) - 375.f) / 225.f, 0.f, 1.f);
    const float Fov = FMath::Lerp(CameraSetup.Fov, CameraSetup.Fov+5.f, float(A)) + 6.f * Sprint;
    Eye->SetFieldOfView(FMath::FInterpTo(Eye->FieldOfView, Fov, Dt, 7.f));
    // 贴墙时弹簧臂可能缩到头部内侧，短暂隐藏本机角色，避免眼睛或头发遮挡观察。
    const bool bClose = A > .75 || (Boom->IsCollisionFixApplied() &&
        FVector::DistSquared(Boom->GetSocketLocation(USpringArmComponent::SocketName),
            GetActorLocation() + Boom->TargetOffset) < FMath::Square(bBodyHidden ? 64. : 48.));
    if (bBodyHidden != bClose)
    {
        bBodyHidden = bClose;
        GetMesh()->SetOwnerNoSee(bBodyHidden);
        for (UStaticMeshComponent* Part : ProxyParts) Part->SetOwnerNoSee(bBodyHidden);
    }
}

void ALLPlayCharacter::UpdateAnimation()
{
    if (!bALSReady) { PoseProxyBody(); return; }
    auto* Player=Cast<ULLRunnerAnim>(GetMesh()->GetAnimInstance());
    if (!Player) return;
    const auto* Move = GetCharacterMovement();
    const bool bAir = Move->IsFalling();
    const double Now = GetWorld()->GetTimeSeconds();
    const double Speed = Move->Velocity.Size2D();
    if (bAir)
    {
        if (!bWasFalling)
        {
            AirSince = Now;
            DownSpeed = 0.;
            JumpClip = NAME_None;
            if (Speed > 200. && Move->Velocity.Z > 80.)
                JumpClip = Player->GetCurrentTime() < .4f ? TEXT("JumpLeft") : TEXT("JumpRight");
        }
        DownSpeed = FMath::Max(DownSpeed, -Move->Velocity.Z);
    }
    else if (bWasFalling && Move->IsMovingOnGround())
    {
        bHardLand = DownSpeed > 805. && Clips.Contains(TEXT("LandHeavy"));
        LandUntil = Now + (bHardLand ? .45 : .19);
    }
    bWasFalling = bAir;
    FName Key = TEXT("Idle");
    float Rate = 1.f;
    if (Phase != EPhase::Free)
        Key = bHighMantle || !Clips.Contains(TEXT("Low")) ? TEXT("High") : TEXT("Low");
    else if (bAir)
    {
        if (DownSpeed > 825. && Clips.Contains(TEXT("FallFast"))) Key = TEXT("FallFast");
        else if (Now - AirSince < .52 && Clips.Contains(JumpClip)) Key = JumpClip;
        else if (Move->Velocity.Z < -100. && Clips.Contains(TEXT("Fall"))) Key = TEXT("Fall");
        else Key = TEXT("Jump");
    }
    else if (IsRolling() && Clips.Contains(TEXT("Roll"))) Key=TEXT("Roll");
    else if (bIsCrouched && Clips.Contains(TEXT("CrouchWalk")) && Clips.Contains(TEXT("Crouch")))
    {
        Key=Speed>5.?TEXT("CrouchWalk"):TEXT("Crouch");
        Rate=Speed>5.?FMath::Clamp(Speed/115.,.45,1.65):1.;
    }
    else if (Speed > 455. && Clips.Contains(TEXT("Sprint")))
    {
        Key = TEXT("Sprint");
        Rate = Speed / 600.;
    }
    else if (Speed > 215. || (Speed > 6. && !Clips.Contains(TEXT("Walk"))))
    {
        Key = TEXT("Run");
        Rate = Speed / 375.;
    }
    else if (Speed > 6.)
    {
        Key = TEXT("Walk");
        Rate = FMath::Clamp(Speed / 150., .45, 1.45);
    }
    else if (Now < LandUntil && Clips.Contains(TEXT("Land"))) Key = bHardLand ? TEXT("LandHeavy") : TEXT("Land");

    UAnimSequence* Clip = Clips.FindRef(Key).Get();
    if (!Clip) return;
    const bool bLedge = Phase != EPhase::Free;
    const bool bNewClip = Player->GetCurrentAsset() != Clip;
    if (bNewClip)
    {
        Player->SetAnimationAsset(Clip, !bLedge && Key != TEXT("Land") && Key != TEXT("LandHeavy"), Rate);
        // 位移由经过碰撞预检的胶囊路径完成，动画只驱动骨骼。
        Player->SetRootMotionMode(ERootMotionMode::IgnoreRootMotion);
        Player->SetPlaying(!bLedge);
    }
    FVector Root = FVector::ZeroVector;
    if (bLedge)
    {
        const double T = Phase == EPhase::Mantle ? PathTime / PathDuration : 0.;
        const double Hang = bHighMantle ? .22 : .1;
        const float At = float(Clip->GetPlayLength() * FMath::Lerp(Hang, .98, T));
        Player->SetPosition(At, false);
        // 一些 ALS 序列带根骨前移和上移，但关闭了根运动提取。只抵消未锁定的那部分。
        if (!Clip->HasRootMotion() && !Clip->bForceRootLock)
            Root = Clip->ExtractRootTrackTransform(FAnimExtractContext(double(At)), nullptr).GetTranslation();
    }
    else if (Key==TEXT("Roll"))
    {
        Player->SetPlaying(false);
        const float At=float(Clip->GetPlayLength()*(1.-RollLeft/.72));
        Player->SetPosition(At,false);
        if (!Clip->HasRootMotion() && !Clip->bForceRootLock)
            Root=Clip->ExtractRootTrackTransform(FAnimExtractContext(double(At)),nullptr).GetTranslation();
    }
    else Player->SetPlayRate(Rate);
    // 在局部姿势混合前抵消根位移，避免切片时连同整个组件瞬移。
    GetMesh()->SetRelativeLocation(FVector(0,0,-GetCapsuleComponent()->GetScaledCapsuleHalfHeight()));
    FLLPoseInput& Pose=Player->Input;
    Pose.Clip=Key;
    Pose.RootMotion=Root;
    Pose.BlendSeconds=bLedge?.135f:(bAir || IsRolling())?.08f:.12f;
    Pose.Support=0.f;
    if (bLedge) UpdateHands(Pose);
    else Pose.Braced[0]=Pose.Braced[1]=0.f;
}

/** 将腕部落点约束在可支撑的真实墙沿。换手相位取自有碰撞的实际位移，反向移动时连续。 */
void ALLPlayCharacter::UpdateHands(FLLPoseInput& Pose)
{
    const FTransform& MeshToWorld=GetMesh()->GetComponentTransform();
    const FVector Up=FVector::UpVector;
    const FVector Forward=GetActorForwardVector(),Side=GetActorRightVector();
    const double T=Phase==EPhase::Turn?LLTraversal::Ease(PathTime/PathDuration):0.;
    const double Weight=Phase==EPhase::Mantle?1.-LLTraversal::Ease(PathTime/(PathDuration*.33)):1.;
    FVector Edge=Grip.Edge;
    if (Phase==EPhase::Turn) Edge=FMath::Lerp(Grip.Edge,NextGrip.Edge,T);
    Pose.Edge=MeshToWorld.InverseTransformPosition(Edge);
    Pose.Forward=MeshToWorld.InverseTransformVectorNoScale(Forward);
    Pose.Right=MeshToWorld.InverseTransformVectorNoScale(Side);
    Pose.bHigh=bHighMantle;
    Pose.Support=Weight;
    if (Weight<=0.) return;

    // 每移动 22 厘米换一次手。承重手在世界坐标中固定，另一只手越过它的移动距离前探。
    const double S=GripDistance/22.;
    const double Interval=FMath::FloorToDouble(S);
    const double Fraction=S-Interval;
    const bool bMoveRight=FMath::Abs(FMath::Fmod(Interval,2.))<.5;
    const bool bMoving=Phase==EPhase::Hang && FMath::Abs(GripDistance-PreviousDistance)>.001;
    PreviousDistance=GripDistance;
    HandShift=FMath::FInterpTo(HandShift,bMoving?1.:0.,double(GetWorld()->GetDeltaSeconds()),19.);
    const double Lift=FMath::Sin(PI*Fraction)*HandShift;
    // 只在墙沿上方很窄的区间取样。空处向掌间收回，不让外手悬在已切掉的半边上。
    const auto OnLip=[this,Up](const FGrip& G,double Lateral)
    {
        const FVector Along=FVector::CrossProduct(G.Out,Up);
        const FVector In=G.Edge-G.Out*3.;
        for (int32 I=0;I<=5;++I)
        {
            const FVector At=In+Along*(Lateral*(1.-I*.2));
            FHitResult Hit;
            if (Ray(At+Up*6.,At-Up*6.,Hit) && Hit.ImpactNormal.Z>.95)
                return Hit.ImpactPoint+G.Out*2.+Up*4.;
        }
        return G.Edge+Up*4.;
    };
    for (int32 Index=0;Index<2;++Index)
    {
        const bool bRight=Index==1;
        const bool bReaching=bRight==bMoveRight;
        const double Base=bRight?22.:-22.;
        // 反向转移时交换哪一只承重，左右手位置在每次换手的边界保持连续。
        const double Offset=(bRight?1.:-1.)*(bMoveRight?1.:-1.)*11.;
        const double Travel=(bReaching?2.*LLTraversal::Ease(Fraction)-Fraction:-Fraction)*22.-Offset;
        FVector Target=OnLip(Grip,Base+Travel*HandShift);
        if (Phase==EPhase::Turn)
        {
            const bool bLead=(TurnYaw<0.)==bRight;
            const double Reach=LLTraversal::Ease((T-(bLead?0.:.36))/.64);
            Target=FMath::Lerp(Target,OnLip(NextGrip,Base),Reach)+Up*(FMath::Sin(Reach*PI)*6.);
        }
        else if (bReaching) Target+=(Up*6.-Forward*2.)*Lift;
        Pose.Hands[Index]=MeshToWorld.InverseTransformPosition(Target);
        // 只有脚前确实有立面才屈膝蹬墙。悬挑、镂空和低台保留原片段的腿部动作。
        const double SideShift=(bRight?1.:-1.)*19. + Travel*.52*HandShift;
        const double Raise=(!bReaching?Lift*11.:0.)+(bRight?18.:0.);
        FVector Aim=Edge+Side*SideShift-Up*(153.-Raise);
        // 较低的墙沿需让脚底在实际地面以上，不能把一只脚压进地板。
        FHitResult Floor;
        const FVector Rest=Aim-Forward*24.;
        if(bHighMantle && Ray(Rest+Up*48.,Rest-Up*22.,Floor) && Floor.ImpactNormal.Z>.6)
            Aim.Z=FMath::Max(Aim.Z,Floor.ImpactPoint.Z+16.);
        FHitResult Face;
        const bool bBrace=bHighMantle && Ray(Aim-Forward*53.,Aim+Forward*5.,Face)
            && FVector::DotProduct(Face.ImpactNormal,Forward)<-.6;
        Pose.Braced[Index]=FMath::FInterpTo(Pose.Braced[Index],bBrace?1.f:0.f,GetWorld()->GetDeltaSeconds(),16.f);
        if (bBrace) Pose.Feet[Index]=MeshToWorld.InverseTransformPosition(Face.ImpactPoint+Face.ImpactNormal*24.);
    }
}

void ALLPlayCharacter::SetWalkingInput(bool bActive)
{
    bWalkingInput = bActive;
    if (!bActive)
    {
        ConsumeMovementInputVector();
        StopJumping();
        if (GetCharacterMovement()->IsMovingOnGround()) GetCharacterMovement()->StopMovementImmediately();
    }
}

bool ALLPlayCharacter::IsTraversalBusy() const
{
    return Phase != EPhase::Free || GetCharacterMovement()->IsFalling() || IsRolling();
}

bool ALLPlayCharacter::UsesSupport(const UPrimitiveComponent* Component) const
{
    if (!Component) return false;
    if (GetMovementBaseObject() == Component) return true;
    if (Phase == EPhase::Free) return false;
    if (Grip.Face.Get() == Component || Grip.Top.Get() == Component) return true;
    if (Phase == EPhase::Turn && (NextGrip.Face.Get() == Component || NextGrip.Top.Get() == Component)) return true;
    return Phase == EPhase::Mantle && Landing.Get() == Component;
}

FString ALLPlayCharacter::GetTraversalState() const
{
    switch (Phase)
    {
    case EPhase::Hang: return TEXT("Hanging");
    case EPhase::Turn: return TEXT("Turning");
    case EPhase::Mantle: return TEXT("Mantling");
    default: if (IsRolling()) return TEXT("Rolling");
        return GetCharacterMovement()->IsFalling() ? TEXT("Falling") : TEXT("Grounded");
    }
}

void ALLPlayCharacter::ShowHint(const TCHAR* Text)
{
    Notice = Text;
    HintUntil = GetWorld()->GetTimeSeconds() + 1.4;
}

FString ALLPlayCharacter::TraversalHint() const
{
    if (GetWorld() && GetWorld()->GetTimeSeconds() < HintUntil) return Notice;
    switch (Phase)
    {
    case EPhase::Hang:
        return FString(TEXT("挂边"))+(Running.bShimmy && Requested.bShimmy?TEXT("　A / D 横移"):TEXT(""))+
            (Running.bMantle?TEXT("　W / 空格 翻上"):TEXT(""))+TEXT("　S / Ctrl 松手");
    case EPhase::Turn: return TEXT("沿边转角　S / Ctrl 松手");
    case EPhase::Mantle: return TEXT("翻上平台");
    default:
        if (GetCharacterMovement()->IsFalling())
        {
            if (GetVelocity().Z < -530.) return TEXT("正在下落    T 重跑本段");
            return Running.bAirCatch && Requested.bAirCatch ? TEXT("空中　按住 W 抓边") : TEXT("空中");
        }
        FString Info = TEXT("WASD 移动");
        if (Running.bSprint) Info += TEXT("　Shift 冲刺");
        if (Running.bJump) Info += TEXT("　空格 跳跃");
        if (Running.bWall) Info += Running.bHang?TEXT("　按住 W 抓边"):TEXT("　按住 W 翻越");
        return Info;
    }
}

void ALLPlayCharacter::Drive(float Forward, float Right, bool bPressJump, bool bDrop)
{
    if (!bWalkingInput || !Controller || !GetWorld()) return;
    const double Now = GetWorld()->GetTimeSeconds();
    if (IsRolling()) return;
    if (Phase != EPhase::Free)
    {
        if (bDrop || Forward < -.35f)
        {
            if (Phase != EPhase::Mantle) Release();
            return;
        }
        if (Phase != EPhase::Hang) return;
        if (bPressJump && Running.bMantle) TryMantle();
        else if (FMath::Abs(Right) > .1f && Running.bShimmy && Requested.bShimmy)
        {
            ClimbTime = Now + .25;
            Shimmy(Right * Running.ShimmySpeed * FMath::Min(.06f, GetWorld()->GetDeltaSeconds()));
        }
        else if (Running.bMantle && Forward > .35f && Now >= ClimbTime) TryMantle();
        return;
    }

    const FVector Ahead = FRotator(0, Controller->GetControlRotation().Yaw, 0).Vector();
    const FVector Side = FVector::CrossProduct(FVector::UpVector, Ahead);
    auto* Move = GetCharacterMovement();
    const APlayerController* PC = Cast<APlayerController>(Controller);
    const bool bSprinting = Running.bSprint && Requested.bSprint && PC &&
        (PC->IsInputKeyDown(EKeys::LeftShift) || PC->IsInputKeyDown(EKeys::RightShift));
    const bool bWalking=Running.bWalk && (!Running.bRun || (PC && PC->IsInputKeyDown(EKeys::LeftAlt)));
    Move->MaxWalkSpeed = bSprinting ? Running.SprintSpeed : bWalking ? Running.WalkSpeed : Running.bRun?Running.RunSpeed:0.f;
    if (!bIsCrouched && Running.bJump && Requested.bJump && bPressJump && Move->IsMovingOnGround()) Jump();
    else if (!bIsCrouched && !bDrop && Forward > .35f && Now >= RegrabTime && Move->Velocity.Z < 100. &&
        (Move->IsMovingOnGround() ? Running.bWall && Requested.bWall : Running.bAirCatch && Requested.bAirCatch))
    {
        TryCatch(Ahead);
        if (Phase != EPhase::Free) return;
    }
    AddMovementInput((Ahead * Forward + Side * Right).GetClampedToMaxSize(1.), 1.f);
}

void ALLPlayCharacter::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    AdvanceRoll(DeltaSeconds);
    if (bQueued && GetCharacterMovement()->IsMovingOnGround()) ApplyDeferred();
    if (Phase == EPhase::Free) UpdateRecovery();
    else if (!Grip.IsValid() || (Phase == EPhase::Turn && !NextGrip.IsValid()) ||
        (Phase == EPhase::Mantle && !Landing.IsValid()))
    {
        Release();
    }
    else if (Phase != EPhase::Hang) AdvancePath(DeltaSeconds);
    UpdateCamera(DeltaSeconds);
    UpdateAnimation();
}

bool ALLPlayCharacter::FGrip::IsValid() const
{
    return Face.IsValid() && Top.IsValid() && Face->IsQueryCollisionEnabled() && Top->IsQueryCollisionEnabled()
        && Face->GetCollisionResponseToChannel(ECC_Pawn) == ECR_Block
        && Top->GetCollisionResponseToChannel(ECC_Pawn) == ECR_Block;
}

bool ALLPlayCharacter::Ray(const FVector& A, const FVector& B, FHitResult& Hit) const
{
    FCollisionQueryParams Query(SCENE_QUERY_STAT(StudioEdge), false, this);
    return GetWorld()->LineTraceSingleByChannel(Hit, A, B, ECC_Pawn, Query) && Hit.IsValidBlockingHit();
}

bool ALLPlayCharacter::IsClear(const FVector& P) const
{
    return !GetWorld()->OverlapBlockingTestByChannel(P, FQuat::Identity, ECC_Pawn,
        GetCapsuleComponent()->GetCollisionShape(), FCollisionQueryParams(SCENE_QUERY_STAT(StudioClear), false, this));
}

bool ALLPlayCharacter::MoveSwept(const FVector& Target)
{
    if (!IsClear(Target)) return false;
    FHitResult Hit;
    SetActorLocation(Target, true, &Hit);
    return GetActorLocation().Equals(Target, .25);
}

bool ALLPlayCharacter::Probe(const FVector& From, const FVector& In, double Reach,
    double MinZ, double MaxZ, FGrip& Result) const
{
    FVector A = From + In * Reach;
    A.Z = MaxZ;
    FHitResult Top, Face;
    if (!Ray(A, FVector(A.X, A.Y, MinZ), Top) || Top.ImpactNormal.Z < .95) return false;
    A.Z = Top.ImpactPoint.Z - 4.;
    if (!Ray(A - In * Reach, A, Face) || FMath::Abs(Face.ImpactNormal.Z) > .15) return false;
    const FVector Normal = Face.ImpactNormal.GetSafeNormal2D();
    if (FVector::DotProduct(Normal, In) > -.72) return false;
    // 在实际墙沿内侧再次取样，不能把墙后的另一块高台当成该墙的上沿。
    FVector Lip = Face.ImpactPoint - Normal * 3.;
    Lip.Z = Top.ImpactPoint.Z;
    if (!Ray(Lip + FVector(0, 0, 6), Lip - FVector(0, 0, 6), Top) || Top.ImpactNormal.Z < .95) return false;
    Result.Edge = Face.ImpactPoint;
    Result.Edge.Z = Top.ImpactPoint.Z;
    Result.Out = Normal;
    Result.Face = Face.GetComponent();
    Result.Top = Top.GetComponent();
    return Result.IsValid();
}

void ALLPlayCharacter::TryCatch(const FVector& Forward)
{
    const FVector Here = GetActorLocation();
    const double FeetZ = Here.Z - LLTraversal::Half;
    FGrip Found;
    if (!Probe(Here, Forward, LLTraversal::Radius + 23., FeetZ + 58., FeetZ + Running.Reach, Found)) return;
    FVector Target = Found.Edge + Found.Out * LLTraversal::Gap;
    Target.Z = FMath::Max(Here.Z, Found.Edge.Z - 78.);
    if (!MoveSwept(Target)) return;
    StopJumping();
    ConsumeMovementInputVector();
    GetCharacterMovement()->StopMovementImmediately();
    GetCharacterMovement()->SetMovementMode(MOVE_None);
    Grip = Found;
    GripDistance=PreviousDistance=HandShift=0.;
    SetActorRotation((-Found.Out).Rotation());
    bHighMantle = Found.Edge.Z - FeetZ > 137.;
    Phase = EPhase::Hang;
    HintUntil = 0.;
    ClimbTime = GetWorld()->GetTimeSeconds() + .45;
    if (!Running.bHang || !Requested.bHang)
    {
        // 仅翻越时禁止在墙面进入长期悬挂。落脚检查失败便回落。
        TryMantle();
        if (Phase!=EPhase::Mantle)
        {
            const auto Reason=Notice;
            Release();
            if (!Reason.IsEmpty()) ShowHint(*Reason);
        }
    }
}

void ALLPlayCharacter::Release()
{
    Phase = EPhase::Free;
    GetCharacterMovement()->SetMovementMode(MOVE_Falling);
    GetCharacterMovement()->Velocity = Grip.Out * 90. - FVector(0, 0, 75);
    RegrabTime = GetWorld()->GetTimeSeconds() + .6;
    Path.Reset();
    HintUntil = 0.;
}

void ALLPlayCharacter::Shimmy(double Distance)
{
    using namespace LLTraversal;
    const FVector Here = GetActorLocation();
    const FVector Along = FVector::CrossProduct(Grip.Out, FVector::UpVector) * FMath::Sign(Distance);
    const double Step = FMath::Abs(Distance);
    const double Z = Grip.Edge.Z;
    FGrip Found;
    // 先探内角，胶囊距侧墙还有一个半径时就要换面。
    const bool bInside = Probe(Here, Along, Gap + Step + 1., Z - 5., Z + 5., Found);
    if (!bInside)
    {
        const FVector Next = Here + Along * Step;
        // 大帧间隔时仍按两厘米检查连续性，避免单帧跳过窄缝。
        for(double L=2.;L<Step;L+=2.)
        {
            FGrip Mid,End;
            if(!Probe(Here+Along*L,-Grip.Out,Gap+9.,Z-5.,Z+5.,Mid) &&
                Probe(Next,-Grip.Out,Gap+9.,Z-5.,Z+5.,End))return;
        }
        if (Probe(Next, -Grip.Out, Gap + 9., Z - 5., Z + 5., Found))
        {
            if (FVector::DotProduct(Grip.Out, Found.Out) > .99 && MoveSwept(Next))
            {
                GripDistance+=FVector::DotProduct(Next-Here,GetActorRightVector());
                Grip = Found;
            }
            return;
        }
        // 同标高的下一段仍正对角色时，这里是断缝。禁止越过缝隙，亦不自动拐进缝内。
        FGrip Beyond;
        for (double Ahead:{12.,32.,55.,85.})
            if (Probe(Next+Along*Ahead,-Grip.Out,Gap+9.,Z-5.,Z+5.,Beyond) &&
                FVector::DotProduct(Beyond.Out,Grip.Out)>.98 &&
                FMath::Abs(FVector::DotProduct(Beyond.Edge-Grip.Edge,Grip.Out))<5.) return;
        // 到达外角后从新墙面外侧反探，只允许连续、同标高的相邻面。
        const FVector Outside = Grip.Edge - Grip.Out * 9. + Along * (Step + 10.);
        if (!Probe(Outside, -Along, Step + 17., Z - 5., Z + 5., Found)) return;
    }
    if (bInside ? !(Running.bInner && Requested.bInner) : !(Running.bOuter && Requested.bOuter)) return;
    if (FMath::Abs(FVector::DotProduct(Found.Out, Grip.Out)) > .1) return;
    const double Angle = FRotator::NormalizeAxis(Found.Out.Rotation().Yaw - Grip.Out.Rotation().Yaw);
    FVector End = Found.Edge + Found.Out * Gap;
    End.Z = Here.Z;
    Path.Reset();
    Path.Add(Here);
    if (bInside) Path.Add(End);
    else
    {
        const double Offset = FVector::DotProduct(Found.Edge - Grip.Edge, Found.Out)
            / FVector::DotProduct(Along, Found.Out);
        if (Offset < -2. || Offset > Step + 1.) return;
        FVector Pivot = Grip.Edge + Along * Offset;
        Pivot.Z = Here.Z;
        for (int32 I = 0; I <= 10; ++I)
            Path.Add(Pivot + Grip.Out.RotateAngleAxis(Angle * I / 10., FVector::UpVector) * Gap);
        Path.Add(End);
    }
    NextGrip = Found;
    BeginPath(EPhase::Turn, bInside ? .28 : .48, Angle);
}

void ALLPlayCharacter::TryMantle()
{
    using namespace LLTraversal;
    const FVector Here = GetActorLocation();
    const FVector Center = Grip.Edge - Grip.Out * (Radius + 11.);
    const FVector Side = FVector::CrossProduct(Grip.Out, FVector::UpVector);
    ClimbTime = GetWorld()->GetTimeSeconds() + .35;
    // 需要站位中心、前脚和两侧都有支撑，避免站上薄板边或窄墙。
    FHitResult Top;
    for (const FVector& P : {Center - Grip.Out * 20., Center + Side * 21., Center - Side * 21., Center})
    {
        if (!Ray(P + FVector(0, 0, 6), P - FVector(0, 0, 6), Top) ||
            !GetCharacterMovement()->IsWalkable(Top))
        {
            ShowHint(TEXT("平台太窄　沿边移动寻找落脚点"));
            return;
        }
    }
    Landing = Top.GetComponent();
    const FVector Stand = Top.ImpactPoint + FVector(0, 0, Half + 3.);
    const FVector Lift(Here.X, Here.Y, Stand.Z + 2.);
    Path.Reset();
    Path.Add(Here);
    Path.Add(Lift);
    Path.Add(Stand);
    if (!BeginPath(EPhase::Mantle, bHighMantle ? .98 : .62)) ShowHint(TEXT("上方或落点受阻　沿边移动或松手"));
}

bool ALLPlayCharacter::BeginPath(EPhase Kind, double Duration, double Yaw)
{
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(StudioTraverse), false, this);
    for (int32 I = 1; I < Path.Num(); ++I)
    {
        if (!IsClear(Path[I]) || GetWorld()->SweepTestByChannel(Path[I - 1], Path[I], FQuat::Identity,
            ECC_Pawn, GetCapsuleComponent()->GetCollisionShape(), Query)) return false;
    }
    Phase = Kind;
    PathTime = 0.;
    PathDuration = Duration;
    TurnYaw = Yaw;
    HintUntil = 0.;
    return true;
}

void ALLPlayCharacter::AdvancePath(double Dt)
{
    const double Last = LLTraversal::Ease(PathTime / PathDuration);
    PathTime = FMath::Min(PathTime + Dt, PathDuration);
    const double Alpha = LLTraversal::Ease(PathTime / PathDuration);
    const int32 Segments = Path.Num() - 1;
    // 低帧率下也必须经过每个折点，防止沿弦穿入转角或平台前沿。
    for (int32 Index = FMath::FloorToInt(Last * Segments); Index < Segments && Index < Alpha * Segments; ++Index)
    {
        const FVector P = FMath::Lerp(Path[Index], Path[Index + 1], FMath::Min(1., Alpha * Segments - Index));
        if (!MoveSwept(P))
        {
            Release();
            ShowHint(TEXT("路径受阻，已松手"));
            return;
        }
    }
    if (Controller && Phase == EPhase::Turn)
    {
        FRotator View = Controller->GetControlRotation();
        View.Yaw += TurnYaw * (Alpha - Last);
        Controller->SetControlRotation(View);
        AddActorWorldRotation(FRotator(0, TurnYaw * (Alpha - Last), 0));
    }
    if (PathTime < PathDuration) return;
    Path.Reset();
    if (Phase == EPhase::Turn)
    {
        Phase = EPhase::Hang;
        Grip = NextGrip;
        ClimbTime = GetWorld()->GetTimeSeconds() + .25;
    }
    else
    {
        Phase = EPhase::Free;
        GetCharacterMovement()->SetMovementMode(MOVE_Walking);
        RegrabTime = GetWorld()->GetTimeSeconds() + .2;
    }
}

void ALLPlayCharacter::ResetFallState(const FVector& Point)
{
    StopJumping();
    ConsumeMovementInputVector();
    GetCharacterMovement()->StopMovementImmediately();
    bWasFalling = bHardLand = false;
    FallTilt = 0.;
    DownSpeed = LandUntil = HintUntil = RegrabTime = 0.;
    JumpClip = NAME_None;
    RespawnPoint = Point;
    SafeSteps.Reset();
    NextCheckpoint = RecoverRetry = 0.;
}

void ALLPlayCharacter::RestartAt(const FVector& Point, const FRotator& Facing)
{
    if (!CanRestartRun()) return;
    ResetFallState(Point);
    StartPoint = Point;
    SetActorLocationAndRotation(Point, Facing, false, nullptr, ETeleportType::TeleportPhysics);
    if (GetCharacterMovement()->IsFalling()) GetCharacterMovement()->SetMovementMode(MOVE_Walking);
}

/** 仅有胶囊中心下方一根射线命中，仍可能整个人站在断口边。沿八个方向复核脚下支撑。 */
bool ALLPlayCharacter::CheckRecoveryFloor(const FVector& Point, FVector& Safe) const
{
    const auto* Move = GetCharacterMovement();
    FHitResult Floor;
    if (!Ray(Point, Point - FVector(0, 0, LLTraversal::Half + 32.), Floor) || !Move->IsWalkable(Floor)) return false;
    Safe = Floor.ImpactPoint + FVector(0, 0, LLTraversal::Half + 3.);
    if (!IsClear(Safe)) return false;
    const FVector Dz(0.,0.,Move->MaxStepHeight+1.);
    for (int32 I=0; I<8; ++I)
    {
        const FVector At = Floor.ImpactPoint + FVector(LLTraversal::Gap,0.,0.).RotateAngleAxis(I*45.,FVector::UpVector);
        FHitResult Side;
        if (!Ray(At+Dz,At-Dz,Side) || !Move->IsWalkable(Side)) return false;
    }
    return true;
}

void ALLPlayCharacter::UpdateRecovery()
{
    const FVector Here = GetActorLocation();
    const double Now = GetWorld()->GetTimeSeconds();
    if (GetCharacterMovement()->IsMovingOnGround())
    {
        if (Now < NextCheckpoint) return;
        NextCheckpoint = Now + .18;
        FVector Safe;
        if (!CheckRecoveryFloor(Here,Safe)) return;
        // 不越过刚跳完的断口或翻过的墙，避免从另一层的旧路点救回。
        if (FVector::Dist(Safe,RespawnPoint)>165. || FMath::Abs(Safe.Z-RespawnPoint.Z)>50.) SafeSteps.Reset();
        RespawnPoint = Safe;
        if (SafeSteps.IsEmpty() || FVector::Dist(Safe,SafeSteps.Last())>32.)
        {
            if (SafeSteps.Num()>=12) SafeSteps.RemoveAt(0);
            SafeSteps.Add(Safe);
        }
        return;
    }
    if (Here.Z > RespawnPoint.Z - 1400. || Now < RecoverRetry) return;
    RecoverRetry = Now + .2;
    auto ReturnTo = [this](FVector Point)
    {
        FVector Safe;
        if (!CheckRecoveryFloor(Point,Safe)) return false;
        ResetFallState(Safe);
        SetActorLocation(Safe,false,nullptr,ETeleportType::TeleportPhysics);
        GetCharacterMovement()->SetMovementMode(MOVE_Walking);
        ++RecoveryCount;
        ShowHint(TEXT("已返回安全站位    T 重跑本段"));
        return true;
    };
    // 优先留出重新助跑的空间。只选已站稳过的点，不盲目沿相机方向后退。
    for (int32 I=SafeSteps.Num()-1; I>=0; --I)
    {
        const FVector Candidate=SafeSteps[I];
        const double Distance=FVector::Dist2D(RespawnPoint,Candidate);
        if (Distance>=185. && Distance<=360. && FMath::Abs(Candidate.Z-RespawnPoint.Z)<=50. && ReturnTo(Candidate)) return;
    }
    for (const FVector& Origin : {RespawnPoint,StartPoint})
        for (int32 I=0; I<=8; ++I)
        {
            FVector P=Origin;
            if (I) P+=FVector(120,0,0).RotateAngleAxis(45.*I,FVector::UpVector);
            if (ReturnTo(P)) return;
        }
}
