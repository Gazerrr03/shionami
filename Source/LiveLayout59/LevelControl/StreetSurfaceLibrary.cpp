#include "LevelControl/StreetSurfaceLibrary.h"

#include "Components/DynamicMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "DynamicMesh/DynamicMeshAttributeSet.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/Actor.h"
#include "Interfaces/Interface_CollisionDataProvider.h"
#include "Materials/MaterialInterface.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

bool UStreetDrapeMeshComponent::GetPhysicsTriMeshData(FTriMeshCollisionData* Data,bool bUseAll)
{
    if (!Data || !Super::GetPhysicsTriMeshData(Data,bUseAll)) return false;
    // 本组件使用连续顶点索引并禁用物理命中 UV 的按角点拆分，保留原始碰撞拓扑。
    if (GetMesh() && Data->Vertices.Num()==GetMesh()->VertexCount())
        for (const auto& Item : BoundaryOffsets)
            if (Data->Vertices.IsValidIndex(Item.Key)) Data->Vertices[Item.Key]+=Item.Value;
    return true;
}

namespace LiveStreetSurface
{
    using namespace UE::Geometry;
    using FRing = TArray<FVector2D, TInlineAllocator<12>>;

    static const FName SurfaceTag(TEXT("LiveLayoutStreetDraped"));

    /** 弱引用随 PIE 世界失效。标签供验收识别，不能单靠标签获得清理权限。 */
    struct FRegistered
    {
        TWeakObjectPtr<UDynamicMeshComponent> Component;
        TWeakObjectPtr<UStaticMeshComponent> Anchor;
        int32 Count;
    };
    static TArray<FRegistered> Registry;

    static bool InPlay(const AActor* Executor)
    {
        if (!IsInGameThread() || !IsValid(Executor) || !Executor->GetWorld()
            || Executor->GetWorld()->WorldType != EWorldType::PIE
            || Executor->GetClass()->GetName() != TEXT("BP_NewMapLayoutExecutor_C")) return false;
        int32 Count=0;
        for (TActorIterator<AActor> It(Executor->GetWorld(),Executor->GetClass()); It; ++It)
        {
            if (*It != Executor) return false;
            ++Count;
        }
        return Count == 1;
    }

    /** 所有裁剪共用一个半平面算法。相邻格子精确复用同一条边，三角对角线为 00 到 11。 */
    static FRing Clip(const FRing& Input, FVector2D N, double Offset)
    {
        FRing Output;
        if (Input.Num()<3) return Output;
        auto Add = [&Output](FVector2D V)
        {
            if (Output.IsEmpty() || (V-Output.Last()).SizeSquared()>1.e-14) Output.Add(V);
        };
        FVector2D A=Input.Last();
        double DA=FVector2D::DotProduct(A,N)-Offset;
        for (const FVector2D& B : Input)
        {
            const double DB=FVector2D::DotProduct(B,N)-Offset;
            if ((DA<0.) != (DB<0.)) Add(A+(B-A)*(DA/(DA-DB)));
            if (DB>=0.) Add(B);
            A=B;
            DA=DB;
        }
        if (Output.Num()>1 && (Output[0]-Output.Last()).SizeSquared()<=1.e-14) Output.Pop();
        return Output;
    }

    struct FGrid
    {
        FVector2D Origin;
        double Step;
        int32 Cols, Rows;
        const TArray<float>& Heights;
        FVector Pivot;
        int32 RemainingTriangles=1200000;

        double Height(int32 X,int32 Y) const { return Heights[X+Y*Cols]; }

        FVector2D Gradient(int32 X,int32 Y) const
        {
            const int32 L=FMath::Max(0,X-1), R=FMath::Min(Cols-1,X+1);
            const int32 B=FMath::Max(0,Y-1), T=FMath::Min(Rows-1,Y+1);
            return FVector2D((Height(R,Y)-Height(L,Y))/((R-L)*Step),
                             (Height(X,T)-Height(X,B))/((T-B)*Step));
        }

