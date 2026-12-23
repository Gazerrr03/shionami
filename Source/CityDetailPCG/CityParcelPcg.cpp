#include "CityParcelPcg.h"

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

namespace CityParcel
{
    constexpr int32 MaxParcels = 512;
    constexpr int32 MaxTemplates = 2048;
    constexpr int32 MaxUnits = 512;
    constexpr int32 MaxTemplateParts = 524288;
    constexpr int32 MaxInstances = 131072;

    /** 从独立地图的临时根节点检查世界坐标系，禁止改动已保存的 Actor。 */
    static UStaticMeshComponent* PreviewRoot(AActor* Host)
    {
        if (!IsInGameThread() || !IsValid(Host) || !Host->HasAnyFlags(RF_Transient)
            || !Host->ActorHasTag(TEXT("CityHudsonDistrictPreview")) || !Host->GetWorld()
            || Host->GetWorld()->WorldType != EWorldType::Editor
            || Host->GetWorld()->GetOutermost()->GetName() != TEXT("/Game/AI_layout/level/CityPhase1Test")
            || !Host->GetActorTransform().Equals(FTransform::Identity)) return nullptr;
        auto* Root = Cast<UStaticMeshComponent>(Host->GetRootComponent());
        return Root && Root->GetStaticMesh() && Root->GetStaticMesh()->GetPathName()
            == TEXT("/Engine/BasicShapes/Cube.Cube") ? Root : nullptr;
    }

    static bool Upright(const FTransform& Frame)
    {
        return Frame.IsValid() && Frame.GetRotation().GetAxisZ().Equals(FVector::UpVector, 1.e-6)
            && Frame.GetLocation().GetAbsMax() <= 1000000.;
    }

    static bool ValidParcel(const FTransform& Frame)
    {
        const FVector Size = Frame.GetScale3D();
        return Upright(Frame) && Size.GetMin() > 0. && Size.X <= 100000. && Size.Y <= 100000.
            && Size.Z >= 1. && Size.Z <= 128.;
    }

    static bool ValidUnit(UStaticMesh* Mesh, UStaticMesh* Slab)
    {
        if (!IsValid(Mesh)) return false;
        if (Mesh == Slab) return true;
        if (!Mesh->GetPathName().StartsWith(TEXT("/Game/AI_layout/Hudson/Meshes/SM_HD_"), ESearchCase::CaseSensitive)
            || Mesh->GetStaticMaterials().IsEmpty()) return false;
        for (int32 I = 0; I < Mesh->GetStaticMaterials().Num(); ++I)
            if (!IsValid(Mesh->GetMaterial(I))) return false;
        return true;
    }

    /** 以地块种子和接口组编号选型。分层联动的窗洞和窗框使用相同下标。 */
    static int32 PickUnit(const FCityParcelTemplate& T, int32 K, int32 Seed)
    {
        if (T.Options.IsEmpty() || T.Options[5*K] == 0) return T.Slots[K];
        uint32 R = uint32(Seed) ^ (uint32(T.Options[5*K])*0x9e3779b9u);
        R = (R ^ (R >> 16))*0x7feb352du;
        R = (R ^ (R >> 15))*0x846ca68bu;
        R ^= R >> 16;
        int32 N = 1;
        while (N < 4 && T.Options[5*K+1+N] >= 0) ++N;
        return T.Options[5*K+1+R%uint32(N)];
    }

