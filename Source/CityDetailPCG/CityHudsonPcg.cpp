#include "CityHudsonPcg.h"

#include "PCGComponent.h"
#include "PCGContext.h"
#include "PCGGraph.h"
#include "PCGNode.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Data/PCGBasePointData.h"
#include "Elements/PCGCreatePoints.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"
#include "Materials/MaterialInterface.h"

namespace CityHudson
{
    constexpr int32 MaxUnits = 512;
    constexpr int32 MaxInstances = 8192;

    /** 只接受编辑器隔离测试图的临时原点宿主，避免误改已保存的楼栋或其他图。 */
    static UStaticMeshComponent* PreviewRoot(AActor* Host)
    {
        if (!IsInGameThread() || !IsValid(Host) || !Host->HasAnyFlags(RF_Transient)
            || !Host->ActorHasTag(TEXT("CityHudsonPreview")) || !Host->GetWorld()
            || Host->GetWorld()->WorldType != EWorldType::Editor
            || Host->GetWorld()->GetOutermost()->GetName() != TEXT("/Game/AI_layout/level/CityPhase1Test")
            || !Host->GetActorTransform().Equals(FTransform::Identity)) return nullptr;
        auto* Root = Cast<UStaticMeshComponent>(Host->GetRootComponent());
        return Root && Root->GetStaticMesh() && Root->GetStaticMesh()->GetPathName()
            == TEXT("/Engine/BasicShapes/Cube.Cube") ? Root : nullptr;
    }

    static bool ValidFrame(const FTransform& Frame)
    {
        return Frame.IsValid() && Frame.GetScale3D().Equals(FVector::OneVector, 1.e-6)
            && Frame.GetRotation().GetAxisZ().Equals(FVector::UpVector, 1.e-6)
            && Frame.GetLocation().GetAbsMax() <= 1000000.;
    }

    static bool ValidUnit(UStaticMesh* Mesh)
    {
        if (!IsValid(Mesh) || !Mesh->GetPathName().StartsWith(
            TEXT("/Game/AI_layout/Hudson/Meshes/SM_HD_"), ESearchCase::CaseSensitive)
            || Mesh->GetStaticMaterials().IsEmpty()) return false;
        for (int32 I = 0; I < Mesh->GetStaticMaterials().Num(); ++I)
            if (!IsValid(Mesh->GetMaterial(I))) return false;
        return true;
    }

    /** 原始点顺序不变。各批内部也依输入顺序插入，因此能从点序还原每个配方件。 */
    class FAssemble final : public IPCGElement
    {
    public:
        virtual bool CanExecuteOnlyOnMainThread(FPCGContext*) const override { return true; }
        virtual bool IsCacheable(const UPCGSettings*) const override { return false; }
    protected:
        virtual bool SupportsBasePointDataInputs(FPCGContext*) const override { return true; }
        virtual bool ExecuteInternal(FPCGContext* Context) const override
        {
            auto* Source = Cast<UPCGComponent>(Context->ExecutionSource.Get());
            AActor* Host = Source ? Source->GetOwner() : nullptr;
            auto* Root = PreviewRoot(Host);
            const auto* Settings = Context->GetInputSettings<UCityHudsonSettings>();
            const auto Inputs = Context->InputData.GetInputsByPin(PCGPinConstants::DefaultInputLabel);
            if (!Root || Host->FindComponentByClass<UInstancedStaticMeshComponent>() || !Settings
                || Settings->Units.IsEmpty() || Settings->Units.Num() > MaxUnits || Inputs.Num() != 1) return true;
            const auto* Points = Cast<UPCGBasePointData>(Inputs[0].Data.Get());
            if (!Points || Points->GetNumPoints() < 1 || Points->GetNumPoints() > MaxInstances) return true;
            TArray<TArray<FTransform>> Groups;
            Groups.SetNum(Settings->Units.Num());
            for (int32 I = 0; I < Points->GetNumPoints(); ++I)
            {
                const int32 Seed = Points->GetSeed(I);
                const FTransform& Frame = Points->GetTransform(I);
                if (Seed <= 0 || Seed > Groups.Num() || !ValidFrame(Frame)) return true;
                Groups[Seed-1].Add(Frame);
            }
            TArray<UInstancedStaticMeshComponent*> Batches;
            for (int32 Slot = 0; Slot < Groups.Num(); ++Slot)
            {
                if (Groups[Slot].IsEmpty()) continue;
                UStaticMesh* Mesh = Settings->Units[Slot].Get();
                if (!ValidUnit(Mesh)) return true;
                auto* Batch = NewObject<UInstancedStaticMeshComponent>(Host, NAME_None, RF_Transient);
                Batch->SetMobility(EComponentMobility::Movable);
                Batch->SetCanEverAffectNavigation(false);
                Batch->SetGenerateOverlapEvents(false);
                Batch->SetCollisionEnabled(ECollisionEnabled::NoCollision);
                Batch->SetVisibility(false);
                Batch->SetupAttachment(Root);
                Batch->SetStaticMesh(Mesh);
                Batch->AddInstances(Groups[Slot], false, false, false);
                Batch->RegisterComponent();
                if (!Batch->IsRegistered() || Batch->GetStaticMesh() != Mesh
                    || Batch->GetInstanceCount() != Groups[Slot].Num()) return true;
                Batches.Add(Batch);
            }
            for (auto* Batch : Batches) Batch->SetVisibility(true);
            Context->OutputData.TaggedData.Emplace_GetRef().Data = Inputs[0].Data;
            return true;
        }
    };
}

