#include "CityLiftWalkComponent.h"
#include "Components/CapsuleComponent.h"
#include "GameFramework/Character.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/DefaultPawn.h"
#include "GameFramework/PlayerController.h"
#include "Engine/GameViewportClient.h"
#include "Engine/World.h"
#include "InputCoreTypes.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Text/STextBlock.h"

UCityLiftWalkComponent::UCityLiftWalkComponent()
{
    PrimaryComponentTick.bCanEverTick=true;
    PrimaryComponentTick.TickGroup=TG_PrePhysics;
}

bool UCityLiftWalkComponent::EnableWalking(AActor* Executor)
{
    if (!IsValid(Executor) || !Executor->GetWorld() || Executor->GetWorld()->WorldType!=EWorldType::PIE ||
        !Executor->GetWorld()->GetMapName().EndsWith(TEXT("NewMap")) ||
        Executor->GetClass()->GetName()!=TEXT("BP_NewMapLayoutExecutor_C")) return false;
    if (Executor->FindComponentByClass<UCityLiftWalkComponent>()) return true;
    auto* Tool=NewObject<UCityLiftWalkComponent>(Executor,NAME_None,RF_Transient);
    Tool->RegisterComponent();
    return Tool->IsRegistered();
}

void UCityLiftWalkComponent::ClearWalking(AActor* Executor)
{
    if (!IsValid(Executor)) return;
    if (auto* Tool=Executor->FindComponentByClass<UCityLiftWalkComponent>()) Tool->DestroyComponent();
}

bool UCityLiftWalkComponent::ToggleWalking()
{
    if (Flight.IsValid()) return ReturnControl();
    auto* World=GetWorld();
    if (!World || World->WorldType!=EWorldType::PIE || World->IsPaused()) return false;
    auto* PC=World->GetFirstPlayerController();
    if (!PC || !PC->IsLocalController() || !PC->HasAuthority()) return false;
    auto* Old=Cast<ADefaultPawn>(PC->GetPawn());
    if (!Old || Old->GetClass()!=ADefaultPawn::StaticClass() || PC->GetViewTarget()!=Old) return false;
    FVector Eye;
    FRotator Look;
    PC->GetPlayerViewPoint(Eye,Look);
    FHitResult Hit;
    FCollisionQueryParams Query(SCENE_QUERY_STAT(LiveLayoutWalking),false,Old);
    const auto* CDO=GetDefault<ACharacter>();
    const double Half=CDO->GetCapsuleComponent()->GetScaledCapsuleHalfHeight();
    const double Radius=CDO->GetCapsuleComponent()->GetScaledCapsuleRadius();
    ErrorUntil=World->GetTimeSeconds()+3.;
    if (!World->LineTraceSingleByChannel(Hit,Eye,Eye-FVector(0,0,800),ECC_Pawn,Query)
        || Hit.bStartPenetrating || !CDO->GetCharacterMovement()->IsWalkable(Hit)) return false;
    // 落点必须容纳整根胶囊。禁止把角色挤出窗外或自动平移到相邻房间。
    const FVector Location=Hit.ImpactPoint+FVector(0,0,Half+3);
    if (World->OverlapBlockingTestByChannel(Location,FQuat::Identity,ECC_Pawn,
        FCollisionShape::MakeCapsule(Radius,Half),Query)) return false;
    bSavedCollision=Old->GetActorEnableCollision();
    bSavedHidden=Old->IsHidden();
    SavedRotation=PC->GetControlRotation();
    Local=PC;
    Flight=Old;
    Old->SetActorEnableCollision(false);
    Old->SetActorHiddenInGame(true);
    FActorSpawnParameters Params;
    Params.ObjectFlags|=RF_Transient;
    Params.SpawnCollisionHandlingOverride=ESpawnActorCollisionHandlingMethod::DontSpawnIfColliding;
    auto* Person=World->SpawnActor<ACharacter>(ACharacter::StaticClass(),Location,FRotator(0,Look.Yaw,0),Params);
    if (!Person) { ReturnControl(); return false; }
    Walker=Person;
    Person->GetCharacterMovement()->MaxWalkSpeed=275.f;
    Person->bUseControllerRotationYaw=true;
    PC->Possess(Person);
    if (PC->GetPawn()!=Person) { ReturnControl(); return false; }
    PC->SetControlRotation(FRotator(FMath::Clamp(Look.Pitch,-35.,35.),Look.Yaw,0));
    ErrorUntil=0;
    return true;
}

