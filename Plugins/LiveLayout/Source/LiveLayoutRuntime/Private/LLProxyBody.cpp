#include "LLPlayCharacter.h"
#include "LLRunnerAnim.h"
#include "Components/CapsuleComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Materials/MaterialInstanceDynamic.h"

namespace LLProxy
{
    enum Part { Chest, Belt, Head, Visor, LeftArm, LeftForearm, LeftHand, LeftThigh, LeftCalf, LeftFoot,
                RightArm, RightForearm, RightHand, RightThigh, RightCalf, RightFoot, Count };

    // 以两段等长的杆件求肘膝。接近伸直时限制根号，避免同点或超出臂展产生无效变换。
    FVector Joint(FVector A,FVector B,FVector Bend,double Length)
    {
        const FVector Axis=(B-A).GetSafeNormal();
        const FVector Pole=FVector::VectorPlaneProject(Bend,Axis).GetSafeNormal();
        return (A+B)*.5+Pole*FMath::Sqrt(FMath::Max(0.,Length*Length-(B-A).SizeSquared()*.25));
    }
}

void ALLPlayCharacter::CreateProxyBody()
{
    using namespace LLProxy;
    auto* Round=LoadObject<UStaticMesh>(nullptr,TEXT("/Engine/BasicShapes/Sphere.Sphere"));
    auto* Box=LoadObject<UStaticMesh>(nullptr,TEXT("/Engine/BasicShapes/Cube.Cube"));
    if (!Round || !Box) return;
    auto* Base=LoadObject<UMaterialInterface>(nullptr,TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
    const FLinearColor Colors[]={{.035f,.07f,.105f},{.92f,.28f,.045f},{.68f,.78f,.83f}};
    UMaterialInstanceDynamic* Surface[3]={};
    if (Base) for (int32 I=0; I<3; ++I)
    {
        Surface[I]=UMaterialInstanceDynamic::Create(Base,this);
        Surface[I]->SetVectorParameterValue(TEXT("Color"),Colors[I]);
    }
    for (int32 I=0; I<Count; ++I)
    {
        auto* PartMesh=NewObject<UStaticMeshComponent>(this,NAME_None,RF_Transient);
        PartMesh->SetupAttachment(GetCapsuleComponent());
        PartMesh->SetMobility(EComponentMobility::Movable);
        PartMesh->SetCanEverAffectNavigation(false);
        PartMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        PartMesh->SetGenerateOverlapEvents(false);
        PartMesh->SetStaticMesh((I==Visor || I==LeftFoot || I==RightFoot)?Box:Round);
        const int32 Color=(I==Chest || I==LeftHand || I==RightHand)?1:
            (I==Head || I==LeftForearm || I==RightForearm || I==LeftCalf || I==RightCalf)?2:0;
        if (Surface[Color]) PartMesh->SetMaterial(0,Surface[Color]);
        PartMesh->SetCastHiddenShadow(true);
        PartMesh->RegisterComponent();
        ProxyParts.Add(PartMesh);
    }
}

void ALLPlayCharacter::PoseProxyBody()
{
    using namespace LLProxy;
    if (ProxyParts.Num()!=Count) return;
    const double Half=GetCapsuleComponent()->GetUnscaledCapsuleHalfHeight();
    const double Speed=GetVelocity().Size2D();
    const double Gait=FMath::Clamp(Speed/390.,0.,1.);
    const bool Air=GetCharacterMovement()->IsFalling();
    const bool Ledge=Phase!=EPhase::Free;
    const bool Low=bIsCrouched || IsRolling();
    const double Run=Air || Ledge?0.:Gait;
    StridePhase=FMath::Fmod(StridePhase+GetWorld()->GetDeltaSeconds()*Speed*(Low?.047:.028),2.*PI);
    const double Lift=FMath::Abs(FMath::Sin(StridePhase))*Run;
    const double Crouch=Low?1.:0.;
    const FVector Pelvis(0,0,85.-Half-35.*Crouch+Lift*3.);
    const FVector Neck=Pelvis+FVector(5.*Run+31.*Crouch,0,54.-20.*Crouch);
    const FQuat Roll=IsRolling()?FQuat(FVector::RightVector,2.*PI*RollLeft/.72):FQuat::Identity;
    const auto Place=[&](int32 Index,FVector Center,FVector Size,FQuat Orientation=FQuat::Identity)
    {
        ProxyParts[Index]->SetRelativeTransform(FTransform(Roll*Orientation,Roll.RotateVector(Center),Size*.01));
    };
    const auto Bone=[&](int32 Index,FVector A,FVector B,double Width,double Depth)
    {
        Place(Index,(A+B)*.5,FVector(Depth,Width,FVector::Dist(A,B)+Depth*.63),FQuat::FindBetweenNormals(FVector::UpVector,(B-A).GetSafeNormal()));
    };
    Bone(Chest,Pelvis+FVector(0,0,6),Neck,37.,25.);
    Place(Belt,Pelvis,FVector(25,34,22));
    const FVector Face=Neck+FVector(1,0,18.-Crouch*5.);
    Place(Head,Face,FVector(23,22,29));
    Place(Visor,Face+FVector(9,0,2),FVector(7,19,7));
    FLLPoseInput Pose;
    if (Ledge) UpdateHands(Pose);
    const auto ToCapsule=[this](FVector Point){return GetMesh()->GetRelativeTransform().TransformPosition(Point);};
    for (int32 Side=0; Side<2; ++Side)
    {
        const int32 Arm=Side?RightArm:LeftArm;
        const double Sign=Side?1.:-1.;
        const double Swing=Sign*FMath::Sin(StridePhase)*Run;
        const double Step=FMath::Max(0.,Sign*FMath::Cos(StridePhase))*Run;
        const FVector Hip=Pelvis+FVector(0,Sign*10.,0);
        FVector Ankle(33.*Swing-10.*Crouch,Sign*11.,9.-Half+Step*20.);
        if (Air) Ankle+=FVector(Sign*24.,0,Sign>0.?28.:11.);
        if (Ledge && Pose.Braced[Side]>0.)
            Ankle=FMath::Lerp(Ankle,ToCapsule(Pose.Feet[Side]),double(Pose.Support));
        const FVector Knee=Joint(Hip,Ankle,FVector::ForwardVector,40.);
        Bone(Arm+3,Hip,Knee,17.,18.);
        Bone(Arm+4,Knee,Ankle,13.,14.);
        Place(Arm+5,Ankle+FVector(5,0,-3),FVector(24,13,11));
        const FVector Shoulder=Neck+FVector(0,Sign*19.,-6);
        FVector Hand=Shoulder+FVector(11.-Swing*39.,Sign*7.,-54.+Gait*19.+Crouch*21.);
        if (Air) Hand+=FVector(-Sign*19.,Sign*22.,19.);
        if (Ledge) Hand=FMath::Lerp(Hand,ToCapsule(Pose.Hands[Side]),double(Pose.Support));
        const FVector Elbow=Joint(Shoulder,Hand,FVector(-1,Sign*.4,-.65),32.);
        Bone(Arm,Shoulder,Elbow,13.,14.);
        Bone(Arm+1,Elbow,Hand,12.,12.);
        Place(Arm+2,Hand,FVector(12,11,14));
    }
}
