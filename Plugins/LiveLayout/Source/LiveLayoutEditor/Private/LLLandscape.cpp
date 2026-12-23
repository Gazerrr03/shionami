#include "LLLandscape.h"
#include "Editor.h"
#include "EngineUtils.h"
#include "Engine/Texture2D.h"
#include "Landscape.h"
#include "LandscapeInfo.h"
#include "LandscapeEdit.h"
#include "LandscapeEditLayer.h"
#include "LandscapeComponent.h"
#include "LandscapeHeightfieldCollisionComponent.h"
#include "LevelUtils.h"
#include "DrawDebugHelpers.h"
#include "ScopedTransaction.h"
#include "Misc/PackageName.h"

namespace
{
    // 组件以原始地形和网格点定位。PIE 的 LandscapeGuid 可能被实例化。只在指定世界查找同一个原始地形的同一组件。
    ULandscapeComponent* FindPatch(UWorld* W,const FLLShape& S)
    {
        ULandscapeComponent* Match=nullptr;
        if (W && S.IsLandscape()) for(TActorIterator<ALandscapeProxy> It(W);It;++It)
        {
            if(It->GetLandscapeGuid()!=S.SourceLandscape && It->GetOriginalLandscapeGuid()!=S.SourceLandscape)continue;
            for(auto C:It->LandscapeComponents)
                if (IsValid(C) && C->IsRegistered() && C->GetSectionBase()==S.SourceSection)
                {
                    if (Match) return nullptr;
                    Match=C;
                }
        }
        return Match;
    }

    bool Writable(const UObject* Object)
    {
        if(!Object)return false;
        FString File;
        return !FPackageName::DoesPackageExist(Object->GetPackage()->GetName(),&File) || !IFileManager::Get().IsReadOnly(*File);
    }