        /** 位置严格按三角面重心插值，法线用格点差分平滑，避免跨格子出现明暗拼缝。 */
        double Sample(FVector2D P, FVector3f& Normal) const
        {
            const double X=FMath::Clamp(P.X/Step,0.,double(Cols-1));
            const double Y=FMath::Clamp(P.Y/Step,0.,double(Rows-1));
            const int32 I=FMath::Min(Cols-2,FMath::FloorToInt(X));
            const int32 J=FMath::Min(Rows-2,FMath::FloorToInt(Y));
            const double U=X-I, V=Y-J;
            const int32 K=I+(U>=V), L=J+(V>U);
            const double A=1.-FMath::Max(U,V), B=FMath::Abs(U-V), C=FMath::Min(U,V);
            const FVector2D D=Gradient(I,J)*A+Gradient(K,L)*B+Gradient(I+1,J+1)*C;
            Normal=FVector3f(FVector(-D.X,-D.Y,1.).GetSafeNormal());
            return Height(I,J)*A+Height(K,L)*B+Height(I+1,J+1)*C;
        }
    };

    struct FCorner
    {
        int32 Vertex,Normal,UV;
    };

    struct FBatch
    {
        UMaterialInterface* Material;
        bool bHit;
        int32 Count=0;
        FDynamicMesh3 Mesh;
        TMap<int32,FVector3f> BoundaryOffsets;

        FBatch(UMaterialInterface* InMaterial,bool bInHit) : Material(InMaterial), bHit(bInHit)
        {
            Mesh.EnableAttributes();
        }

        FCorner Attribute(int32 Vertex, FVector3f Normal, FVector2f UV)
        {
            return {Vertex,Mesh.Attributes()->PrimaryNormals()->AppendElement(Normal),
                    Mesh.Attributes()->PrimaryUV()->AppendElement(UV)};
        }

        bool Face(FGrid& Grid,const FCorner& A,const FCorner& B,const FCorner& C)
        {
            if (--Grid.RemainingTriangles<0) return false;
            // 输入轮廓按数学正向，UE 法线用相反绕序。
            const int32 T=Mesh.AppendTriangle(A.Vertex,C.Vertex,B.Vertex);
            if (T<0) return false;
            return Mesh.Attributes()->PrimaryNormals()->SetTriangle(T,FIndex3i(A.Normal,C.Normal,B.Normal))==EMeshResult::Ok
                && Mesh.Attributes()->PrimaryUV()->SetTriangle(T,FIndex3i(A.UV,C.UV,B.UV))==EMeshResult::Ok;
        }
    };

    /** 一个逻辑件内焊接格点。不同逻辑件可有独立厚度、台阶和材质。 */
    struct FSection
    {
        FGrid& Grid;
        FBatch& Batch;
        const FRing& Outline;
        double Top, Thickness;
        TMap<FVector2D,FCorner> Vertices;
        TMap<int32,int32> Bottom;

        FCorner Point(FVector2D P)
        {
            // 消去蓝图厘米小数及正反裁剪的末位差。采样和位置均由同一坐标生成。
            P.X=FMath::RoundToDouble(P.X*100000.)/100000.;
            P.Y=FMath::RoundToDouble(P.Y*100000.)/100000.;
            if (const FCorner* Found=Vertices.Find(P)) return *Found;
            FVector3f Normal;
            const double Z=Grid.Sample(P,Normal)+Top;
            const FVector2D World=Grid.Origin+P;
            const int32 V=Batch.Mesh.AppendVertex(FVector(World.X,World.Y,Z)-Grid.Pivot);
            FCorner Value=Batch.Attribute(V,Normal,FVector2f(World/100.));
            Vertices.Add(P,Value);
            return Value;
        }

        int32 Lower(int32 TopID)
        {
            if (int32* Found=Bottom.Find(TopID)) return *Found;
            const int32 V=Batch.Mesh.AppendVertex(Batch.Mesh.GetVertex(TopID)-FVector(0,0,Thickness));
            Bottom.Add(TopID,V);
            return V;
        }

