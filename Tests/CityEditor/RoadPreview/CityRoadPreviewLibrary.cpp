#include "LevelControl/CityRoadPreviewLibrary.h"

#include "Components/InstancedStaticMeshComponent.h"
#include "Components/DynamicMeshComponent.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "DynamicMesh/DynamicMeshAttributeSet.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"

/** 由局部直角三角形沿 Z 挤出；每个三角柱两面三边共八片，不读取外部资产。 */
static int32 MakeWedges(AActor* Host, UStaticMeshComponent* Anchor, const TArray<FTransform>& Instances,
                        FVector& Low, FVector& High)
{
    using namespace UE::Geometry;
    FDynamicMesh3 Mesh;
    Mesh.EnableAttributes();
    auto* Normals = Mesh.Attributes()->PrimaryNormals();
    auto* UVs = Mesh.Attributes()->PrimaryUV();
    const FVector Points[] = {{-50,-50,-50},{50,-50,-50},{-50,50,-50},{-50,-50,50},{50,-50,50},{-50,50,50}};
    const int32 Faces[][3] = {{0,2,1},{3,4,5},{0,1,4},{0,4,3},{1,2,5},{1,5,4},{2,0,3},{2,3,5}};
    for (const FTransform& X : Instances)
    {
        int32 Start = Mesh.VertexCount();
        for (const FVector& P : Points) Mesh.AppendVertex(X.TransformPosition(P));
        for (const auto& Face : Faces)
        {
            int32 A = Start + Face[0], B = Start + Face[1], C = Start + Face[2];
            const auto N = FVector3f(FVector::CrossProduct(Mesh.GetVertex(B)-Mesh.GetVertex(A),
                Mesh.GetVertex(C)-Mesh.GetVertex(A)).GetSafeNormal(1.e-24));
            int32 T = Mesh.AppendTriangle(A,C,B);
            if (T < 0) return -1;
            const FIndex3i Normal{Normals->AppendElement(N), Normals->AppendElement(N), Normals->AppendElement(N)};
            const FIndex3i UV{UVs->AppendElement(FVector2f(0,0)), UVs->AppendElement(FVector2f(0,1)),
                              UVs->AppendElement(FVector2f(1,0))};
            if (Normals->SetTriangle(T,Normal) != EMeshResult::Ok || UVs->SetTriangle(T,UV) != EMeshResult::Ok) return -1;
        }
    }
    auto* Batch = NewObject<UDynamicMeshComponent>(Host, NAME_None, RF_Transient);
    Batch->SetMobility(EComponentMobility::Movable);
    Batch->SetCanEverAffectNavigation(false);
    Batch->SetGenerateOverlapEvents(false);
    Batch->SetupAttachment(Anchor);
    Batch->SetMaterial(0,Anchor->GetMaterial(0));
    Batch->SetTangentsType(EDynamicMeshComponentTangentsMode::AutoCalculated);
    Batch->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Batch->SetDeferredCollisionUpdatesEnabled(true,false);
    Batch->SetMesh(MoveTemp(Mesh));
    Batch->RegisterComponent();
    if (!Batch->IsRegistered() || !Batch->IsVisible() || Batch->IsCollisionEnabled()
        || Batch->GetMesh()->TriangleCount() != Instances.Num()*8) return -1;
    FBox Bounds(ForceInit);
    for (int32 I : Batch->GetMesh()->VertexIndicesItr())
        Bounds += Batch->GetComponentTransform().TransformPosition(Batch->GetMesh()->GetVertex(I));
    Low = Bounds.Min;
    High = Bounds.Max;
    return Batch->GetMesh()->TriangleCount()/8;
}

int32 UCityRoadPreviewLibrary::AddBatch(AActor* Host, const TArray<FTransform>& Instances, bool bWedge,
                                       FVector& Low, FVector& High)
{
    if (!IsInGameThread() || !IsValid(Host) || !Host->HasAnyFlags(RF_Transient)
        || !Host->ActorHasTag(TEXT("CityPhase1Temporary")) || !Host->GetWorld()
        || Host->GetWorld()->WorldType != EWorldType::Editor
        || Host->GetWorld()->GetOutermost()->GetName() != TEXT("/Game/AI_layout/level/CityPhase1Test")
        || Instances.IsEmpty() || Instances.Num() > 8000) return -1;
    UStaticMeshComponent* Anchor = Cast<UStaticMeshComponent>(Host->GetRootComponent());
    if (!IsValid(Anchor) || !IsValid(Anchor->GetStaticMesh()) || !Anchor->IsRegistered()
        || !Host->GetActorTransform().Equals(FTransform::Identity)) return -1;
    for (const FTransform& X : Instances)
    {
        if (!X.IsValid() || X.GetLocation().GetAbsMax() > 1200000.
            || X.GetScale3D().GetMin() <= 0. || X.GetScale3D().GetMax() > 2000.) return -1;
    }
    Anchor->SetVisibility(false, false);
    if (bWedge) return MakeWedges(Host, Anchor, Instances, Low, High);
    auto* Batch = NewObject<UInstancedStaticMeshComponent>(Host, NAME_None, RF_Transient);
    Batch->SetStaticMesh(Anchor->GetStaticMesh());
    Batch->SetMaterial(0, Anchor->GetMaterial(0));
    Batch->SetMobility(EComponentMobility::Movable);
    Batch->SetCanEverAffectNavigation(false);
    Batch->SetGenerateOverlapEvents(false);
    Batch->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Batch->SetupAttachment(Anchor);
    Batch->AddInstances(Instances, false, false, false);
    Batch->RegisterComponent();
    if (!Batch->IsRegistered() || !Batch->IsVisible() || Batch->IsCollisionEnabled()
        || Batch->GetInstanceCount() != Instances.Num()) return -1;
    FBox Bounds(ForceInit);
    const FBox Unit = Batch->GetStaticMesh()->GetBounds().GetBox();
    for (int32 I = 0; I < Instances.Num(); ++I)
    {
        FTransform Readback;
        if (!Batch->GetInstanceTransform(I, Readback, true)
            || !Readback.Equals(Instances[I], .1)) return -1;
        Bounds += Unit.TransformBy(Readback);
    }
    Low = Bounds.Min;
    High = Bounds.Max;
    return Batch->GetInstanceCount();
}