FPCGElementPtr UCityHudsonSettings::CreateElement() const
{
    return MakeShared<CityHudson::FAssemble>();
}

int64 UCityHudsonPcg::BeginHudson(AActor* Host, const TArray<FTransform>& Frames,
                                  const TArray<int32>& Slots, const TArray<UStaticMesh*>& Units)
{
    using namespace CityHudson;
    auto* Root = PreviewRoot(Host);
    if (!Root || Host->FindComponentByClass<UPCGComponent>() || Host->FindComponentByClass<UInstancedStaticMeshComponent>()
        || Frames.Num() != Slots.Num() || Frames.IsEmpty() || Frames.Num() > MaxInstances
        || Units.IsEmpty() || Units.Num() > MaxUnits) return -1;
    TSet<UStaticMesh*> Unique;
    for (auto* Mesh : Units)
    {
        if (!ValidUnit(Mesh) || Unique.Contains(Mesh)) return -1;
        Unique.Add(Mesh);
    }
    for (int32 I = 0; I < Frames.Num(); ++I)
        if (!Units.IsValidIndex(Slots[I]) || !ValidFrame(Frames[I])) return -1;

    UClass* SourceClass = FindObject<UClass>(nullptr, TEXT("/Script/PCG.PCGCreatePointsSettings"));
    if (!SourceClass) return -1;
    auto* Component = NewObject<UPCGComponent>(Host, NAME_None, RF_Transient);
    Component->GenerationTrigger = EPCGComponentGenerationTrigger::GenerateOnDemand;
#if WITH_EDITOR
    Component->SetEditingMode(EPCGEditorDirtyMode::Preview, EPCGEditorDirtyMode::Preview);
#endif
    auto* Graph = NewObject<UPCGGraph>(Component, TEXT("HudsonAssembly"), RF_Transient);
    UPCGSettings* SourceSettings = nullptr;
    UPCGNode* Source = Graph->AddNodeOfType(SourceClass, SourceSettings);
    UCityHudsonSettings* Settings = nullptr;
    UPCGNode* Build = Graph->AddNodeOfType(Settings);
    if (!Source || !SourceSettings || !SourceSettings->IsA(SourceClass) || !Build || !Settings) return -1;
    for (auto* Mesh : Units) Settings->Units.Add(Mesh);
    auto* Create = static_cast<UPCGCreatePointsSettings*>(SourceSettings);
    Create->PointsToCreate.Reset(Frames.Num());
    for (int32 I = 0; I < Frames.Num(); ++I)
        Create->PointsToCreate.Emplace(Frames[I], 1.f, Slots[I]+1);
    using namespace PCGPinConstants;
    if (!Graph->AddEdge(Source, DefaultOutputLabel, Build, DefaultInputLabel)
        || !Graph->AddEdge(Build, DefaultOutputLabel, Graph->GetOutputNode(), DefaultOutputLabel)) return -1;
    Root->SetVisibility(false, false);
    Root->SetCastShadow(false);
    Root->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Component->SetGraphLocal(Graph);
    Component->RegisterComponent();
    if (!Component->IsRegistered()) return -1;
    const auto Task = Component->GenerateLocalGetTaskId(true);
    return Task == InvalidPCGTaskId ? -1 : int64(Task);
}