bool UCityLiftWalkComponent::ReturnControl()
{
    auto* PC=Local.Get();
    auto* Person=Walker.Get();
    auto* Old=Flight.Get();
    if (Old)
    {
        if (PC && (PC->GetPawn()==Person || !PC->GetPawn()) && !Old->GetController())
        {
            PC->Possess(Old);
            PC->SetControlRotation(SavedRotation);
        }
        Old->SetActorHiddenInGame(bSavedHidden);
        Old->SetActorEnableCollision(bSavedCollision);
    }
    if (Person && (!Person->GetController() || Person->GetController()==PC)) Person->Destroy();
    Walker.Reset();
    Local.Reset();
    Flight.Reset();
    return Old && PC && PC->GetPawn()==Old;
}

void UCityLiftWalkComponent::TickComponent(float Dt,ELevelTick TickType,FActorComponentTickFunction* TickFn)
{
    Super::TickComponent(Dt,TickType,TickFn);
    auto* PC=GetWorld()->GetFirstPlayerController();
    if (Local.IsValid() && (!Walker.IsValid() || !Flight.IsValid() || PC!=Local.Get() || PC->GetPawn()!=Walker.Get()))
        ReturnControl();
    if (!PC || !PC->IsLocalController() || !IsValid(PC->GetPawn()) ||
        (!Walker.IsValid() && (PC->GetPawn()->GetClass()!=ADefaultPawn::StaticClass() || PC->GetViewTarget()!=PC->GetPawn())))
    {
        Hint({});
        return;
    }
    if (PC->WasInputKeyJustPressed(EKeys::F6)) ToggleWalking();
    if (auto* Person=Walker.Get())
    {
        Hint(TEXT("步行  /  WASD 移动    鼠标观察    F6 返回飞行"));
        double X,Y;
        PC->GetInputMouseDelta(X,Y);
        if (X || Y)
        {
            FRotator R=PC->GetControlRotation().GetNormalized();
            R.Yaw+=X*.22;
            R.Pitch=FMath::Clamp(R.Pitch-Y*.22,-85.,85.);
            PC->SetControlRotation(R);
        }
        const FRotator Flat(0,PC->GetControlRotation().Yaw,0);
        const int32 F=int32(PC->IsInputKeyDown(EKeys::W))-int32(PC->IsInputKeyDown(EKeys::S));
        const int32 R=int32(PC->IsInputKeyDown(EKeys::D))-int32(PC->IsInputKeyDown(EKeys::A));
        Person->AddMovementInput(Flat.RotateVector(FVector(F,R,0)).GetSafeNormal());
    }
    else
    {
        Hint(GetWorld()->GetTimeSeconds()<ErrorUntil ?
            TEXT("F6  /  请移到空旷地面上方 8 m 以内") : TEXT("F6  /  从视点下方开始步行"));
    }
}

FString UCityLiftWalkComponent::WalkingPrompt() const { return LastHint; }

void UCityLiftWalkComponent::Hint(const FString& Message)
{
    if (Message==LastHint) return;
    if (Message.IsEmpty())
    {
        if (View.IsValid() && Overlay) View->RemoveViewportWidgetContent(Overlay.ToSharedRef());
        Caption.Reset();
        Overlay.Reset();
        View.Reset();
        LastHint.Reset();
        return;
    }
    if (!Overlay)
    {
        auto* V=GetWorld()->GetGameViewport();
        if (!V) return;
        View=V;
        Overlay=SNew(SBox).Visibility(EVisibility::HitTestInvisible)
            .HAlign(HAlign_Left).VAlign(VAlign_Top).Padding(FMargin(22,24,0,0))
            [ SNew(SBorder).BorderImage(FCoreStyle::Get().GetBrush("WhiteBrush"))
                .BorderBackgroundColor(FLinearColor(.009f,.011f,.014f,.90f)).Padding(FMargin(13,7))
                [ SAssignNew(Caption,STextBlock).ColorAndOpacity(FLinearColor(1.f,.84f,.08f))
                  .Font(FCoreStyle::GetDefaultFontStyle("Bold",13)) ] ];
        V->AddViewportWidgetContent(Overlay.ToSharedRef(),14);
    }
    LastHint=Message;
    Caption->SetText(FText::FromString(Message));
}

void UCityLiftWalkComponent::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
    Hint({});
    if (EndPlayReason==EEndPlayReason::Destroyed && !GetWorld()->bIsTearingDown) ReturnControl();
    Super::EndPlay(EndPlayReason);
}

void UCityLiftWalkComponent::OnComponentDestroyed(bool bDestroyingHierarchy)
{
    Hint({});
    if (!bDestroyingHierarchy && Local.IsValid()) ReturnControl();
    Super::OnComponentDestroyed(bDestroyingHierarchy);
}