        /** 沿焊接后的实际边界封边，保证切片正好经过格点时也不会缺少侧壁。 */
        bool Wall(int32 VA,int32 VB)
        {
            const FVector PA=Batch.Mesh.GetVertex(VA)+Grid.Pivot;
            const FVector PB=Batch.Mesh.GetVertex(VB)+Grid.Pivot;
            const FVector2D A=FVector2D(PA.X,PA.Y)-Grid.Origin,B=FVector2D(PB.X,PB.Y)-Grid.Origin;
            FVector2D U=(B-A).GetSafeNormal(1.e-16);
            // 侧壁纹理横轴沿原始边方向，避免短切边上的浮点误差破坏 UV 相位。
            for (int32 I=0; I<Outline.Num(); ++I)
            {
                const FVector2D P=Outline[I], Edge=Outline[(I+1)%Outline.Num()]-P;
                const double Tolerance=Edge.Size()*1.e-4;
                if (FMath::Abs(FVector2D::CrossProduct(A-P,Edge))>Tolerance
                    || FMath::Abs(FVector2D::CrossProduct(B-P,Edge))>Tolerance
                    || FVector2D::DotProduct(U,Edge)<.95*Edge.Size()) continue;
                U=Edge.GetSafeNormal();
                break;
            }
            const FVector3f N(float(U.Y),float(-U.X),0.f);
            if (Batch.bHit)
            {
                Batch.BoundaryOffsets.FindOrAdd(VA,FVector3f::ZeroVector)+=N;
                Batch.BoundaryOffsets.FindOrAdd(VB,FVector3f::ZeroVector)+=N;
            }
            auto Corner=[&](int32 Index)
            {
                const FVector W=Batch.Mesh.GetVertex(Index)+Grid.Pivot;
                return Batch.Attribute(Index,N,FVector2f(float((W.X*U.X+W.Y*U.Y)/100.),float(-W.Z/100.)));
            };
            const FCorner TA=Corner(VA),TB=Corner(VB),BA=Corner(Lower(VA)),BB=Corner(Lower(VB));
            return Batch.Face(Grid,TA,BA,BB) && Batch.Face(Grid,TA,BB,TB);
        }

        bool Polygon(const FRing& Ring)
        {
            if (Ring.Num()<3) return true;
            TArray<FCorner,TInlineAllocator<12>> Corners;
            FRing Boundary;
            for (const FVector2D& P : Ring)
            {
                const FCorner V=Point(P);
                if (Corners.IsEmpty() || (V.Vertex!=Corners.Last().Vertex && V.Vertex!=Corners[0].Vertex))
                {
                    Corners.Add(V);
                    Boundary.Add(P);
                }
            }
            for (int32 I=2; I<Corners.Num(); ++I)
            {
                if (FVector2D::CrossProduct(Boundary[I-1]-Boundary[0],Boundary[I]-Boundary[0])<=1.e-9) continue;
                if (!Batch.Face(Grid,Corners[0],Corners[I-1],Corners[I])) return false;
            }
            return true;
        }

        bool Build()
        {
            const int32 Start=Batch.Mesh.TriangleCount();
            const int32 FirstEdge=Batch.Mesh.MaxEdgeID();
            auto Span=[](const FRing& Ring,bool bX,double Step,int32 Max)
            {
                int32 Lo=Max,Hi=0;
                for (const FVector2D& P : Ring)
                {
                    int32 Cell=FMath::Clamp(FMath::FloorToInt((bX ? P.X : P.Y)/Step),0,Max);
                    Lo=FMath::Min(Lo,Cell);
                    Hi=FMath::Max(Hi,Cell);
                }
                return FIntPoint(Lo,Hi);
            };
            const double S=Grid.Step;
            // 先按行切片，再遍历本行包围区，避免细斜标线扫描整个外接矩形。
            const FIntPoint YRange=Span(Outline,false,S,Grid.Rows-2);
            for (int32 Y=YRange.X; Y<=YRange.Y; ++Y)
            {
                const FRing Row=Clip(Clip(Outline,{0.,1.},Y*S),{0.,-1.},-(Y+1)*S);
                if (Row.Num()<3) continue;
                const FIntPoint XRange=Span(Row,true,S,Grid.Cols-2);
                for (int32 X=XRange.X; X<=XRange.Y; ++X)
                {
                    const FRing Cell=Clip(Clip(Row,{1.,0.},X*S),{-1.,0.},-(X+1)*S);
                    if (Cell.Num()<3) continue;
                    if (!Polygon(Clip(Cell,{1.,-1.},(X-Y)*S)) || !Polygon(Clip(Cell,{-1.,1.},(Y-X)*S))) return false;
                }
            }
            // 只遍历当前件新追加的顶面边。相邻网格和对角线已焊接，不会额外立墙。
            const int32 EndEdge=Batch.Mesh.MaxEdgeID();
            for (int32 I=FirstEdge; I<EndEdge; ++I)
            {
                if (!Batch.Mesh.IsBoundaryEdge(I)) continue;
                const FIndex2i V=Batch.Mesh.GetOrientedBoundaryEdgeV(I);
                if (!Wall(V.B,V.A)) return false;
            }
            if (Batch.bHit)
            {
                // 沿相邻外边的角平分线移动 0.2 mm。锐角不延长，内部格点不动。
                // 顶边和底边同步沿地形坡面平移，避免在狭长三角或台阶上产生凸刺。
                for (const auto& Pair : Bottom)
                {
                    const FVector3f Bisector=Batch.BoundaryOffsets.FindChecked(Pair.Key).GetSafeNormal();
                    const FVector2D Shift(.02*Bisector.X,.02*Bisector.Y);
                    const FVector World=Batch.Mesh.GetVertex(Pair.Key)+Grid.Pivot;
                    const FVector2D P=FVector2D(World.X,World.Y)-Grid.Origin;
                    FVector3f Unused;
                    const double Rise=Grid.Sample(P+Shift,Unused)-Grid.Sample(P,Unused);
                    const FVector3f Offset(float(Shift.X),float(Shift.Y),float(Rise));
                    Batch.BoundaryOffsets[Pair.Key]=Offset;
                    Batch.BoundaryOffsets.Add(Pair.Value,Offset);
                }
            }
            return Batch.Mesh.TriangleCount()>Start;
        }
    };

