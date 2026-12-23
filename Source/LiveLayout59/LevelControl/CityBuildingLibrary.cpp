#include "CityBuildingLibrary.h"

#include "Components/InstancedStaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "PhysicsEngine/BodyInstance.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"
#include "Materials/MaterialInterface.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace CityBuilding
{
    static const FName PermanentTag(TEXT("LiveLayoutCityBuilt"));
    static const FName TrialTag(TEXT("LiveLayoutCityTrial"));
    static const FName StreetTag(TEXT("LiveLayoutStreetBuilt"));
    static const FName PavingTag(TEXT("LiveLayoutStreetPaving"));

    static bool InPlay(const AActor* Executor)
    {
        return IsValid(Executor) && Executor->GetWorld() && Executor->GetWorld()->WorldType == EWorldType::PIE
            && Executor->GetClass()->GetName() == TEXT("BP_NewMapLayoutExecutor_C");
    }

    struct FBatch
    {
        UStaticMesh* Unit;
        UMaterialInterface* Material;
        bool bCollide;
        bool bStreet;
        bool bPaving;
        bool bProxy;
        TArray<FTransform> Local;
        // 仅视差窗使用。每个窗实例记录实际宽高、房间、亮度、同层偏移。
        TArray<float> RoomData;
        // 固定母件按导入槽名设置表面，不能把玻璃、导光罩统一覆盖成墙面。
        TArray<UMaterialInterface*> SlotOverrides;
        // 四个实例参数控制沿墙 U、竖向 V 的比例和起始位置。门洞两边共用原始墙面相位。
        TArray<float> WallUV;
    };

    /** 仅接受标准形体、立面库短名与精模摘要。数据不能指定目录或加载任意资源。 */
    static UStaticMesh* UnitMesh(const FString& Shape)
    {
        if (Shape == TEXT("box"))
            return LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
        if (Shape == TEXT("panel") || Shape == TEXT("jamb"))
            return LoadObject<UStaticMesh>(nullptr, TEXT("/Game/AI_layout/CityEditor/InteriorPanel/SM_CE_InteriorPanel.SM_CE_InteriorPanel"));
        if (Shape == TEXT("cap"))
            return LoadObject<UStaticMesh>(nullptr, TEXT("/Game/AI_layout/CityEditor/InteriorPanel/SM_CE_InteriorCap.SM_CE_InteriorCap"));
        if (Shape == TEXT("wedge"))
            return LoadObject<UStaticMesh>(nullptr, TEXT("/Game/AI_layout/CityEditor/SM_CityEditor_Wedge.SM_CityEditor_Wedge"));
        if (Shape == TEXT("quarter"))
            return LoadObject<UStaticMesh>(nullptr, TEXT("/Game/AI_layout/CityEditor/SM_CityEditor_Quarter.SM_CityEditor_Quarter"));
        if (Shape.StartsWith(TEXT("detail:"), ESearchCase::CaseSensitive) && Shape.Len() == 23)
        {
            const FString Hash = Shape.Mid(7);
            for (const TCHAR Ch : Hash)
            {
                if (!(Ch >= TEXT('a') && Ch <= TEXT('f')) && !(Ch >= TEXT('0') && Ch <= TEXT('9'))) return nullptr;
            }
            const FString Path = FString::Printf(TEXT("/Game/AI_layout/P1Detail/Meshes/SM_P1D_%s.SM_P1D_%s"), *Hash, *Hash);
            return LoadObject<UStaticMesh>(nullptr, *Path);
        }
        if (Shape.StartsWith(TEXT("kit:"), ESearchCase::CaseSensitive) && Shape.Len() > 4 && Shape.Len() <= 52)
        {
            const FString Id = Shape.Mid(4);
            for (const TCHAR Ch : Id)
            {
                if (!(Ch >= TEXT('a') && Ch <= TEXT('z')) && !FChar::IsDigit(Ch) && Ch != TEXT('_')) return nullptr;
            }
            const FString Path = FString::Printf(TEXT("/Game/AI_layout/CityEditor/Modules/SM_CE_%s.SM_CE_%s"), *Id, *Id);
            return LoadObject<UStaticMesh>(nullptr, *Path);
        }
        return nullptr;
    }

    /** 武昌实例只给不透明楼体使用独立 Nanite 母件。透明窗、临时试装和道路保留各自网格。 */
    static UStaticMesh* DistrictUnit(const FBatch& Batch)
    {
        static const bool bDistrict = FPaths::FileExists(FPaths::ProjectDir() / TEXT("Wuchang.level"));
        if (!bDistrict || Batch.bStreet || !Batch.Material || Batch.Material->GetBlendMode() != BLEND_Opaque)
            return Batch.Unit;
        const FName Name = Batch.Unit->GetFName();
        const TCHAR* Path = nullptr;
        if (Name == TEXT("Cube")) Path = TEXT("/Game/AI_layout/Wuchang/SM_WC_Box.SM_WC_Box");
        if (Name == TEXT("SM_CityEditor_Wedge")) Path = TEXT("/Game/AI_layout/Wuchang/SM_WC_Wedge.SM_WC_Wedge");
        if (Name == TEXT("SM_CityEditor_Quarter")) Path = TEXT("/Game/AI_layout/Wuchang/SM_WC_Quarter.SM_WC_Quarter");
        if (!Path) return Batch.Unit;
        static TMap<FName,TWeakObjectPtr<UStaticMesh>> Cache;
        TWeakObjectPtr<UStaticMesh>& Entry = Cache.FindOrAdd(Name);
        if (!Entry.IsValid())
        {
            Entry = LoadObject<UStaticMesh>(nullptr, Path);
            UE_LOG(LogTemp, Display, TEXT("WUCHANG_NANITE %s valid=%d enabled=%d"), Path,
                Entry.IsValid() && Entry->HasValidNaniteData(), Entry.IsValid() && Entry->IsNaniteEnabled());
        }
        return Entry.IsValid() && Entry->HasValidNaniteData() ? Entry.Get() : Batch.Unit;
    }

    /** 导入顺序不作为材质语义。固定母件必须具备双层 PBR 槽，缺槽时拒绝发布。 */
    static bool ResolveSlots(FBatch& Batch, const TMap<FString, UMaterialInterface*>& Finishes)
    {
        bool bHasShell = false;
        for (const FStaticMaterial& Slot : Batch.Unit->GetStaticMaterials())
        {
            UMaterialInterface* Override = nullptr;
            if (Slot.MaterialSlotName == TEXT("LL_Facade_AB"))
            {
                bHasShell = true;
                Override = Batch.Material;
            }
            else if (Slot.MaterialSlotName == TEXT("LL_Glazing"))
                Override = Finishes.FindRef(TEXT("glass"));
            else if (Slot.MaterialSlotName == TEXT("LL_Lumina"))
                Override = Finishes.FindRef(TEXT("light"));
            if (!IsValid(Override)) return false;
            Batch.SlotOverrides.Add(Override);
        }
        return bHasShell;
    }
}