    // 明确区分合成地表和目标图层。增量只叠加到顶层，不把底下的山形烘进顶层。
    bool ReadPatch(UWorld* W,ULandscapeComponent* C,FLLItem& Item,FString& Label,TArray<uint16>& Raw,FString& Error)
    {
        auto Fail=[&](const TCHAR* Message){Error=Message;return false;};
        if (!GEditor || !W || W!=GEditor->GetEditorWorldContext().World() || !C || C->GetWorld()!=W || !C->IsRegistered())
            return Fail(TEXT("请选择当前关卡已加载的原生地形组件"));
        auto* Proxy=C->GetLandscapeProxy();
        auto* Land=C->GetLandscapeActor();
        ULandscapeInfo* Info=Land?Land->GetLandscapeInfo():nullptr;
        if (!Proxy || !Info || !C->GetCollisionComponent() || Proxy->GetLevel()!=W->GetCurrentLevel() ||
            FLevelUtils::IsLevelLocked(W->GetCurrentLevel()) || Proxy->IsLockLocation() || !Writable(Proxy) || !Writable(Land) || !Writable(W->GetCurrentLevel()))
            return Fail(TEXT("请检查目标地形所在关卡、读写权限、位置锁及碰撞"));
        if(!Land->IsUpToDate()) return Fail(TEXT("Landscape 正在合成图层，请稍后再试"));
        if(C->ComponentHasVisibilityPainted() || Proxy->IsNaniteEnabled() || C->CollisionMipLevel!=0 || C->SimpleCollisionMipLevel!=0)
            return Fail(TEXT("支持无洞、全精度碰撞且未开启 Nanite 的地形组件"));
        const auto Layers=Land->GetEditLayers();
        auto* Top=Layers.IsEmpty()?nullptr:Layers.Last();
        if (!Top || Top->IsLocked() || !Top->IsVisible() || !Top->SupportsEditingTools() ||
            !FMath::IsNearlyEqual(Top->GetAlphaForTargetType(ELandscapeToolTargetType::Heightmap),1.f) ||
            !C->GetLayerData(Top->GetGuid()) || !Writable(C->GetHeightmap(Top->GetGuid())) || !Writable(C->GetHeightmap(false)))
            return Fail(TEXT("需要可见、可写、未锁定、强度 1 的普通顶层"));
        const int N=C->ComponentSizeQuads;
        const FIntPoint Origin=C->GetSectionBase();
        const FTransform Frame=Land->LandscapeActorToWorld();
        const FVector Scale=Frame.GetScale3D();
        if (N<2 || N>255 || Frame.ContainsNaN() || !Frame.GetRotation().IsIdentity(1.e-6) ||
            Scale.GetMin()<=.01 || Scale.Z>1800. || Scale.X*N>999999. || Scale.Y*N>999999.)
            return Fail(TEXT("仅支持正向、未旋转、每边最多 255 格的地形组件"));
        auto Read=[&](FGuid Guid,TArray<uint16>& Values)
        {
            Values.SetNumZeroed((N+1)*(N+1));
            FLandscapeEditDataInterface Data(Info,Guid,false);
            Data.GetHeightDataFast(Origin.X,Origin.Y,Origin.X+N,Origin.Y+N,Values.GetData(),N+1);
        };
        TArray<uint16> Merged;
        Read(FGuid(),Merged);
        Read(Top->GetGuid(),Raw);
        FLLShape S;
        S.SourceSection=Origin;
        S.SourceLandscape=Land->GetLandscapeGuid();
        S.SourceLayer=Top->GetGuid();
        S.Id=Item.Shape.Id.IsValid()?Item.Shape.Id:FGuid::NewGuid();
        S.Cells=N;
        const double X=N*Scale.X*.5,Y=N*Scale.Y*.5;
        S.Points={{-X,-Y},{X,-Y},{X,Y},{-X,Y}};
        S.Height=256.*Scale.Z+1000.;
        S.VerticalUnit=Scale.Z/128.;
        S.SourceHash=FCrc::MemCrc32(Raw.GetData(),Raw.Num()*sizeof(uint16));
        for(uint16 Value:Merged) S.Elevation.Add((int32(Value)-32768)*S.VerticalUnit);
        Item.Pose=FTransform(Frame.TransformPosition(FVector(Origin.X+N*.5,Origin.Y+N*.5,0.))-FVector(0,0,S.Height));
        Item.Shape=MoveTemp(S);
        Label=Top->GetLayerName().ToString();
        Error.Reset();
        return true;
    }
}

bool FLLLandscape::Select(UWorld* W,const FHitResult& Hit,FString& Error)
{
    auto* P=Cast<ALandscapeProxy>(Hit.GetActor());
    ULandscapeComponent* C=nullptr;
    if(P && !GEditor->PlayWorld)
        for(auto Tile:P->LandscapeComponents)
            if (Tile && Tile->GetCollisionComponent()==Hit.GetComponent()) {C=Tile;break;}
    FLLItem Item;
    TArray<uint16> Raw;
    if (!ReadPatch(W,C,Item,LayerLabel,Raw,Error))return false;
    Selected=MoveTemp(Item);
    return true;
}

bool FLLLandscape::Contains(const FHitResult& Hit) const
{
    auto* P=Cast<ALandscapeProxy>(Hit.GetActor());
    if (!P || !Selected || P->GetLandscapeGuid()!=Selected->Shape.SourceLandscape)return false;
    for(auto C:P->LandscapeComponents)
        if(C && C->GetCollisionComponent()==Hit.GetComponent())return C->GetSectionBase()==Selected->Shape.SourceSection;
    return false;
}

bool FLLLandscape::Refresh(UWorld* W,FString& Error)
{
    if (!Selected) return false;
    FLLItem Now=Selected.GetValue();
    TArray<uint16> Raw;
    if(!ReadPatch(W,FindPatch(W,Now.Shape),Now,LayerLabel,Raw,Error))return false;
    if (Now.Shape.SourceLayer!=Selected->Shape.SourceLayer || Now.Shape.Cells!=Selected->Shape.Cells || !Now.Pose.Equals(Selected->Pose))
    {Error=TEXT("地形、范围或顶层已切换，请重新选区");return false;}
    Selected=MoveTemp(Now);
    return true;
}