    /** 复核旋转后的真实网格包围。只允许程序化楼板和收边按指定尺寸生成。 */
    static bool ValidTemplate(const FCityParcelTemplate& T, const TArray<UStaticMesh*>& Units, UStaticMesh* Slab)
    {
        if (T.Frames.IsEmpty() || T.Frames.Num() != T.Slots.Num() || T.Frames.Num() > MaxInstances
            || T.Floors < 1 || T.Floors > 128 || T.Bays < 1 || T.DepthBays < 1 || T.DepthBays > 128
            || T.Style < 0 || T.Style > 3 || T.Low.ContainsNaN() || T.High.ContainsNaN()
            || (T.High-T.Low).GetMin() <= 0.) return false;
        if (!T.Options.IsEmpty() && T.Options.Num() != T.Slots.Num()*5) return false;
        bool bHasKit = false;
        TMap<int32,int32> Widths;
        FBox Bounds(ForceInit);
        for (int32 I = 0; I < T.Frames.Num(); ++I)
        {
            const FTransform& Local = T.Frames[I];
            if (!Units.IsValidIndex(T.Slots[I]) || !Upright(Local)) return false;
            auto* Mesh = Units[T.Slots[I]];
            if (Mesh == Slab)
            {
                if (Local.GetScale3D().GetMin() <= 0. || Local.GetScale3D().GetMax() > 1000.) return false;
            }
            else
            {
                if (!Local.GetScale3D().Equals(FVector::OneVector, 1.e-6)) return false;
                bHasKit = true;
            }
            Bounds += Mesh->GetBoundingBox().TransformBy(Local);
            if (T.Options.IsEmpty() || T.Options[5*I] == 0) continue;
            if (Mesh == Slab || T.Options[5*I] < 0) return false;
            int32 N = 0;
            bool bOriginal = false;
            for (int32 J = 0; J < 4; ++J)
            {
                const int32 Alt = T.Options[5*I+1+J];
                if (Alt == INDEX_NONE) continue;
                if (N != J || !Units.IsValidIndex(Alt) || Units[Alt] == Slab) return false;
                Bounds += Units[Alt]->GetBoundingBox().TransformBy(Local);
                bOriginal |= Alt == T.Slots[I];
                ++N;
            }
            if (!bOriginal || N < 2 || Widths.FindOrAdd(T.Options[5*I], N) != N) return false;
        }
        // 目录保留的厘米数已四舍五入，允许一毫米的边界误差。
        return bHasKit && Bounds.IsValid && (Bounds.Min-T.Low).GetMin() >= -.1 && (T.High-Bounds.Max).GetMin() >= -.1;
    }

    /** 按实测宽深筛选，首选目标层数。相近面宽的做法归为一组，避免更厚的线脚永远占优。 */
    static int32 Choose(const TArray<FCityParcelTemplate>& Templates, const FVector& Size, int32 Seed)
    {
        double Widest = 0.;
        int32 FloorError = MAX_int32;
        TArray<int32> Fits;
        for (int32 I = 0; I < Templates.Num(); ++I)
        {
            const auto& T = Templates[I];
            const FVector Extent = T.High-T.Low;
            if (Extent.X > Size.X || Extent.Y > Size.Y) continue;
            const int32 Error = FMath::Abs(T.Floors-FMath::RoundToInt(Size.Z));
            if (Error > FloorError) continue;
            if (Error < FloorError)
            {
                FloorError = Error;
                Widest = 0.;
                Fits.Reset();
            }
            Widest = FMath::Max(Widest, Extent.X);
            Fits.Add(I);
        }
        if (Fits.IsEmpty()) return INDEX_NONE;

        const uint32 R = uint32(Seed)*2654435761u;
        const bool bPreferNarrow = R%7u == 0;
        const int32 Style = int32((R>>8)&3u);
        const int32 Depth = 2 + int32((R>>16)&1u);
        int32 Best = MAX_int32;
        TArray<int32> Ties;
        for (int32 I : Fits)
        {
            const auto& T = Templates[I];
            const bool bNarrow = T.High.X-T.Low.X < Widest-190.;
            // 一小部分地块留出侧院。其次按风格和进深组合，余下变体由同一地块的稳定种子决定。
            const int32 Score = (bNarrow == bPreferNarrow ? 0 : 512) + (T.Style == Style ? 0 : 256)
                + FMath::Abs(T.DepthBays-Depth);
            if (Score > Best) continue;
            if (Score < Best)
            {
                Ties.Reset();
                Best = Score;
            }
            Ties.Add(I);
        }
        return Ties[(R>>18)%uint32(Ties.Num())];
    }