    static int32 Retire(AActor* Owner,UStaticMeshComponent* OnlyAnchor)
    {
        int32 Removed=0;
        for (int32 I=Registry.Num()-1; I>=0; --I)
        {
            UDynamicMeshComponent* Comp=Registry[I].Component.Get();
            if (!Comp)
            {
                Registry.RemoveAtSwap(I);
                continue;
            }
            if (Comp->GetOwner()!=Owner || (OnlyAnchor && Registry[I].Anchor.Get()!=OnlyAnchor)) continue;
            Registry.RemoveAtSwap(I);
            Comp->DestroyComponent();
            ++Removed;
        }
        return Removed;
    }
}

int32 UStreetSurfaceLibrary::DrapeSurfaces(AActor* Executor,UStaticMeshComponent* Anchor,FVector Base,
    const FString& Modules,const TMap<FString,UMaterialInterface*>& Finishes,
    FVector GridOrigin,float StepCm,int32 Cols,int32 Rows,const TArray<float>& Heights)
{
    using namespace LiveStreetSurface;
    if (!InPlay(Executor) || !IsValid(Anchor) || Anchor->GetOwner()!=Executor || !Anchor->IsRegistered()
        || Base.ContainsNaN() || GridOrigin.ContainsNaN() || !FMath::IsFinite(StepCm)
        || StepCm<=0.f || StepCm>100000.f || Cols<2 || Rows<2 || Cols>2049 || Rows>2049
        || Heights.Num()!=Cols*Rows || Modules.Len()>3000000) return -1;
    for (float H : Heights) if (!FMath::IsFinite(H) || FMath::Abs(H)>1.e8f) return -1;
    TArray<TSharedPtr<FJsonValue>> Specs;
    if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Modules),Specs)
        || Specs.IsEmpty() || Specs.Num()>24000) return -2;
    // 使用分区局部顶点坐标，避免较大世界坐标进入浮点渲染缓冲。绝不重复叠加 Base.Z。
    const FVector Pivot(Base.X,Base.Y,Heights[0]);
    FGrid Grid{{GridOrigin.X,GridOrigin.Y},StepCm,Cols,Rows,Heights,Pivot};
    TArray<TUniquePtr<FBatch>> Batches;
    TSet<FString> Seen;
    for (const TSharedPtr<FJsonValue>& Spec : Specs)
    {
        const TArray<TSharedPtr<FJsonValue>>* Row=nullptr;
        if (!Spec || !Spec->TryGetArray(Row) || Row->Num()!=12) return -3;
        FString Key,Role,Shape;
        bool bHit=false;
        if (!(*Row)[0]->TryGetString(Key) || Key.IsEmpty() || Seen.Contains(Key)
            || !(*Row)[1]->TryGetString(Role) || !(*Row)[2]->TryGetString(Shape)
            || (Shape!=TEXT("box") && Shape!=TEXT("wedge")) || !(*Row)[11]->TryGetBool(bHit)) return -3;
        Seen.Add(Key);
        double V[8];
        for (int32 I=0; I<8; ++I)
        {
            if ((*Row)[I+3]->Type!=EJson::Number || !(*Row)[I+3]->TryGetNumber(V[I]) || !FMath::IsFinite(V[I])
                || FMath::Abs(V[I])>100000. || (I>=3 && I<6 && V[I]<.1)) return -4;
        }
        if (V[7]!=0.) return -4;
        UMaterialInterface* Mat=Finishes.FindRef(Role);
        if (!IsValid(Mat)) return -5;
        const double W=V[3]*.5,D=V[4]*.5,R=FMath::DegreesToRadians(V[6]);
        const FVector2D U(FMath::Cos(R),FMath::Sin(R)),Side(-U.Y,U.X);
        const FVector2D C=FVector2D(Base.X+V[0],Base.Y+V[1])-Grid.Origin;
        FRing Outline;
        Outline.Add(C-U*W-Side*D);
        Outline.Add(C+U*W-Side*D);
        if (Shape==TEXT("box")) Outline.Add(C+U*W+Side*D);
        Outline.Add(C-U*W+Side*D);
        const double MaxX=Grid.Step*(Cols-1),MaxY=Grid.Step*(Rows-1);
        for (FVector2D& P : Outline)
        {
            if (P.X<-.05 || P.X>MaxX+.05 || P.Y<-.05 || P.Y>MaxY+.05) return -6;
            P.X=FMath::Clamp(P.X,0.,MaxX);
            P.Y=FMath::Clamp(P.Y,0.,MaxY);
        }
        FBatch* Batch=nullptr;
        for (const TUniquePtr<FBatch>& Entry : Batches)
        {
            if (Entry->Material==Mat && Entry->bHit==bHit)
            {
                Batch=Entry.Get();
                break;
            }
        }
        if (!Batch) Batch=Batches.Add_GetRef(MakeUnique<FBatch>(Mat,bHit)).Get();
        FSection Section{Grid,*Batch,Outline,V[2]+V[5]*.5,V[5],{},{}};
        if (!Section.Build()) return -7;
        ++Batch->Count;
    }

    TArray<FRegistered> Created;
    for (const TUniquePtr<FBatch>& Batch : Batches)
    {
        const FName Name=MakeUniqueObjectName(Executor,UStreetDrapeMeshComponent::StaticClass(),TEXT("LL_DrapedStreet"));
        UStreetDrapeMeshComponent* Comp=NewObject<UStreetDrapeMeshComponent>(Executor,Name,RF_Transient);
        Comp->bDisableMeshUVHitResults=true;
        Comp->BoundaryOffsets=MoveTemp(Batch->BoundaryOffsets);
        Created.Add(FRegistered{Comp,Anchor,Batch->Count});
        Comp->ComponentTags.Add(SurfaceTag);
        Comp->SetMobility(EComponentMobility::Movable);
        Comp->SetCanEverAffectNavigation(false);
        Comp->SetGenerateOverlapEvents(false);
        Comp->SetupAttachment(Anchor);
        Comp->SetAbsolute(true,true,true);
        Comp->SetWorldLocation(Pivot);
        Comp->SetMaterial(0,Batch->Material);
        Comp->SetTangentsType(EDynamicMeshComponentTangentsMode::AutoCalculated);
        Comp->SetCastShadow(Batch->bHit);
        Comp->SetDeferredCollisionUpdatesEnabled(true,false);
        Comp->SetCollisionProfileName(Batch->bHit ? FName(TEXT("BlockAllDynamic")) : FName(TEXT("NoCollision")));
        Comp->SetComplexAsSimpleCollisionEnabled(Batch->bHit,false);
        Comp->SetMesh(MoveTemp(Batch->Mesh));
        Comp->SetDeferredCollisionUpdatesEnabled(false,Batch->bHit);
        Comp->RegisterComponent();
        if (!Comp->IsRegistered() || (Batch->bHit && !Comp->IsCollisionEnabled()))
        {
            for (const FRegistered& Record : Created)
                if (UDynamicMeshComponent* Temp=Record.Component.Get()) Temp->DestroyComponent();
            return -8;
        }
    }
    // 注册完成才替换同一定位件的旧批次。共用的建筑、路灯和普通道路 ISM 保留。
    Retire(Executor,Anchor);
    Registry.Append(Created);
    Anchor->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Anchor->SetVisibility(false,false);
    Anchor->SetCastShadow(false);
    return Specs.Num();
}

int32 UStreetSurfaceLibrary::ClearSurfaces(AActor* Executor)
{
    return LiveStreetSurface::InPlay(Executor) ? LiveStreetSurface::Retire(Executor,nullptr) : 0;
}

int32 UStreetSurfaceLibrary::CountSurfaces(AActor* Executor)
{
    if (!LiveStreetSurface::InPlay(Executor)) return 0;
    int32 Count=0;
    for (const LiveStreetSurface::FRegistered& Item : LiveStreetSurface::Registry)
    {
        UDynamicMeshComponent* Surface=Item.Component.Get();
        if (Surface && Surface->GetOwner()==Executor && Surface->IsRegistered()) Count+=Item.Count;
    }
    return Count;
}
