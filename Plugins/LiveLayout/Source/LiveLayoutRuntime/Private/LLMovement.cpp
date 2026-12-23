#include "LLPlayCharacter.h"
#include "Camera/CameraComponent.h"
#include "Engine/World.h"
#include "GameFramework/Controller.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/SpringArmComponent.h"

FString ALLPlayCharacter::RunnerLabel() const
{
    return HasALS()?TEXT("ALS 4 · AnimMan"):HasBody()?TEXT("白盒人偶"):TEXT("第一人称");
}

void ALLPlayCharacter::SetAbilities(bool bSprint, bool bJump, bool bClimb)
{
    auto P=Requested;
    P.bSprint=bSprint; P.bJump=bJump; P.bClimb=bClimb;
    ConfigureRun(P);
}

/** 切换偏好即刻封锁新动作入口。运动参数保留至安全落地，防止改变空中轨迹。 */
void ALLPlayCharacter::ConfigureRun(FLLProfile Profile)
{
    Requested=Profile.Effective();
    bQueued=Requested.Version()!=Running.Version();
    if (!IsTraversalBusy() && GetCharacterMovement()->IsMovingOnGround()) ApplyDeferred();
}

void ALLPlayCharacter::ApplyDeferred()
{
    if (!bQueued || IsTraversalBusy()) return;
    if (bIsCrouched && !Requested.bCrouch)
    {
        UnCrouch();
        return;
    }
    bQueued=false;
    Running=Requested;
    auto* Move=GetCharacterMovement();
    Move->JumpZVelocity=Running.JumpSpeed;
    Move->GravityScale=Running.GravityScale;
    Move->MaxWalkSpeed=Running.bRun?Running.RunSpeed:(Running.bWalk?Running.WalkSpeed:0.f);
    Move->MaxWalkSpeedCrouched=Running.WalkSpeed*.76f;
}

void ALLPlayCharacter::ConfigureCamera(FLLCamera Preferences)
{
    Preferences.Sanitize();
    CameraSetup=Preferences;
    bFirstPerson=CameraSetup.bFirst || !HasBody();
    if (!HasBody()) CameraSetup.bFirst=true;
    Eye->SetFieldOfView(CameraSetup.Fov);
}

void ALLPlayCharacter::ToggleCrouch()
{
    if (bIsCrouched) { UnCrouch(); return; }
    if (!bWalkingInput || !Running.bCrouch || !Requested.bCrouch || IsTraversalBusy()) return;
    Crouch();
}

/** 保留碰撞和地面约束，使用移动组件前进，翻滚动画不叠加根运动。 */
bool ALLPlayCharacter::StartRoll()
{
    if (!bWalkingInput || !Controller || !Running.bRoll || !Requested.bRoll || IsTraversalBusy() ||
        bIsCrouched || !GetCharacterMovement()->IsMovingOnGround()) return false;
    RollDirection=GetVelocity().GetSafeNormal2D();
    if (RollDirection.IsNearlyZero()) RollDirection=FRotator(0.,Controller->GetControlRotation().Yaw,0.).Vector();
    RollLeft=.72;
    StopJumping();
    Crouch();
    return true;
}

void ALLPlayCharacter::AdvanceRoll(double Dt)
{
    if (RollLeft<=0.) return;
    auto* Move=GetCharacterMovement();
    RollLeft=Move->IsMovingOnGround()?FMath::Max(0.,RollLeft-Dt):0.;
    if (RollLeft>0.)
    {
        Move->MaxWalkSpeedCrouched=Move->MaxWalkSpeed=FMath::Min(490.f,Running.RunSpeed*1.25f);
        AddMovementInput(RollDirection);
    }
    else
    {
        UnCrouch();
        Move->MaxWalkSpeedCrouched=Running.WalkSpeed*.76f;
        Move->MaxWalkSpeed=Running.bRun?Running.RunSpeed:(Running.bWalk?Running.WalkSpeed:0.f);
    }
}
