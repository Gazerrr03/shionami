#include "CityLiftComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/CapsuleComponent.h"
#include "GameFramework/Character.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "Engine/GameViewportClient.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "Materials/MaterialInterface.h"
#include "InputCoreTypes.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/Text/STextBlock.h"

UCityLiftComponent::UCityLiftComponent()
{
    PrimaryComponentTick.bCanEverTick=true;
    PrimaryComponentTick.TickGroup=TG_PrePhysics;
    SetMobility(EComponentMobility::Movable);
}

UCityLiftComponent* UCityLiftComponent::InstallLift(UStaticMeshComponent* Anchor, FVector Origin, double Heading,
    const TArray<int32>& Floors, const TArray<double>& Levels,
    const TMap<FString, UMaterialInterface*>& Finishes)
{
    if (!IsValid(Anchor) || !IsValid(Anchor->GetOwner()) || !Anchor->IsRegistered()
        || !Anchor->GetWorld()->IsGameWorld() || Origin.ContainsNaN() || !FMath::IsFinite(Heading)
        || Floors.Num()<2 || Floors.Num()>128 || Levels.Num()!=Floors.Num()) return nullptr;
    for (int32 I=0; I<Floors.Num(); ++I)
    {
        if (Floors[I]<1 || !FMath::IsFinite(Levels[I]) || FMath::Abs(Levels[I])>100000
            || (I && (Floors[I]<=Floors[I-1] || Levels[I]-Levels[I-1]<232))) return nullptr;
    }
    for (const TCHAR* Role : {TEXT("frame"),TEXT("door"),TEXT("trim"),TEXT("floor"),TEXT("light")})
        if (!IsValid(Finishes.FindRef(Role))) return nullptr;
    AActor* Owner=Anchor->GetOwner();
    auto* Lift=NewObject<UCityLiftComponent>(Owner,NAME_None,RF_Transient);
    Lift->Numbers=Floors;
    Lift->Heights=Levels;
    Lift->SetupAttachment(Anchor);
    Lift->SetAbsolute(false,false,true);
    Lift->SetRelativeLocation(Anchor->GetComponentTransform().InverseTransformPosition(Origin));
    Lift->SetRelativeRotation(FRotator(0,Heading-Anchor->GetComponentRotation().Yaw,0));
    Lift->RegisterComponent();
    if (Lift->IsRegistered() && Lift->Build(Finishes)) return Lift;
    Lift->DestroyComponent();
    return nullptr;
}

