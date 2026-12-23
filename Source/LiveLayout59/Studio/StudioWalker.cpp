#include "Studio/StudioWalker.h"

#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/Controller.h"

namespace StudioWalk
{
    constexpr double Radius = 34.;
    constexpr double Half = 88.;
    constexpr double Gap = Radius + 6.;
    constexpr double Reach = 206.;
    constexpr double Speed = 132.;

    double Ease(double T)
    {
        T = FMath::Clamp(T, 0., 1.);
        return T * T * (3. - 2. * T);
    }
}

AStudioWalker::AStudioWalker()
{
    PrimaryActorTick.bCanEverTick = true;
    GetCapsuleComponent()->InitCapsuleSize(StudioWalk::Radius, StudioWalk::Half);
    BaseEyeHeight = 66.f;
    bUseControllerRotationYaw = true;
    auto* Eye = CreateDefaultSubobject<UCameraComponent>(TEXT("FirstPersonCamera"));
    Eye->SetupAttachment(GetCapsuleComponent());
    Eye->SetRelativeLocation(FVector(0, 0, BaseEyeHeight));
    Eye->bUsePawnControlRotation = true;
    Eye->FieldOfView = 90.f;
    auto* Move = GetCharacterMovement();
    Move->bOrientRotationToMovement = false;
    Move->MaxWalkSpeed = 480.f;
    Move->MaxAcceleration = 2400.f;
    Move->BrakingDecelerationWalking = 2200.f;
    Move->MaxStepHeight = 42.f;
    Move->JumpZVelocity = 530.f;
    Move->GravityScale = 1.35f;
    Move->AirControl = .42f;
    JumpMaxCount = 1;
}

void AStudioWalker::BeginPlay()
{
    Super::BeginPlay();
    StartPoint = RespawnPoint = GetActorLocation();
}

void AStudioWalker::SetWalkingInput(bool bActive)
{
    bWalkingInput = bActive;
    if (!bActive)
    {
        ConsumeMovementInputVector();
        StopJumping();
        if (GetCharacterMovement()->IsMovingOnGround()) GetCharacterMovement()->StopMovementImmediately();
    }
}

bool AStudioWalker::IsTraversalBusy() const
{
    return Phase != EPhase::Free || GetCharacterMovement()->IsFalling();
}

bool AStudioWalker::UsesSupport(const UPrimitiveComponent* Component) const
{
    if (!Component) return false;
    if (GetMovementBase() == Component) return true;
    if (Phase == EPhase::Free) return false;
    if (Grip.Face.Get() == Component || Grip.Top.Get() == Component) return true;
    if (Phase == EPhase::Turn && (NextGrip.Face.Get() == Component || NextGrip.Top.Get() == Component)) return true;
    return Phase == EPhase::Mantle && Landing.Get() == Component;
}

FString AStudioWalker::GetTraversalState() const
{
    switch (Phase)
    {
    case EPhase::Hang: return TEXT("Hanging");
    case EPhase::Turn: return TEXT("Turning");
    case EPhase::Mantle: return TEXT("Mantling");
    default: return GetCharacterMovement()->IsFalling() ? TEXT("Falling") : TEXT("Grounded");
    }
}

void AStudioWalker::ShowHint(const TCHAR* Text)
{
    Notice = Text;
    HintUntil = GetWorld()->GetTimeSeconds() + 1.4;
}

FString AStudioWalker::TraversalHint() const
{
    if (GetWorld() && GetWorld()->GetTimeSeconds() < HintUntil) return Notice;
    switch (Phase)
    {
    case EPhase::Hang: return TEXT("挂边　A / D 横移转角　W / 空格 翻上　S / Ctrl 松手");
    case EPhase::Turn: return TEXT("沿边转角　S / Ctrl 松手");
    case EPhase::Mantle: return TEXT("翻上平台");
    default: return GetCharacterMovement()->IsFalling() ? TEXT("空中　按住 W 抓边") : TEXT("WASD 移动　空格 跳跃　按住 W 抓边");
    }
}

