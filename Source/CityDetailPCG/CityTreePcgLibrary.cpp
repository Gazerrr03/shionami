#include "CityTreePcgLibrary.h"

#include "PCGComponent.h"
#include "PCGGraph.h"
#include "PCGNode.h"
#include "Data/PCGBasePointData.h"
#include "Elements/PCGCreatePoints.h"
#include "Elements/PCGSelfPruning.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"

namespace CityTreePcg
{
    static bool IsPreview(AActor* Host)
    {
        return IsInGameThread() && IsValid(Host) && Host->HasAnyFlags(RF_Transient)
            && Host->ActorHasTag(TEXT("CityPhase1Temporary")) && Host->GetWorld()
            && Host->GetWorld()->WorldType == EWorldType::Editor
            && Host->GetWorld()->GetOutermost()->GetName() == TEXT("/Game/AI_layout/level/CityPhase1Test");
    }
}

int64 UCityTreePcgLibrary::BeginTrees(AActor* Host, const TArray<FVector>& Candidates, double SpacingCm, int32 Seed)
{
    if (!CityTreePcg::IsPreview(Host) || Host->FindComponentByClass<UPCGComponent>() || Candidates.IsEmpty()
        || Candidates.Num() > 32000 || !FMath::IsFinite(SpacingCm) || SpacingCm < 400 || SpacingCm > 5000
        || Seed < 0) return -1;
    // 此类在 UE 5.9 未导出 StaticClass 符号，只按固定原生类名取已加载的引擎节点。
    UClass* SourceClass = FindObject<UClass>(nullptr, TEXT("/Script/PCG.PCGCreatePointsSettings"));
    if (!SourceClass) return -1;
    auto* Component = NewObject<UPCGComponent>(Host, NAME_None, RF_Transient);
    Component->GenerationTrigger = EPCGComponentGenerationTrigger::GenerateOnDemand;
    Component->Seed = Seed;
#if WITH_EDITOR
    Component->SetEditingMode(EPCGEditorDirtyMode::Preview,EPCGEditorDirtyMode::Preview);
#endif
    auto* Graph = NewObject<UPCGGraph>(Component, TEXT("StreetTreeDistribution"), RF_Transient);
    UPCGSettings* SourceSettings = nullptr;
    UPCGNode* Source = Graph->AddNodeOfType(SourceClass, SourceSettings);
    UPCGSelfPruningSettings* Filter = nullptr;
    UPCGNode* Prune = Graph->AddNodeOfType(Filter);
    if (!Source || !SourceSettings || !Prune || !Filter || !SourceSettings->IsA(SourceClass)) return -1;
    auto* Create = static_cast<UPCGCreatePointsSettings*>(SourceSettings);
    Create->PointsToCreate.Reset(Candidates.Num());
    FRandomStream Random(Seed);
    for (const FVector& P : Candidates)
    {
        if (P.ContainsNaN() || P.GetAbsMax() > 1200000.) return -1;
        auto& Point = Create->PointsToCreate.Emplace_GetRef(FTransform(P), 1.f, int32(Random.GetUnsignedInt()));
        Point.Steepness = 1.f;
        Point.BoundsMax = FVector(SpacingCm*.5,SpacingCm*.5,150.);
        Point.BoundsMin = -Point.BoundsMax;
    }
    Filter->Parameters.PruningType = EPCGSelfPruningType::AllEqual;
    Filter->Parameters.bRandomizedPruning = true;
    using namespace PCGPinConstants;
    if (!Graph->AddEdge(Source,DefaultOutputLabel,Prune,DefaultInputLabel)
        || !Graph->AddEdge(Prune,DefaultOutputLabel,Graph->GetOutputNode(),DefaultOutputLabel)) return -1;
    Component->SetGraphLocal(Graph);
    Component->RegisterComponent();
    if (!Component->IsRegistered()) return -1;
    auto Task = Component->GenerateLocalGetTaskId(true);
    return Task == InvalidPCGTaskId ? -1 : int64(Task);
}

int32 UCityTreePcgLibrary::ReadTrees(AActor* Host, TArray<FVector>& Locations)
{
    Locations.Reset();
    if (!CityTreePcg::IsPreview(Host)) return -1;
    auto* Component = Host->FindComponentByClass<UPCGComponent>();
    if (!IsValid(Component) || !Component->IsRegistered()) return -1;
    if (Component->IsGenerating()) return -2;
    const auto& Data = Component->GetGeneratedGraphOutput().TaggedData;
    if (Data.Num() != 1) return -1;
    const UPCGBasePointData* Points = Cast<UPCGBasePointData>(Data[0].Data.Get());
    if (!Points || Points->GetNumPoints() > 32000) return -1;
    for (const FTransform& Entry : Points->GetTransformsCopy())
    {
        if (!Entry.IsValid()) return -1;
        Locations.Add(Entry.GetLocation());
    }
    return Locations.Num();
}