FString FLLLandscape::Summary() const
{
    if(!Selected)return TEXT("点选原生地形组件\n保留外圈，试跑可改内部");
    const auto& S=Selected->Shape;
    return FString::Printf(TEXT("图层  %s\n范围  %d, %d · %d × %d 格"),*LayerLabel.Left(20),S.SourceSection.X,S.SourceSection.Y,S.Cells,S.Cells);
}

void FLLLandscape::Outline(UWorld* W) const
{
    if(!Selected || !W)return;
    const auto& S=Selected->Shape;
    const int N=S.Cells;
    auto At=[&](int I,int J){return Selected->Pose.TransformPosition(S.SamplePoint(I,J))+FVector(0,0,3);};
    for(int I=0;I<N;++I) for(int Edge:{0,N})
    {
        DrawDebugLine(W,At(I,Edge),At(I+1,Edge),FColor(255,221,0),false,-1,1,2);
        DrawDebugLine(W,At(Edge,I),At(Edge,I+1),FColor(255,221,0),false,-1,1,2);
    }
}

bool FLLLandscape::Install(UWorld* PIE,FString& Error) const
{
    if (!Selected) return true;
    if (!GEditor || !PIE || PIE!=GEditor->PlayWorld || PIE->WorldType!=EWorldType::PIE)return false;
    auto* C=FindPatch(PIE,Selected->Shape);
    auto* Collision=C?C->GetCollisionComponent():nullptr;
    if (!C || !Collision || !Collision->IsRegistered() || C->ComponentSizeQuads!=Selected->Shape.Cells || Collision->GetWorld()!=PIE)
    {Error=TEXT("试玩副本没有加载同一地形组件，已停止试跑");return false;}
    FActorSpawnParameters Params;
    Params.ObjectFlags=RF_Transient;
    Params.SpawnCollisionHandlingOverride=ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
    auto* Patch=PIE->SpawnActor<ALLBlock>(ALLBlock::StaticClass(),Selected->Pose,Params);
    if (!Patch || !Patch->ApplyShape(Selected->Shape))
    {
        if(Patch)PIE->DestroyActor(Patch);
        Error=TEXT("试玩地形创建失败，保留原始地表");return false;
    }
    Collision->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    C->SetHiddenInGame(true);
    return true;
}

bool FLLLandscape::Compatible(const FLLItem& Before,const FLLItem& After)
{
    auto S=Before.Shape;
    const int N=S.Cells;
    if (!S.IsLandscape() || N<2 || N>255 || S.Elevation.Num()!=(N+1)*(N+1) ||
        After.Shape.Elevation.Num()!=S.Elevation.Num() || !Before.Pose.Equals(After.Pose,1.e-5))return false;
    for (int I=0;I<=N;++I)
        for(int K:{I,I+N*(N+1),I*(N+1),I*(N+1)+N})
            if (!FMath::IsNearlyEqual(S.Elevation[K],After.Shape.Elevation[K],.00001))return false;
    S.Elevation=After.Shape.Elevation;
    return S==After.Shape;
}