int32 UCityBuildingLibrary::SealStreetSeams(AActor* Executor, const TArray<UStaticMeshComponent*>& Surfaces)
{
    if (!CityBuilding::InPlay(Executor) || Surfaces.IsEmpty()) return 0;
    UStaticMesh* Wedge = CityBuilding::UnitMesh(TEXT("wedge"));
    UStaticMesh* Cube = CityBuilding::UnitMesh(TEXT("box"));
    int32 Count = 0;
    for (UStaticMeshComponent* Surface : Surfaces)
    {
        if (!IsValid(Surface) || Surface->GetOwner() != Executor || (Surface->GetStaticMesh() != Wedge && Surface->GetStaticMesh() != Cube)
            || !Surface->IsCollisionEnabled() || Surface->IsSimulatingPhysics()) continue;
        UInstancedStaticMeshComponent* Instanced = Cast<UInstancedStaticMeshComponent>(Surface);
        const int32 Num = Instanced ? Instanced->GetInstanceCount() : 1;
        for (int32 Index = 0; Index < Num; ++Index)
        {
            FBodyInstance* Body = Surface->GetBodyInstance(NAME_None, false, Instanced ? Index : INDEX_NONE);
            if (!Body || !Body->IsValidBodyInstance()) continue;
            // 每次从实际渲染变换重新求值，重复回放不累加。铺装高度不变。
            FTransform Contact = Surface->GetComponentTransform();
            if (Instanced && !Instanced->GetInstanceTransform(Index, Contact, true)) continue;
            const FVector Scale = Contact.GetScale3D();
            if (Scale.X <= 0. || Scale.Y <= 0.) continue;
            const bool bTriangle = Surface->GetStaticMesh() == Wedge;
            constexpr double MarginCm = .04;
            FVector PhysicsScale = Scale + FVector(2.*MarginCm/100., 2.*MarginCm/100., 0.);
            if (bTriangle)
            {
                // 细长楔块的宽、深各加同一个数会旋转斜边，使尖端向内缩，造成射线漏检。
                // 楔形原点在斜边中点，绕实际内心等比扩展三条边。极尖端限制在 1.2 cm 内。
                const double W = Scale.X*100., D = Scale.Y*100.;
                const double Inradius = W*D/(W+D+FMath::Sqrt(W*W+D*D));
                const double Growth = FMath::Min(MarginCm/Inradius, 1.2/FMath::Max(W,D));
                PhysicsScale = FVector(Scale.X*(1.+Growth), Scale.Y*(1.+Growth), Scale.Z);
                const FVector Offset = FVector(.5*W-Inradius, .5*D-Inradius, 0.)*Growth;
                Contact.AddToTranslation(Contact.GetRotation().RotateVector(Offset));
            }
            Body->UpdateBodyScale(PhysicsScale, true);
            Body->SetBodyTransform(Contact, ETeleportType::TeleportPhysics, false);
            ++Count;
        }
    }
    return Count;
}