    /** 只以地块旋转和平移定位，绝不把地块尺寸作为楼栋缩放。 */
    static FTransform Placement(const FTransform& Parcel, const FCityParcelTemplate& T)
    {
        const double Space = Parcel.GetScale3D().Y-(T.High.Y-T.Low.Y);
        const double Setback = FMath::Min(150., Space*.5);
        const FVector Offset(-.5*(T.Low.X+T.High.X),-T.High.Y-Setback,0.);
        return FTransform(Parcel.GetRotation(),Parcel.TransformPositionNoScale(Offset),FVector::OneVector);
    }

    /** 按地块顺序产生 PCG 点，再按母件合批。种子编码模板和网格下标，用于反查实际实例。 */
    class FGenerate final : public IPCGElement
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
            const auto* Settings = Context->GetInputSettings<UCityParcelSettings>();
            const auto Inputs = Context->InputData.GetInputsByPin(PCGPinConstants::DefaultInputLabel);
            if (!Root || Host->FindComponentByClass<UInstancedStaticMeshComponent>() || !Settings
                || Settings->Units.IsEmpty() || Settings->Units.Num() > MaxUnits || Inputs.Num() != 1) return true;
            const auto* Parcels = Cast<UPCGBasePointData>(Inputs[0].Data.Get());
            if (!Parcels || Parcels->GetNumPoints() != Settings->ParcelCount || Settings->ParcelCount < 1) return true;

            auto* Generated = FPCGContext::NewObject_AnyThread<UPCGPointData>(Context);
            auto& Parts = Generated->GetMutablePoints();
            TArray<TArray<FTransform>> Groups;
            Groups.SetNum(Settings->Units.Num());
            for (int32 I = 0; I < Parcels->GetNumPoints(); ++I)
            {
                const FTransform& Parcel = Parcels->GetTransform(I);
                if (!ValidParcel(Parcel)) return true;
                const int32 Choice = Choose(Settings->Templates, Parcel.GetScale3D(), Parcels->GetSeed(I));
                if (Choice == INDEX_NONE)
                {
                    UE_LOG(LogTemp, Error, TEXT("CityParcel: no fitting kit for parcel %d"), I);
                    return true;
                }
                const auto& T = Settings->Templates[Choice];
                if (Parts.Num() + T.Frames.Num() > MaxInstances) return true;
                const FTransform Building = Placement(Parcel, T);
                for (int32 K = 0; K < T.Frames.Num(); ++K)
                {
                    const int32 Slot = PickUnit(T,K,Parcels->GetSeed(I));
                    const FTransform Frame = T.Frames[K] * Building;
                    Groups[Slot].Add(Frame);
                    Parts.Emplace(Frame, 1.f, Choice*MaxUnits+Slot+1);
                }
            }

            TArray<UInstancedStaticMeshComponent*> Batches;
            for (int32 Slot = 0; Slot < Groups.Num(); ++Slot)
            {
                if (Groups[Slot].IsEmpty()) continue;
                UStaticMesh* Mesh = Settings->Units[Slot].Get();
                if (!ValidUnit(Mesh,Root->GetStaticMesh())) return true;
                auto* Batch = NewObject<UInstancedStaticMeshComponent>(Host, NAME_None, RF_Transient);
                Batch->SetMobility(EComponentMobility::Movable);
                Batch->SetCanEverAffectNavigation(false);
                Batch->SetGenerateOverlapEvents(false);
                Batch->SetCollisionEnabled(ECollisionEnabled::NoCollision);
                Batch->SetVisibility(false);
                Batch->SetupAttachment(Root);
                Batch->SetStaticMesh(Mesh);
                if (Mesh == Root->GetStaticMesh()) Batch->SetMaterial(0, Settings->SlabMaterial.Get());
                Batch->AddInstances(Groups[Slot], false, false, false);
                Batch->RegisterComponent();
                if (!Batch->IsRegistered() || Batch->GetInstanceCount() != Groups[Slot].Num()) return true;
                Batches.Add(Batch);
            }
            for (auto* Batch : Batches) Batch->SetVisibility(true);
            Context->OutputData.TaggedData.Emplace_GetRef().Data = Generated;
            return true;
        }
    };
}

FPCGElementPtr UCityParcelSettings::CreateElement() const
{
    return MakeShared<CityParcel::FGenerate>();
}

