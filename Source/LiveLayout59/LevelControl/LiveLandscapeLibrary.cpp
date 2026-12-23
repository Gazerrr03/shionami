#include "LevelControl/LiveLandscapeLibrary.h"

#if WITH_EDITOR
#include "Editor.h"
#include "EngineUtils.h"
#include "Landscape.h"
#include "LandscapeInfo.h"
#include "LandscapeDataAccess.h"
#include "LandscapeEdit.h"

namespace LiveTerrain
{
    // 不依赖可复制、可伪造的标签、名称或外部 id 判断所有权。
    static TWeakObjectPtr<ALandscape> Owned;
    static FString DesignId;

    static bool ValidWorld(UWorld* World)
    {
        return IsInGameThread() && IsValid(World) && GEditor && World == GEditor->GetEditorWorldContext().World()
            && World->WorldType == EWorldType::Editor && World->GetOutermost()->GetName()==TEXT("/Game/AI_layout/level/NewMap");
    }

    static ALandscape* Managed(UWorld* World)
    {
        ALandscape* Actor = Owned.Get();
        return Actor && Actor->GetWorld()==World && Actor->HasAnyFlags(RF_Transient) ? Actor : nullptr;
    }

    static bool CanImport(int32 Size)
    {
        return Size == 64 || Size == 127 || Size == 253 || Size == 505;
    }
}
#endif

FLiveLandscapeGrid ULiveLandscapeLibrary::ReadTerrain(UWorld* EditorWorld, bool bReadHeights)
{
    FLiveLandscapeGrid Grid;
#if WITH_EDITOR
    using namespace LiveTerrain;
    // 播放时只读原编辑器地形，避开游戏世界的运行时网格和 Python 编辑接口限制。
    if (IsInGameThread() && GEditor && EditorWorld && EditorWorld==GEditor->PlayWorld)
        EditorWorld=GEditor->GetEditorWorldContext().World();
    if (!ValidWorld(EditorWorld))
    {
        Grid.Error=TEXT("请打开本工程的 NewMap 编辑器世界。");
        return Grid;
    }
    ALandscape* Terrain=nullptr;
    TSet<FGuid> Guids;
    for (TActorIterator<ALandscapeProxy> It(EditorWorld); It; ++It)
    {
        if (!IsValid(*It)) continue;
        Guids.Add(It->GetLandscapeGuid());
        if (ALandscape* Root=Cast<ALandscape>(*It)) Terrain=Root;
    }
    if (!Guids.Num()) return Grid;
    Grid.bPresent=true;
    Grid.bManaged=Managed(EditorWorld)!=nullptr;
    if (Guids.Num()!=1 || !Terrain)
    {
        Grid.Error=TEXT("检测到多个地形或缺少地形主对象，请只加载一张完整的 Landscape。");
        return Grid;
    }
    Grid.TerrainId=Grid.bManaged ? DesignId : Terrain->GetLandscapeGuid().ToString(EGuidFormats::Digits);
    if (!Terrain->IsUpToDate())
    {
        Grid.bPending=true;
        return Grid;
    }
    if (!bReadHeights) return Grid;
    ULandscapeInfo* Info=Terrain->GetLandscapeInfo();
    int32 X0=0,Y0=0,X1=0,Y1=0;
    if (!Info || !Info->GetLandscapeExtent(X0,Y0,X1,Y1) || Info->ComponentSizeQuads<=0)
    {
        Grid.Error=TEXT("地形没有有效的已加载组件。");
        return Grid;
    }
    const int64 W=int64(X1)-X0+1, H=int64(Y1)-Y0+1;
    const int32 N=Info->ComponentSizeQuads;
    if (W<2 || H<2 || W>2049 || H>2049 || (W-1)%N || (H-1)%N || (W-1)*(H-1)!=int64(N)*N*Info->XYtoComponentMap.Num())
    {
        Grid.Error=TEXT("需要完整矩形地形，每边不超过 2049 个顶点。请先加载全部区域。");
        return Grid;
    }
    const FTransform Frame=Terrain->LandscapeActorToWorld();
    const FVector Scale=Frame.GetScale3D();
    if (Frame.ContainsNaN() || !Frame.GetRotation().IsIdentity(1.e-7) || Scale.X<=0. || Scale.Z<=0. || !FMath::IsNearlyEqual(Scale.X,Scale.Y,1.e-5))
    {
        Grid.Error=TEXT("请使用正向、无旋转、XY 等间距的 Landscape。");
        return Grid;
    }
    Grid.Origin=Frame.TransformPosition(FVector(X0,Y0,0.));
    Grid.Spacing=Scale.X;
    Grid.Columns=int32(W);
    Grid.Rows=int32(H);
    // 明确空 GUID，读取所有可见编辑层的合成输出，避免只导出当前笔刷所在层。
    TArray<uint16> Samples;
    Samples.SetNumZeroed(Grid.Columns*Grid.Rows);
    FLandscapeEditDataInterface Data(Info,FGuid(),false);
    Data.GetHeightDataFast(X0,Y0,X1,Y1,Samples.GetData(),Grid.Columns);
    Grid.Heights.Reserve(Samples.Num());
    for (uint16 Sample : Samples)
        Grid.Heights.Add(Grid.Origin.Z+Scale.Z*LandscapeDataAccess::GetLocalHeight(Sample));
    if (!Terrain->IsUpToDate())
    {
        Grid.Heights.Reset();
        Grid.bPending=true;
    }
#else
    Grid.Error=TEXT("仅编辑器可读取 Landscape。");
#endif
    return Grid;
}