int32 UCityBuildingLibrary::AssembleBuilding(AActor* Executor, UStaticMeshComponent* Anchor,
    FVector Base, float Heading, const FString& Modules,
    const TMap<FString, UMaterialInterface*>& Finishes, bool bCollision)
{
    using namespace CityBuilding;
    const bool bTrial = !Anchor;
    if (!InPlay(Executor) || !IsInGameThread() || Base.ContainsNaN() || !FMath::IsFinite(Heading)
        || Modules.Len() > 3000000 || (!bTrial && (!IsValid(Anchor) || Anchor->GetOwner() != Executor)))
        return -1;
    TArray<TSharedPtr<FJsonValue>> Rows;
    if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Modules), Rows)
        || !Rows.Num() || Rows.Num() > 24000)
        return -2;
    TMap<FString,UStaticMesh*> Units;
    TArray<FBatch> Batches;
    for (const TSharedPtr<FJsonValue>& Value : Rows)
    {
        const TArray<TSharedPtr<FJsonValue>>* Row = nullptr;
        if (!Value || !Value->TryGetArray(Row) || (Row->Num() != 12 && Row->Num() != 14 && Row->Num() != 15 && Row->Num() != 16)) return -3;
        FString Role, Shape;
        bool bSolid = false;
        if (!(*Row)[1]->TryGetString(Role) || !(*Row)[2]->TryGetString(Shape)
            || !(*Row)[11]->TryGetBool(bSolid)) return -3;
        const bool bRoom = Role == TEXT("room");
        const bool bPanel = Shape == TEXT("panel") || Shape == TEXT("jamb") || Shape == TEXT("cap");
        if ((Row->Num() == 16) != bPanel || bPanel != Role.StartsWith(TEXT("ip_"), ESearchCase::CaseSensitive)) return -3;
        const bool bFacade = Role == TEXT("facade");
        const bool bProxy = Role == TEXT("detail_proxy");
        const bool bDetail = bProxy || Role == TEXT("detail");
        if (bDetail != Shape.StartsWith(TEXT("detail:"), ESearchCase::CaseSensitive) || (bProxy && !bSolid)) return -3;
        const bool bStreet = Role.StartsWith(TEXT("street:"), ESearchCase::CaseSensitive);
        const bool bPaving = Role.StartsWith(TEXT("street:p"), ESearchCase::CaseSensitive);
        if (bFacade != Shape.StartsWith(TEXT("kit:"), ESearchCase::CaseSensitive)) return -3;
        if ((Row->Num() == 15) != bRoom || (bRoom && (bSolid || Shape != TEXT("box")))) return -3;
        double V[7];
        for (int32 Axis = 0; Axis != 7; ++Axis)
        {
            if (!(*Row)[3+Axis]->TryGetNumber(V[Axis]) || !FMath::IsFinite(V[Axis])
                || FMath::Abs(V[Axis]) > 100000. || (Axis >= 3 && Axis < 6 && V[Axis] < 0.1))
                return -4;
        }
        UStaticMesh*& Unit = Units.FindOrAdd(Shape);
        if (!Unit) Unit = UnitMesh(Shape);
        // 独占 UV 贴图按母件分配，共用平铺饰面仍按角色取材质。
        UMaterialInterface* Mat = bDetail ? nullptr : Finishes.FindRef(bFacade && Finishes.Contains(Shape) ? Shape : Role);
        if (!IsValid(Unit) || (!bDetail && !IsValid(Mat))) return -5;
        const bool bCollide = !bTrial && bSolid && bCollision;
        FBatch* Batch = Batches.FindByPredicate([&](const FBatch& B)
        {
            return B.Unit == Unit && B.Material == Mat && B.bCollide == bCollide
                && B.bStreet == bStreet && B.bPaving == bPaving && B.bProxy == bProxy;
        });
        if ((bFacade || bDetail) && (V[3] != 100. || V[4] != 100. || V[5] != 100.)) return -4;
        if (!Batch)
        {
            Batch = &Batches.Add_GetRef(FBatch{Unit, Mat, bCollide, bStreet, bPaving, bProxy, {}, {}, {}, {}});
            if (bFacade && !ResolveSlots(*Batch, Finishes)) return -8;
        }
        // 门套的长轴朝上，复用墙板的同一展开与端部截面。
        const bool bJamb = Shape == TEXT("jamb");
        const FVector Size = bJamb ? FVector(V[5],V[4],V[3]) : FVector(V[3],V[4],V[5]);
        // 坡面切为直角三角形，复用已有三棱柱与碰撞。仅屋面允许额外的俯仰角和滚转角。
        double Pitch = bJamb ? 90. : 0., Roll = 0.;
        if (Row->Num() == 14)
        {
            if (Role != TEXT("roof") || Shape != TEXT("wedge")
                || !(*Row)[12]->TryGetNumber(Pitch) || !(*Row)[13]->TryGetNumber(Roll)
                || !FMath::IsFinite(Pitch) || !FMath::IsFinite(Roll)
                || FMath::Abs(Pitch) >= 90. || FMath::Abs(Roll) >= 90.) return -4;
        }
        Batch->Local.Emplace(FRotator(Pitch,V[6],Roll), FVector(V[0],V[1],V[2]), Size / 100.);
        if (bPanel)
        {
            for (int32 Index = 12; Index < 16; ++Index)
            {
                double Param;
                if (!(*Row)[Index]->TryGetNumber(Param) || !FMath::IsFinite(Param) || FMath::Abs(Param)>1024.) return -4;
                Batch->WallUV.Add(static_cast<float>(Param));
            }
        }
        if (bRoom)
        {
            Batch->RoomData.Add(static_cast<float>(V[3]));
            Batch->RoomData.Add(static_cast<float>(V[5]));
            for (int32 Index = 12; Index < 15; ++Index)
            {
                double Data;
                if (!(*Row)[Index]->TryGetNumber(Data) || !FMath::IsFinite(Data) ||
                    Data < 0. || Data > (Index == 12 ? 7. : Index == 13 ? 2. : 1.)) return -4;
                Batch->RoomData.Add(static_cast<float>(Data));
            }
        }
    }
    TArray<UInstancedStaticMeshComponent*> Created;
    int32 Count = 0;
    for (const FBatch& Batch : Batches)
    {
        UInstancedStaticMeshComponent* Mesh = NewObject<UInstancedStaticMeshComponent>(Executor, NAME_None, RF_Transient);
        Created.Add(Mesh);
        Mesh->ComponentTags.Add(bTrial ? TrialTag : PermanentTag);
        if (Batch.bStreet) Mesh->ComponentTags.Add(StreetTag);
        if (Batch.bPaving) Mesh->ComponentTags.Add(PavingTag);
        Mesh->SetMobility(EComponentMobility::Movable);
        Mesh->SetCanEverAffectNavigation(false);
        UStaticMesh* RenderUnit = bTrial ? Batch.Unit : DistrictUnit(Batch);
        Mesh->SetStaticMesh(RenderUnit);
        if (RenderUnit != Batch.Unit)
        {
            Mesh->ComponentTags.Add(FName(TEXT("WuchangNanite")));
            Mesh->SetAffectDistanceFieldLighting(false);
            Mesh->SetVisibleInRayTracing(false);
        }
        // 精模沿用导入时已核验的全部材质槽。独立碰撞壳不可投影或遮挡可见几何。
        if (!Batch.Material) Mesh->ComponentTags.Add(FName(TEXT("LiveLayoutCityDetail")));
        if (Batch.bProxy)
        {
            Mesh->SetVisibility(false, false);
            Mesh->SetHiddenInGame(true);
            Mesh->SetCastShadow(false);
            Mesh->SetAffectDistanceFieldLighting(false);
            Mesh->SetVisibleInRayTracing(false);
        }
        if (Batch.SlotOverrides.Num())
        {
            for (int32 Index = 0; Index < Batch.SlotOverrides.Num(); ++Index)
                Mesh->SetMaterial(Index, Batch.SlotOverrides[Index]);
        }
        else if (Batch.Material)
        {
            Mesh->SetMaterial(0, Batch.Material);
        }
        Mesh->SetCollisionProfileName(Batch.bCollide ? FName(TEXT("BlockAllDynamic")) : FName(TEXT("NoCollision")));
        Mesh->SetGenerateOverlapEvents(false);
        // 定位框使用建筑包围盒大小。子实例只继承位移和旋转，不能再次乘包围盒的非均匀缩放。
        if (Anchor)
        {
            Mesh->SetupAttachment(Anchor);
            Mesh->SetAbsolute(false, false, true);
            Mesh->SetRelativeLocation(Anchor->GetComponentTransform().InverseTransformPosition(Base));
        }
        else
        {
            Mesh->SetAbsolute(true, true, true);
            Mesh->SetWorldTransform(FTransform(FRotator(0,Heading,0),Base));
        }
        if (Batch.RoomData.Num())
        {
            Mesh->SetNumCustomDataFloats(5);
            Mesh->SetTranslucentSortPriority(-1);
            Mesh->SetCastShadow(false);
        }
        if (Batch.WallUV.Num())
        {
            Mesh->SetNumCustomDataFloats(4);
            // 贴图密度来自逐实例的实际墙长。仅提高这批可进内墙的预取范围，保留远处 mip 回收。
            Mesh->StreamingDistanceMultiplier = 4.f;
        }
        Mesh->AddInstances(Batch.Local, false, false, false);
        if (Batch.RoomData.Num() || Batch.WallUV.Num())
        {
            const int32 Stride = Batch.WallUV.Num() ? 4 : 5;
            const TArray<float>& InstanceData = Batch.WallUV.Num() ? Batch.WallUV : Batch.RoomData;
            if (InstanceData.Num() != Stride * Batch.Local.Num()) return -7;
            for (int32 Instance = 0; Instance < Batch.Local.Num(); ++Instance)
            {
                if (!Mesh->SetCustomData(Instance, MakeArrayView(InstanceData.GetData()+Stride*Instance,Stride), false))
                {
                    for (UInstancedStaticMeshComponent* Other : Created) Other->DestroyComponent();
                    return -7;
                }
            }
        }
        Mesh->RegisterComponent();
        if (!Mesh->IsRegistered() || Mesh->GetInstanceCount() != Batch.Local.Num())
        {
            for (UInstancedStaticMeshComponent* Other : Created) Other->DestroyComponent();
            return -6;
        }
        Count += Mesh->GetInstanceCount();
    }
    if (Anchor)
    {
        Anchor->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Anchor->SetVisibility(false, false);
        Anchor->SetCastShadow(false);
    }
    return Count;
}

