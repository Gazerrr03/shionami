#include "CityDistrictPcg.h"

#include "PCGComponent.h"
#include "PCGContext.h"
#include "PCGGraph.h"
#include "PCGNode.h"
#include "Data/PCGBasePointData.h"
#include "Elements/PCGCreatePoints.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"

namespace CityDistrict
{
    static bool IsPreview(AActor* Host)
    {
        return IsInGameThread() && IsValid(Host) && Host->HasAnyFlags(RF_Transient)
            && Host->ActorHasTag(TEXT("CityPhase1Temporary")) && Host->GetWorld()
            && Host->GetWorld()->WorldType == EWorldType::Editor
            && Host->GetWorld()->GetOutermost()->GetName() == TEXT("/Game/AI_layout/level/CityPhase1Test");
    }

    static bool ValidCorner(FVector V)
    {
        return !V.ContainsNaN() && V.Z == 0 && V.GetAbsMax() <= 1000000.
            && V.X == FMath::RoundToDouble(V.X) && V.Y == FMath::RoundToDouble(V.Y);
    }

    static bool ValidGrid(FVector Low, FVector High, int32 Columns, int32 Rows)
    {
        return Columns >= 1 && Columns <= 10 && Rows >= 1 && Rows <= 10
            && ValidCorner(Low) && ValidCorner(High) && High.X-Low.X >= Columns && High.Y-Low.Y >= Rows;
    }

    /** 距离始终非负，先整厘米四舍五入再平移，负坐标与奇数格宽均不累积误差。 */
    static int32 Station(double Start, double End, int32 I, int32 Count)
    {
        return int32(Start) + (int32(End-Start)*I + Count/2)/Count;
    }

    class FGenerateGrid final : public IPCGElement
    {
    public:
        virtual bool IsCacheable(const UPCGSettings*) const override { return false; }
    protected:
        virtual bool SupportsBasePointDataInputs(FPCGContext*) const override { return true; }
        virtual bool ExecuteInternal(FPCGContext* Context) const override
        {
            const auto* Settings = Context->GetInputSettings<UCityDistrictSettings>();
            const auto Inputs = Context->InputData.GetInputsByPin(PCGPinConstants::DefaultInputLabel);
            if (!Settings || Inputs.Num() != 1) return true;
            const auto* Points = Cast<UPCGBasePointData>(Inputs[0].Data.Get());
            if (!Points || Points->GetNumPoints() != 2) return true;
            const FVector Low = Points->GetTransform(0).GetLocation();
            const FVector High = Points->GetTransform(1).GetLocation();
            const int32 Columns = Settings->Columns, Rows = Settings->Rows;
            if (!ValidGrid(Low,High,Columns,Rows)) return true;
            auto* Output = FPCGContext::NewObject_AnyThread<UPCGPointData>(Context);
            TArray<FPCGPoint>& Ends = Output->GetMutablePoints();
            Ends.Reserve(2*(Rows+Columns+2));
            auto Emit = [&Ends](FVector A, FVector B)
            {
                const int32 First = Ends.Num()+1;
                Ends.Emplace(FTransform(A),1.f,First);
                Ends.Emplace(FTransform(B),1.f,First+1);
            };
            for (int32 I = 0; I <= Rows; ++I)
            {
                const double Y = Station(Low.Y,High.Y,I,Rows);
                Emit(FVector(Low.X,Y,0),FVector(High.X,Y,0));
            }
            for (int32 I = 0; I <= Columns; ++I)
            {
                const double X = Station(Low.X,High.X,I,Columns);
                Emit(FVector(X,Low.Y,0),FVector(X,High.Y,0));
            }
            Context->OutputData.TaggedData.Emplace_GetRef().Data = Output;
            return true;
        }
    };
}

FPCGElementPtr UCityDistrictSettings::CreateElement() const
{
    return MakeShared<CityDistrict::FGenerateGrid>();
}

int64 UCityDistrictPcg::BeginDistrict(AActor* Host, FVector Low, FVector High, int32 Columns, int32 Rows)
{
    using namespace CityDistrict;
    if (!IsPreview(Host) || Host->FindComponentByClass<UPCGComponent>() || !ValidGrid(Low,High,Columns,Rows)) return -1;
    UClass* SourceClass = FindObject<UClass>(nullptr, TEXT("/Script/PCG.PCGCreatePointsSettings"));
    if (!SourceClass) return -1;
    auto* Component = NewObject<UPCGComponent>(Host, NAME_None, RF_Transient);
    Component->GenerationTrigger = EPCGComponentGenerationTrigger::GenerateOnDemand;
#if WITH_EDITOR
    Component->SetEditingMode(EPCGEditorDirtyMode::Preview,EPCGEditorDirtyMode::Preview);
#endif
    auto* Graph = NewObject<UPCGGraph>(Component,TEXT("DistrictCenterlines"),RF_Transient);
    UPCGSettings* SourceSettings = nullptr;
    UPCGNode* Source = Graph->AddNodeOfType(SourceClass,SourceSettings);
    UCityDistrictSettings* Settings = nullptr;
    UPCGNode* Grid = Graph->AddNodeOfType(Settings);
    if (!Source || !SourceSettings || !Grid || !Settings || !SourceSettings->IsA(SourceClass)) return -1;
    auto* Create = static_cast<UPCGCreatePointsSettings*>(SourceSettings);
    Create->PointsToCreate.Reset(2);
    Create->PointsToCreate.Emplace(FTransform(Low),1.f,1);
    Create->PointsToCreate.Emplace(FTransform(High),1.f,2);
    Settings->Columns = Columns;
    Settings->Rows = Rows;
    using namespace PCGPinConstants;
    if (!Graph->AddEdge(Source,DefaultOutputLabel,Grid,DefaultInputLabel)
        || !Graph->AddEdge(Grid,DefaultOutputLabel,Graph->GetOutputNode(),DefaultOutputLabel)) return -1;
    Component->SetGraphLocal(Graph);
    Component->RegisterComponent();
    if (!Component->IsRegistered()) return -1;
    const auto Task = Component->GenerateLocalGetTaskId(true);
    return Task == InvalidPCGTaskId ? -1 : int64(Task);
}

int32 UCityDistrictPcg::ReadDistrict(AActor* Host, TArray<FVector>& Endpoints)
{
    Endpoints.Reset();
    if (!CityDistrict::IsPreview(Host)) return -1;
    auto* Component = Host->FindComponentByClass<UPCGComponent>();
    if (!IsValid(Component) || !Component->IsRegistered()) return -1;
    if (Component->IsGenerating()) return -2;
    const auto& Data = Component->GetGeneratedGraphOutput().TaggedData;
    if (Data.Num() != 1) return -1;
    const auto* Points = Cast<UPCGBasePointData>(Data[0].Data.Get());
    if (!Points || Points->GetNumPoints() < 8 || Points->GetNumPoints() > 44 || Points->GetNumPoints()%2) return -1;
    for (int32 I = 0; I < Points->GetNumPoints(); ++I)
    {
        const FVector P = Points->GetTransform(I).GetLocation();
        if (Points->GetSeed(I) != I+1 || !CityDistrict::ValidCorner(P)) return -1;
        Endpoints.Add(P);
    }
    return Endpoints.Num()/2;
}