FLiveLandscapeGrid ULiveLandscapeLibrary::SetTemporaryTerrain(UWorld* EditorWorld, bool bClear, const FString& TerrainId,
    FVector Origin, double Spacing, int32 Columns, int32 Rows, const TArray<double>& Heights)
{
    FLiveLandscapeGrid Grid=ReadTerrain(EditorWorld,false);
#if WITH_EDITOR
    using namespace LiveTerrain;
    if (GEditor && (GEditor->PlayWorld || GEditor->IsPlaySessionRequestQueued()))
    {
        Grid.Error=TEXT("请先结束播放，再修改地形。");
        return Grid;
    }
    if (!ValidWorld(EditorWorld)) return Grid;
    ALandscape* Previous=Managed(EditorWorld);
    if (bClear)
    {
        if (Previous && !EditorWorld->DestroyActor(Previous,false,false))
        {
            Grid.Error=TEXT("无法撤下工具地形。");
            return Grid;
        }
        Owned.Reset();
        DesignId.Reset();
        return ReadTerrain(EditorWorld,false);
    }
    if (!Grid.Error.IsEmpty()) return Grid;
    if (Grid.bPresent && !Previous)
    {
        Grid.Error=TEXT("已有手工 Landscape，仅支持读取。未覆盖或叠加临时地形。");
        return Grid;
    }
    if (Grid.bPending || TerrainId.IsEmpty() || TerrainId.Len()>160 || !CanImport(Columns) || !CanImport(Rows)
        || Heights.Num()!=Columns*Rows || Origin.ContainsNaN() || !FMath::IsFinite(Spacing)
        || Spacing<1. || Spacing>100000. || FMath::Abs(Origin.X)>1.e8 || FMath::Abs(Origin.Y)>1.e8)
    {
        Grid.Error=TEXT("地形更新中或网格参数无效。支持 64、127、253、505 个顶点。");
        return Grid;
    }
    double Low=Heights[0], High=Low;
    for (double H : Heights)
    {
        if (!FMath::IsFinite(H) || FMath::Abs(H)>1.e7)
        {
            Grid.Error=TEXT("地形高度超出范围。");
            return Grid;
        }
        Low=FMath::Min(H,Low);
        High=FMath::Max(H,High);
    }
    // 高度编码以中点为基准，按实际起伏选择 Z 缩放，保留修改余量。
    Origin.Z=(Low+High)*.5;
    const double Vertical=FMath::Max(1.,(High-Low)/500.);
    TMap<FGuid,TArray<uint16>> Layers;
    TArray<uint16>& Samples=Layers.Add(FGuid());
    Samples.Reserve(Heights.Num());
    for (double H : Heights)
        Samples.Add(LandscapeDataAccess::GetTexHeight(float((H-Origin.Z)/Vertical)));
    TMap<FGuid,TArray<FLandscapeImportLayerInfo>> Materials;
    Materials.Add(FGuid());
    FActorSpawnParameters Params;
    // ULevel 仅在 PIE 复制同时携带这两个标记的内嵌临时演员，正常保存仍忽略。
    Params.ObjectFlags=RF_Transient|RF_NonPIEDuplicateTransient;
    Params.OverrideLevel=EditorWorld->PersistentLevel;
    Params.bCreateActorPackage=false;
    Params.SpawnCollisionHandlingOverride=ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
    ALandscape* Actor=EditorWorld->SpawnActor<ALandscape>(Origin,FRotator::ZeroRotator,Params);
    if (!Actor)
    {
        Grid.Error=TEXT("无法创建原生地形。");
        return Grid;
    }
    Actor->SetActorRelativeScale3D(FVector(Spacing,Spacing,Vertical));
    Actor->Import(FGuid::NewGuid(),0,0,Columns-1,Rows-1,1,63,Layers,TEXT(""),Materials,
        ELandscapeImportAlphamapType::Additive,TArrayView<const FLandscapeLayer>());
    ULandscapeInfo* Info=Actor->GetLandscapeInfo();
    if (!Info || Info->XYtoComponentMap.Num()!=((Columns-1)/63)*((Rows-1)/63)
        || (Previous && !EditorWorld->DestroyActor(Previous,false,false)))
    {
        EditorWorld->DestroyActor(Actor,false,false);
        Grid.Error=TEXT("原生地形导入失败，已保留上一版。");
        return Grid;
    }
    Actor->SetActorLabel(TEXT("LiveLayout 临时地形"),false);
    Info->UpdateLayerInfoMap(Actor);
    Owned=Actor;
    DesignId=TerrainId;
    GEditor->RedrawLevelEditingViewports();
    return ReadTerrain(EditorWorld,false);
#else
    return Grid;
#endif
}