UStaticMeshComponent* UCityBuildingLibrary::PreviewFacade(AActor* Executor, UStaticMesh* Unit,
    FVector Location, float Heading, FVector Scale)
{
    if (!CityBuilding::InPlay(Executor) || !IsValid(Unit) || Location.ContainsNaN() ||
        Scale.ContainsNaN() || !FMath::IsFinite(Heading) || Scale.GetAbsMin() < 1.e-8) return nullptr;
    const FString Path = Unit->GetPathName();
    if (!Path.StartsWith(TEXT("/Game/AI_layout/RainLibrary/SM_RL_")) &&
        !Path.StartsWith(TEXT("/Game/AI_layout/RainCrossing/Modules/SM_Rain_"))) return nullptr;
    // 每次只临时展示当前楼，复用原网格。保持符号缩放和多槽材质，避免以立方体占位覆盖第一个槽。
    UStaticMeshComponent* Mesh = NewObject<UStaticMeshComponent>(Executor, NAME_None, RF_Transient);
    Mesh->ComponentTags.Add(CityBuilding::TrialTag);
    Mesh->SetMobility(EComponentMobility::Movable);
    Mesh->SetCanEverAffectNavigation(false);
    Mesh->SetStaticMesh(Unit);
    Mesh->SetCollisionProfileName(FName(TEXT("NoCollision")));
    Mesh->SetGenerateOverlapEvents(false);
    Mesh->SetAbsolute(true, true, true);
    Mesh->SetWorldTransform(FTransform(FRotator(0,Heading,0), Location, Scale));
    Mesh->RegisterComponent();
    if (!Mesh->IsRegistered() || Mesh->GetStaticMesh() != Unit)
    {
        Mesh->DestroyComponent();
        return nullptr;
    }
    return Mesh;
}