bool UCityLiftComponent::Build(const TMap<FString, UMaterialInterface*>& Finishes)
{
    UStaticMesh* Cube=LoadObject<UStaticMesh>(nullptr,TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (!Cube) return false;
    Cabin=NewObject<USceneComponent>(GetOwner(),NAME_None,RF_Transient);
    Pieces.Add(Cabin);
    Cabin->SetupAttachment(this);
    Cabin->SetMobility(EComponentMobility::Movable);
    Cabin->SetRelativeLocation(FVector(0,0,Heights[0]));
    Cabin->RegisterComponent();
    auto Block=[&](USceneComponent* Parent,const TCHAR* Role,FVector P,FVector Size,bool bSolid=true)
    {
        auto* M=NewObject<UStaticMeshComponent>(GetOwner(),NAME_None,RF_Transient);
        Pieces.Add(M);
        M->ComponentTags.Add(TEXT("LiveLayoutCityLift"));
        M->SetStaticMesh(Cube);
        M->SetMaterial(0,Finishes.FindChecked(Role));
        M->SetMobility(EComponentMobility::Movable);
        M->SetupAttachment(Parent);
        M->SetRelativeLocation(P);
        M->SetRelativeScale3D(Size/100);
        M->SetGenerateOverlapEvents(false);
        M->SetCollisionProfileName(bSolid?TEXT("BlockAllDynamic"):TEXT("NoCollision"));
        M->SetCanEverAffectNavigation(false);
        M->RegisterComponent();
        return M;
    };
    Deck=Block(Cabin,TEXT("floor"),FVector(0,0,-3),FVector(238,240,6));
    Deck->ComponentTags.Add(TEXT("LiveLayoutLiftDeck"));
    Block(Cabin,TEXT("frame"),FVector(0,116,110),FVector(238,6,220));
    Block(Cabin,TEXT("frame"),FVector(0,0,222),FVector(238,238,4));
    Block(Cabin,TEXT("light"),FVector(0,0,219),FVector(136,152,1),false);
    Block(Cabin,TEXT("trim"),FVector(0,112,91),FVector(223,2,7),false);
    for (int32 Side : {-1,1})
    {
        Block(Cabin,TEXT("trim"),FVector(104*Side,112,110),FVector(4,1,215),false);
        Block(Cabin,TEXT("light"),FVector(100*Side,112,110),FVector(2,1,215),false);
        Block(Cabin,TEXT("frame"),FVector(56*Side,112,8),FVector(112,1,12),false);
        Block(Cabin,TEXT("door"),FVector(116*Side,0,110),FVector(6,226,220));
        Block(Cabin,TEXT("trim"),FVector(112*Side,0,91),FVector(2,212,7),false);
        Block(Cabin,TEXT("frame"),FVector(94.5*Side,-109,110),FVector(48,4,220));
        Block(Cabin,TEXT("light"),FVector(72*Side,-106,110),FVector(2,1,205),false);
    }
    // 第 0 对为轿门，后续每站一对层门。门页收拢在井壁内，不侵入相邻房间。
    for (int32 Pair=0; Pair<=Heights.Num(); ++Pair)
    {
        for (int32 Side : {-1,1})
        {
            auto* Door=Block(Pair ? static_cast<USceneComponent*>(this) : Cabin.Get(),
                Pair ? TEXT("door") : TEXT("frame"),
                FVector(35*Side,(Pair?-125:-115)+Side*.12,107.5+(Pair?Heights[Pair-1]:0)),FVector(70.16,6,215));
            Door->ComponentTags.Add(Pair?TEXT("LiveLayoutLiftLanding"):TEXT("LiveLayoutLiftCarDoor"));
            Doors.Add(Door);
        }
    }
    for (const auto& P : Pieces) if (!P->IsRegistered()) return false;
    return true;
}

void UCityLiftComponent::UpdateDoors()
{
    // 仅联动轿门与对站层门。材质使用世界坐标投射，收合不会挤压纹理。
    for (int32 I : {0,2+2*Current})
    {
        for (int32 J=0;J<2;++J)
        {
            auto* Door=Doors[I+J].Get();
            FTransform T=Door->GetRelativeTransform();
            FVector Pos=T.GetLocation();
            Pos.X=(J?1:-1)*(35+58*Openness);
            T.SetLocation(Pos);
            // 闭合时两扇门搭接 1.6 mm，错开前后表面，消除旋转后共边射线漏检。
            T.SetScale3D(FVector(.7016-.2416*Openness,.06,2.15));
            Door->SetRelativeTransform(T);
        }
    }
}

int32 UCityLiftComponent::Nearby(const ACharacter* Rider, bool& bInside, double& Distance) const
{
    bInside=false;
    if (!IsValid(Rider) || !Rider->GetCapsuleComponent() || !IsValid(Cabin)) return INDEX_NONE;
    FVector P=GetComponentTransform().InverseTransformPosition(Rider->GetActorLocation());
    P.Z-=Rider->GetCapsuleComponent()->GetScaledCapsuleHalfHeight();
    if (FMath::Abs(P.X)>119 || P.Y>119 || P.Y< -310) return INDEX_NONE;
    Distance=P.X*P.X+FMath::Square(P.Y+120.);
    if (P.Y> -117 && FMath::Abs(P.Z-Cabin->GetRelativeLocation().Z)<40)
    {
        bInside=true;
        return Current;
    }
    if (P.Y<=-117)
        for (int32 I=0;I<Heights.Num();++I) if (FMath::Abs(P.Z-Heights[I])<40) return I;
    return INDEX_NONE;
}

bool UCityLiftComponent::Focused(const ACharacter* Rider, bool& bInside, int32& Station) const
{
    double Dist=0;
    Station=Nearby(Rider,bInside,Dist);
    if (Station<0) return false;
    TInlineComponentArray<UCityLiftComponent*> Lifts(GetOwner());
    for (auto* Other : Lifts)
    {
        bool In=false; double D=0;
        if (Other!=this && Other->Nearby(Rider,In,D)>=0 &&
            ((In && !bInside) || (In==bInside && (D<Dist || (D==Dist && Other->GetUniqueID()<GetUniqueID())))))
            return false;
    }
    return true;
}

bool UCityLiftComponent::Obstructed() const
{
    const FTransform& T=GetComponentTransform();
    FCollisionObjectQueryParams Pawns(ECC_Pawn);
    return GetWorld()->OverlapAnyTestByObjectType(T.TransformPosition(FVector(0,-120,Heights[Current]+107)),
        T.GetRotation(),Pawns,FCollisionShape::MakeBox(FVector(75,13,106)),FCollisionQueryParams::DefaultQueryParam);
}

bool UCityLiftComponent::InteractLift(ACharacter* Rider, int32 Direction)
{
    bool bIn=false; int32 At=INDEX_NONE;
    const auto* PC=GetWorld()->GetFirstPlayerController();
    if (!PC || !Rider || PC->GetPawn()!=Rider || bMoving || Direction < -1 || Direction>1 ||
        !Focused(Rider,bIn,At)) return false;
    if (Direction)
    {
        if (!bIn || Destination!=Current) return false;
        Selected=FMath::Clamp(Selected+Direction,0,Heights.Num()-1);
        return true;
    }
    if (Destination!=Current) return false;
    if (bIn) At=Selected;
    if (At!=Current && Obstructed()) return false;
    Destination=At;
    bOpening=At==Current;
    return true;
}

TArray<double> UCityLiftComponent::LiftState() const
{
    if (!IsValid(Cabin)) return {};
    return {bMoving?0.:double(Numbers[Current]),double(Numbers[Destination]),double(Numbers[Selected]),
            Cabin->GetRelativeLocation().Z,Openness};
}

FString UCityLiftComponent::LiftPrompt() const { return LastPrompt; }

void UCityLiftComponent::TickComponent(float Dt, ELevelTick TickType,FActorComponentTickFunction* TickFn)
{
    Super::TickComponent(Dt,TickType,TickFn);
    if (!IsValid(GetAttachParent()) || !IsValid(Cabin) || !IsValid(Deck))
    {
        DestroyComponent();
        return;
    }
    auto* PC=GetWorld()->GetFirstPlayerController();
    auto* Rider=PC?Cast<ACharacter>(PC->GetPawn()):nullptr;
    bool bIn=false;
    int32 At=INDEX_NONE;
    bool bFocus=Focused(Rider,bIn,At);
    if (bFocus && PC->IsLocalController() && !GetWorld()->IsPaused())
    {
        if (PC->WasInputKeyJustPressed(EKeys::Up)) InteractLift(Rider,1);
        if (PC->WasInputKeyJustPressed(EKeys::Down)) InteractLift(Rider,-1);
        if (PC->WasInputKeyJustPressed(EKeys::E)) InteractLift(Rider,0);
    }
    const double Step=FMath::Clamp(double(Dt),0.,.05);
    if (bMoving)
    {
        Travel+=Step;
        const double Alpha=FMath::Min(Travel/Duration,1.);
        const double H=FMath::Lerp(Heights[Current],Heights[Destination],Alpha*Alpha*(3.-2.*Alpha));
        Cabin->SetRelativeLocation(FVector(0,0,H));
        if (Alpha>=1.)
        {
            bMoving=false;
            Current=Selected=Destination;
            bOpening=true;
        }
    }
    else if (Destination!=Current)
    {
        if (Obstructed())
        {
            Destination=Current;
            bOpening=true;
        }
        else if (Openness>0)
        {
            Openness=FMath::Max(0.,Openness-Step*1.65);
            UpdateDoors();
        }
        else
        {
            // 角色站在独立可移动地板上，由 CharacterMovement 按移动基座带动。
            if (bIn && Rider->GetCharacterMovement()->IsMovingOnGround())
            {
                FMovementBaseInterfaceData BaseData(Deck.Get());
                Rider->SetBase(&BaseData);
            }
            Travel=0;
            Duration=FMath::Max(1.1,FMath::Abs(Heights[Destination]-Heights[Current])/230.);
            bMoving=true;
        }
    }
    else if (bOpening && Openness<1.)
    {
        Openness=FMath::Min(1.,Openness+Step*1.65);
        UpdateDoors();
    }
    if (!bFocus)
    {
        if (Overlay) Prompt({});
        return;
    }
    const TCHAR* Mode=Destination!=Current ? (bMoving?TEXT("运行中"):TEXT("正在关门")) :
        (bOpening && Openness<1.?TEXT("正在开门"):(bOpening?TEXT("已开门"):TEXT("待命")));
    if (Destination!=Current)
        Prompt(FString::Printf(TEXT("电梯  /  %s   →   %d 层"),Mode,Numbers[Destination]));
    else if (!bIn)
        Prompt(FString::Printf(TEXT("%d 层   /   电梯 %d 层     %s"),Numbers[At],Numbers[Current],
            Current==At && bOpening ? (Openness<1.?TEXT("正在开门"):TEXT("请进入轿厢")):TEXT("E   召梯")));
    else if (Obstructed())
        Prompt(TEXT("电梯  /  请离开门槛，向轿厢内移动"));
    else
        Prompt(FString::Printf(TEXT("%d 层   /   ↑ ↓  选层   %d 层     E   %s"),Numbers[Current],Numbers[Selected],
            Selected==Current ? TEXT("开门") : TEXT("确认")));
}

void UCityLiftComponent::Prompt(const FString& Message)
{
    if (Message==LastPrompt) return;
    if (Message.IsEmpty())
    {
        if (View.IsValid() && Overlay) View->RemoveViewportWidgetContent(Overlay.ToSharedRef());
        Caption.Reset();
        Overlay.Reset();
        View.Reset();
        LastPrompt.Reset();
        return;
    }
    if (!Overlay)
    {
        auto* Viewport=GetWorld()->GetGameViewport();
        if (!Viewport) return;
        View=Viewport;
        const auto* White=FCoreStyle::Get().GetBrush("WhiteBrush");
        Overlay=SNew(SBox).Visibility(EVisibility::HitTestInvisible)
            .HAlign(HAlign_Center).VAlign(VAlign_Bottom).Padding(FMargin(0,0,0,64))
            [
                SNew(SHorizontalBox)
                +SHorizontalBox::Slot().AutoWidth()
                [ SNew(SBox).WidthOverride(6)
                  [SNew(SBorder).BorderImage(White).BorderBackgroundColor(FLinearColor(1.f,.78f,.02f))] ]
                +SHorizontalBox::Slot().AutoWidth()
                [ SNew(SBorder).BorderImage(White).BorderBackgroundColor(FLinearColor(.009f,.011f,.014f,.94f))
                    .Padding(FMargin(20,11))
                    [ SAssignNew(Caption,STextBlock).ColorAndOpacity(FLinearColor::White)
                      .Font(FCoreStyle::GetDefaultFontStyle("Bold",16)) ] ]
            ];
        Viewport->AddViewportWidgetContent(Overlay.ToSharedRef(),15);
    }
    LastPrompt=Message;
    Caption->SetText(FText::FromString(Message));
}

void UCityLiftComponent::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
    Prompt({});
    Super::EndPlay(EndPlayReason);
}

void UCityLiftComponent::OnComponentDestroyed(bool bDestroyingHierarchy)
{
    Prompt({});
    if (!bDestroyingHierarchy)
        for (int32 I=Pieces.Num()-1;I>=0;--I) if (IsValid(Pieces[I])) Pieces[I]->DestroyComponent();
    Pieces.Reset();
    Super::OnComponentDestroyed(bDestroyingHierarchy);
}

int32 UCityLiftComponent::ClearLifts(AActor* Executor)
{
    if (!IsValid(Executor)) return 0;
    TInlineComponentArray<UCityLiftComponent*> Lifts(Executor);
    for (auto* Lift : Lifts) if (IsValid(Lift)) Lift->DestroyComponent();
    return Lifts.Num();
}