void AStudioWalker::Drive(float Forward, float Right, bool bPressJump, bool bDrop)
{
    if (!bWalkingInput || !Controller || !GetWorld()) return;
    const double Now = GetWorld()->GetTimeSeconds();
    if (Phase != EPhase::Free)
    {
        if (bDrop || Forward < -.35f)
        {
            if (Phase != EPhase::Mantle) Release();
            return;
        }
        if (Phase != EPhase::Hang) return;
        if (bPressJump) TryMantle();
        else if (FMath::Abs(Right) > .1f)
        {
            ClimbTime = Now + .25;
            Shimmy(Right * StudioWalk::Speed * FMath::Min(.06f, GetWorld()->GetDeltaSeconds()));
        }
        else if (Forward > .35f && Now >= ClimbTime) TryMantle();
        return;
    }

    const FVector Ahead = FRotator(0, Controller->GetControlRotation().Yaw, 0).Vector();
    const FVector Side = FVector::CrossProduct(FVector::UpVector, Ahead);
    auto* Move = GetCharacterMovement();
    if (bPressJump && Move->IsMovingOnGround()) Jump();
    else if (!bDrop && Forward > .35f && Now >= RegrabTime && Move->Velocity.Z < 100.)
    {
        TryCatch(Ahead);
        if (Phase != EPhase::Free) return;
    }
    AddMovementInput((Ahead * Forward + Side * Right).GetClampedToMaxSize(1.), 1.f);
}

void AStudioWalker::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if (Phase == EPhase::Free)
    {
        UpdateRecovery();
        return;
    }
    if (!Grip.IsValid() || (Phase == EPhase::Turn && !NextGrip.IsValid()) ||
        (Phase == EPhase::Mantle && !Landing.IsValid()))
    {
        Release();
        return;
    }
    if (Phase != EPhase::Hang) AdvancePath(DeltaSeconds);
}

bool AStudioWalker::FGrip::IsValid() const
{
    return Face.IsValid() && Top.IsValid() && Face->IsQueryCollisionEnabled() && Top->IsQueryCollisionEnabled()
        && Face->GetCollisionResponseToChannel(ECC_Pawn) == ECR_Block
        && Top->GetCollisionResponseToChannel(ECC_Pawn) == ECR_Block;
}

bool AStudioWalker::Ray(const FVector& A, const FVector& B, FHitResult& Hit) const
{
    FCollisionQueryParams Query(SCENE_QUERY_STAT(StudioEdge), false, this);
    return GetWorld()->LineTraceSingleByChannel(Hit, A, B, ECC_Pawn, Query) && Hit.IsValidBlockingHit();
}

bool AStudioWalker::IsClear(const FVector& P) const
{
    return !GetWorld()->OverlapBlockingTestByChannel(P, FQuat::Identity, ECC_Pawn,
        GetCapsuleComponent()->GetCollisionShape(), FCollisionQueryParams(SCENE_QUERY_STAT(StudioClear), false, this));
}

bool AStudioWalker::MoveSwept(const FVector& Target)
{
    if (!IsClear(Target)) return false;
    FHitResult Hit;
    SetActorLocation(Target, true, &Hit);
    return GetActorLocation().Equals(Target, .25);
}