bool FLLLandscape::Write(UWorld* W,const FLLItem& Before,const FLLItem& After,FString& Error)
{
    if(!GEditor || GEditor->PlayWorld || GEditor->IsPlaySessionRequestQueued() || !Compatible(Before,After))
    {Error=TEXT("地形仅支持修改已选范围内部的高度");return false;}
    auto* C=FindPatch(W,Before.Shape);
    FLLItem Now=Before;
    FString Label;
    TArray<uint16> Raw;
    if(!ReadPatch(W,C,Now,Label,Raw,Error))return false;
    if (!Before.Same(Now)) {Error=TEXT("地形原件、碰撞范围或图层已改变，请保留编辑版并重新取样");return false;}
    const TArray<uint16> Original=Raw;
    const auto& S=Now.Shape;
    const int N=S.Cells;
    const int X=S.SourceSection.X,Y=S.SourceSection.Y;
    auto* Land=C->GetLandscapeActor();
    int X1=N,Y1=N,X2=0,Y2=0;
    for (int J=1;J<N;++J) for(int I=1;I<N;++I)
    {
        const int K=J*(N+1)+I;
        const double Delta=(After.Shape.Elevation[K]-S.Elevation[K])/S.VerticalUnit;
        if(!FMath::IsFinite(Delta) || FMath::Abs(Delta)>65535. || !FMath::IsNearlyEqual(Delta,FMath::RoundToDouble(Delta),.0001))
        {Error=TEXT("高度超出地形编码范围");return false;}
        const int Change=FMath::RoundToInt(Delta);
        if (!Change)continue;
        const int Value=int(Raw[K])+Change;
        if(Value<0 || Value>65535){Error=TEXT("目标图层高度超限，已取消整笔");return false;}
        Raw[K]=uint16(Value);
        X1=FMath::Min(I,X1);Y1=FMath::Min(J,Y1);X2=FMath::Max(I,X2);Y2=FMath::Max(J,Y2);
    }
    if(X2<X1 || Y2<Y1) {Error=TEXT("没有高度变化");return false;}
    FScopedTransaction Edit(FText::FromString(TEXT("LiveLayout · 雕刻原生地形")));
    C->Modify();
    C->GetHeightmap(S.SourceLayer)->Modify();
    // 局部写入后立即回读全组件。异常时先还原同一矩形，保留无法确认恢复的事务供人工撤销。
    auto StoreAndCheck=[&](const TArray<uint16>& Values)
    {
        {
            FLandscapeEditDataInterface Data(Land->GetLandscapeInfo(),S.SourceLayer,true);
            Data.SetHeightData(X+X1,Y+Y1,X+X2,Y+Y2,Values.GetData()+Y1*(N+1)+X1,N+1,true);
            Data.Flush();
        }
        TArray<uint16> Saved;
        Saved.SetNumZeroed(Values.Num());
        FLandscapeEditDataInterface Read(Land->GetLandscapeInfo(),S.SourceLayer,false);
        Read.GetHeightDataFast(X,Y,X+N,Y+N,Saved.GetData(),N+1);
        return Saved==Values;
    };
    const bool bVerified=StoreAndCheck(Raw);
    const bool bRecovered=!bVerified && StoreAndCheck(Original);
    Land->RequestLayersContentUpdateForceAll(ELandscapeLayerUpdateMode::Update_Heightmap_All,true);
    GEditor->RedrawLevelEditingViewports();
    if(!bVerified)
    {
        if(bRecovered)Edit.Cancel();
        Error=bRecovered?TEXT("图层读回不一致，已自动恢复原图层"):TEXT("图层恢复未能核实，请立即撤销并检查原件");
        return false;
    }
    Error.Reset();
    return true;
}

FString FLLLandscape::Describe(const FLLItem& Before,const FLLItem& After)
{
    int Count=0;
    double Rise=0.,Fall=0.;
    const auto& S=Before.Shape;
    for (int I=0;I<S.Elevation.Num() && I<After.Shape.Elevation.Num();++I)
    {
        const double Delta=After.Shape.Elevation[I]-S.Elevation[I];
        if(FMath::Abs(Delta)>.0001) ++Count;
        Rise=FMath::Max(Rise,Delta); Fall=FMath::Min(Fall,Delta);
    }
    return FString::Printf(TEXT("原生地形  %d, %d   ·   %d 个格点\n抬升 %.1f cm    降低 %.1f cm\n仅写入原图层，采纳前将校验原件"),S.SourceSection.X,S.SourceSection.Y,Count,Rise,-Fall);
}