int32 UCityBuildingLibrary::ClearBuildings(AActor* Executor, bool bTrial)
{
    if (!CityBuilding::InPlay(Executor)) return 0;
    TInlineComponentArray<UStaticMeshComponent*> Comps(Executor);
    int32 Count = 0;
    for (UStaticMeshComponent* Mesh : Comps)
    {
        if (IsValid(Mesh) && Mesh->ComponentHasTag(bTrial ? CityBuilding::TrialTag : CityBuilding::PermanentTag))
        {
            const auto* Instances = Cast<UInstancedStaticMeshComponent>(Mesh);
            Count += Instances ? Instances->GetInstanceCount() : 1;
            Mesh->DestroyComponent();
        }
    }
    return Count;
}

int32 UCityBuildingLibrary::CountBuildingInstances(AActor* Executor, bool bTrial)
{
    if (!CityBuilding::InPlay(Executor)) return 0;
    TInlineComponentArray<UStaticMeshComponent*> Comps(Executor);
    int32 Count = 0;
    for (const UStaticMeshComponent* Mesh : Comps)
        if (IsValid(Mesh) && Mesh->IsRegistered()
            && Mesh->ComponentHasTag(bTrial ? CityBuilding::TrialTag : CityBuilding::PermanentTag))
        {
            const auto* Instances = Cast<UInstancedStaticMeshComponent>(Mesh);
            Count += Instances ? Instances->GetInstanceCount() : 1;
        }
    return Count;
}