int32 UCityHudsonPcg::ReadHudson(AActor* Host, TArray<FTransform>& OutFrames, TArray<int32>& OutSlots)
{
    using namespace CityHudson;
    OutFrames.Reset();
    OutSlots.Reset();
    auto* Root = PreviewRoot(Host);
    if (!Root || Root->IsVisible()) return -1;
    auto* Component = Host->FindComponentByClass<UPCGComponent>();
    if (!IsValid(Component) || !Component->IsRegistered() || !Component->GetGraph()) return -1;
    if (Component->IsGenerating()) return -2;
    const auto& Data = Component->GetGeneratedGraphOutput().TaggedData;
    if (Data.Num() != 1) return -1;
    const auto* Points = Cast<UPCGBasePointData>(Data[0].Data.Get());
    if (!Points || Points->GetNumPoints() < 1 || Points->GetNumPoints() > MaxInstances) return -1;

    // 由实际批组网格回查母件，不能单靠点种子或组件标签证明用的是入库的网格。
    const UCityHudsonSettings* Settings = nullptr;
    for (const auto* Node : Component->GetGraph()->GetNodes())
        if (Node && (Settings = Cast<UCityHudsonSettings>(Node->GetSettings()))) break;
    if (!Settings || Settings->Units.IsEmpty() || Settings->Units.Num() > MaxUnits) return -1;
    TInlineComponentArray<UInstancedStaticMeshComponent*> Batches(Host);
    TMap<UStaticMesh*, UInstancedStaticMeshComponent*> Meshes;
    int32 Count = 0;
    for (auto* Batch : Batches)
    {
        UStaticMesh* Mesh = Batch->GetStaticMesh();
        if (!ValidUnit(Mesh) || Meshes.Contains(Mesh) || !Batch->IsRegistered() || !Batch->IsVisible()
            || Batch->IsCollisionEnabled() || Batch->GetInstanceCount() < 1
            || Batch->GetNumMaterials() != Mesh->GetStaticMaterials().Num()) return -1;
        for (int32 I = 0; I < Batch->GetNumMaterials(); ++I)
            if (Batch->GetMaterial(I) != Mesh->GetMaterial(I)) return -1;
        Meshes.Add(Mesh, Batch);
        Count += Batch->GetInstanceCount();
    }
    if (Count != Points->GetNumPoints()) return -1;
    TArray<int32> Offsets;
    Offsets.SetNumZeroed(Settings->Units.Num());
    TArray<FTransform> Measured;
    TArray<int32> Slots;
    Measured.Reserve(Count);
    Slots.Reserve(Count);
    for (int32 I = 0; I < Count; ++I)
    {
        const int32 Seed = Points->GetSeed(I);
        if (Seed <= 0 || Seed > Settings->Units.Num()) return -1;
        const int32 Slot = Seed-1;
        auto* Batch = Meshes.FindRef(Settings->Units[Slot].Get());
        FTransform Actual;
        if (!Batch || !Batch->GetInstanceTransform(Offsets[Slot]++, Actual, true)
            || !Actual.Equals(Points->GetTransform(I), .01)) return -1;
        Measured.Add(Actual);
        Slots.Add(Slot);
    }
    OutFrames = MoveTemp(Measured);
    OutSlots = MoveTemp(Slots);
    return Count;
}