int64 UCityParcelPcg::BeginParcels(AActor* Host, const TArray<FTransform>& Parcels, const TArray<int32>& Seeds,
                                    const TArray<FCityParcelTemplate>& Templates, const TArray<UStaticMesh*>& Units)
{
    using namespace CityParcel;
    auto* Root = PreviewRoot(Host);
    if (!Root || Host->FindComponentByClass<UPCGComponent>() || Host->FindComponentByClass<UInstancedStaticMeshComponent>()
        || Parcels.Num() != Seeds.Num() || Parcels.IsEmpty() || Parcels.Num() > MaxParcels
        || Templates.IsEmpty() || Templates.Num() > MaxTemplates || Units.IsEmpty() || Units.Num() > MaxUnits)
        return -1;
    for (const auto& Parcel : Parcels)
        if (!ValidParcel(Parcel)) return -1;
    TSet<UStaticMesh*> Unique;
    for (auto* Mesh : Units)
    {
        if (!ValidUnit(Mesh,Root->GetStaticMesh()) || Unique.Contains(Mesh)) return -1;
        Unique.Add(Mesh);
    }
    UMaterialInterface* SlabMaterial = nullptr;
    if (Unique.Contains(Root->GetStaticMesh()))
    {
        SlabMaterial = LoadObject<UMaterialInterface>(nullptr, TEXT("/Game/AI_layout/Hudson/Materials/MI_HD_Stone.MI_HD_Stone"));
        if (!IsValid(SlabMaterial)) return -1;
    }
    int32 Total = 0;
    for (int32 I = 0; I < Templates.Num(); ++I)
    {
        if (Templates[I].Frames.Num() > MaxTemplateParts-Total || !ValidTemplate(Templates[I],Units,Root->GetStaticMesh()))
        {
            UE_LOG(LogTemp, Error, TEXT("CityParcel: invalid template %d"), I);
            return -1;
        }
        Total += Templates[I].Frames.Num();
    }

    UClass* SourceClass = FindObject<UClass>(nullptr, TEXT("/Script/PCG.PCGCreatePointsSettings"));
    if (!SourceClass) return -1;
    auto* Component = NewObject<UPCGComponent>(Host, NAME_None, RF_Transient);
    Component->GenerationTrigger = EPCGComponentGenerationTrigger::GenerateOnDemand;
#if WITH_EDITOR
    Component->SetEditingMode(EPCGEditorDirtyMode::Preview, EPCGEditorDirtyMode::Preview);
#endif
    auto* Graph = NewObject<UPCGGraph>(Component, TEXT("HudsonDistrict"), RF_Transient);
    UPCGSettings* SourceSettings = nullptr;
    UPCGNode* Source = Graph->AddNodeOfType(SourceClass, SourceSettings);
    UCityParcelSettings* Settings = nullptr;
    UPCGNode* Build = Graph->AddNodeOfType(Settings);
    if (!Source || !SourceSettings || !SourceSettings->IsA(SourceClass) || !Build || !Settings) return -1;
    for (auto* Mesh : Units) Settings->Units.Add(Mesh);
    Settings->SlabMaterial = SlabMaterial;
    Settings->ParcelCount = Parcels.Num();
    Settings->LotSeeds = Seeds;
    Settings->Templates = Templates;
    auto* Create = static_cast<UPCGCreatePointsSettings*>(SourceSettings);
    Create->PointsToCreate.Reset(Parcels.Num());
    for (int32 I = 0; I < Parcels.Num(); ++I)
        Create->PointsToCreate.Emplace(Parcels[I], 1.f, Seeds[I]);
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

int32 UCityParcelPcg::ReadParcels(AActor* Host, TArray<FTransform>& OutFrames, TArray<int32>& OutSlots,
                                    TArray<int32>& OutTemplateIndices)
{
    using namespace CityParcel;
    OutFrames.Reset();
    OutSlots.Reset();
    OutTemplateIndices.Reset();
    auto* Root = PreviewRoot(Host);
    if (!Root || Root->IsVisible()) return -1;
    auto* Component = Host->FindComponentByClass<UPCGComponent>();
    if (!IsValid(Component) || !Component->IsRegistered() || !Component->GetGraph()) return -1;
    if (Component->IsGenerating()) return -2;
    const auto& Data = Component->GetGeneratedGraphOutput().TaggedData;
    if (Data.Num() != 1) return -1;
    const auto* Points = Cast<UPCGBasePointData>(Data[0].Data.Get());
    if (!Points || Points->GetNumPoints() < 1 || Points->GetNumPoints() > MaxInstances) return -1;
    const UCityParcelSettings* Settings = nullptr;
    for (const auto* Node : Component->GetGraph()->GetNodes())
        if (Node && (Settings = Cast<UCityParcelSettings>(Node->GetSettings()))) break;
    if (!Settings || Settings->Units.IsEmpty() || Settings->ParcelCount < 1
        || Settings->LotSeeds.Num() != Settings->ParcelCount) return -1;

    // 核对注册后网格、槽序和可见性。程序化板件例外，其余禁止覆盖原母件材质。
    TInlineComponentArray<UInstancedStaticMeshComponent*> Batches(Host);
    TMap<UStaticMesh*, UInstancedStaticMeshComponent*> Meshes;
    int32 Count = 0;
    for (auto* Batch : Batches)
    {
        UStaticMesh* Mesh = Batch->GetStaticMesh();
        if (!ValidUnit(Mesh,Root->GetStaticMesh()) || Meshes.Contains(Mesh)
            || !Batch->IsRegistered() || !Batch->IsVisible() || Batch->IsCollisionEnabled()
            || Batch->GetInstanceCount() < 1 || Batch->GetNumMaterials() != Mesh->GetStaticMaterials().Num()) return -1;
        for (int32 I = 0; I < Batch->GetNumMaterials(); ++I)
        {
            auto* Material = Mesh == Root->GetStaticMesh() ? Settings->SlabMaterial.Get() : Mesh->GetMaterial(I);
            if (!IsValid(Material) || Batch->GetMaterial(I) != Material) return -1;
        }
        Meshes.Add(Mesh, Batch);
        Count += Batch->GetInstanceCount();
    }
    if (Count != Points->GetNumPoints()) return -1;
    TArray<int32> Offsets;
    Offsets.SetNumZeroed(Settings->Units.Num());
    TArray<FTransform> Measured;
    TArray<int32> Slots;
    TArray<int32> Choices;
    Measured.Reserve(Count);
    Slots.Reserve(Count);
    Choices.Reserve(Settings->ParcelCount);
    // 按地块顺序从临时图取模板下标，按模板件序回查对应批次的世界变换。
    for (int32 I = 0; I < Count;)
    {
        if (Points->GetSeed(I) <= 0 || Choices.Num() >= Settings->ParcelCount) return -1;
        const int32 Choice = (Points->GetSeed(I)-1)/MaxUnits;
        if (!Settings->Templates.IsValidIndex(Choice)) return -1;
        const auto& T = Settings->Templates[Choice];
        if (T.Slots.IsEmpty() || I + T.Slots.Num() > Count) return -1;
        const int32 LotSeed = Settings->LotSeeds[Choices.Num()];
        Choices.Add(Choice);
        for (int32 K = 0; K < T.Slots.Num(); ++K)
        {
            const int32 Slot = PickUnit(T,K,LotSeed);
            if (!Settings->Units.IsValidIndex(Slot) || Points->GetSeed(I) != Choice*MaxUnits+Slot+1) return -1;
            auto* Batch = Meshes.FindRef(Settings->Units[Slot].Get());
            FTransform Actual;
            if (!Batch || !Batch->GetInstanceTransform(Offsets[Slot]++, Actual, true)
                || !Actual.Equals(Points->GetTransform(I), .01)) return -1;
            Measured.Add(Actual);
            Slots.Add(Slot);
            ++I;
        }
    }
    if (Choices.Num() != Settings->ParcelCount) return -1;
    OutFrames = MoveTemp(Measured);
    OutSlots = MoveTemp(Slots);
    OutTemplateIndices = MoveTemp(Choices);
    return Count;
}