bool AStudioWalker::Probe(const FVector& From, const FVector& In, double Reach,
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

void AStudioWalker::TryCatch(const FVector& Forward)
{
    const FVector Here = GetActorLocation();
    const double FeetZ = Here.Z - StudioWalk::Half;
    FGrip Found;
    if (!Probe(Here, Forward, StudioWalk::Radius + 23., FeetZ + 58., FeetZ + StudioWalk::Reach, Found)) return;
    FVector Target = Found.Edge + Found.Out * StudioWalk::Gap;
    Target.Z = FMath::Max(Here.Z, Found.Edge.Z - 78.);
    if (!MoveSwept(Target)) return;
    StopJumping();
    ConsumeMovementInputVector();
    GetCharacterMovement()->StopMovementImmediately();
    GetCharacterMovement()->SetMovementMode(MOVE_None);
    Grip = Found;
    Phase = EPhase::Hang;
    HintUntil = 0.;
    ClimbTime = GetWorld()->GetTimeSeconds() + .45;
}

void AStudioWalker::Release()
{
    Phase = EPhase::Free;
    GetCharacterMovement()->SetMovementMode(MOVE_Falling);
    GetCharacterMovement()->Velocity = Grip.Out * 90. - FVector(0, 0, 75);
    RegrabTime = GetWorld()->GetTimeSeconds() + .6;
    Path.Reset();
    HintUntil = 0.;
}

void AStudioWalker::Shimmy(double Distance)
{
    using namespace StudioWalk;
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
        if (Probe(Next, -Grip.Out, Gap + 9., Z - 5., Z + 5., Found))
        {
            if (FVector::DotProduct(Grip.Out, Found.Out) > .99 && MoveSwept(Next)) Grip = Found;
            return;
        }
        // 到达外角后从新墙面外侧反探，只允许连续、同标高的相邻面。
        const FVector Outside = Grip.Edge - Grip.Out * 9. + Along * (Step + 10.);
        if (!Probe(Outside, -Along, Step + 17., Z - 5., Z + 5., Found)) return;
    }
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

void AStudioWalker::TryMantle()
{
    using namespace StudioWalk;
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
    if (!BeginPath(EPhase::Mantle, .62)) ShowHint(TEXT("上方或落点受阻　沿边移动或松手"));
}

bool AStudioWalker::BeginPath(EPhase Kind, double Duration, double Yaw)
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

void AStudioWalker::AdvancePath(double Dt)
{
    const double Last = StudioWalk::Ease(PathTime / PathDuration);
    PathTime = FMath::Min(PathTime + Dt, PathDuration);
    const double Alpha = StudioWalk::Ease(PathTime / PathDuration);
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

void AStudioWalker::UpdateRecovery()
{
    const FVector Here = GetActorLocation();
    const double Now = GetWorld()->GetTimeSeconds();
    const auto Ground = [this](const FVector& P, FVector& Safe)
    {
        FHitResult Floor;
        if (!Ray(P, P - FVector(0, 0, StudioWalk::Half + 32.), Floor)
            || !GetCharacterMovement()->IsWalkable(Floor)) return false;
        Safe = Floor.ImpactPoint + FVector(0, 0, StudioWalk::Half + 3.);
        return IsClear(Safe);
    };
    if (GetCharacterMovement()->IsMovingOnGround())
    {
        if (Now >= NextCheckpoint)
        {
            NextCheckpoint = Now + .18;
            FVector Safe;
            if (Ground(Here, Safe)) RespawnPoint = Safe;
        }
        return;
    }
    if (Here.Z > -650. && Here.Z > RespawnPoint.Z - 1400.) return;
    FVector Safe;
    for (const FVector& Origin : {RespawnPoint, StartPoint, FVector(0, 0, StudioWalk::Half + 3.)})
    {
        for (int32 I = 0; I <= 8; ++I)
        {
            FVector P = Origin;
            if (I) P += FVector(120, 0, 0).RotateAngleAxis(45. * I, FVector::UpVector);
            if (!Ground(P, Safe)) continue;
            GetCharacterMovement()->StopMovementImmediately();
            SetActorLocation(Safe, false, nullptr, ETeleportType::TeleportPhysics);
            GetCharacterMovement()->SetMovementMode(MOVE_Walking);
            RespawnPoint = Safe;
            ShowHint(TEXT("已返回安全站位"));
            return;
        }
    }
}
