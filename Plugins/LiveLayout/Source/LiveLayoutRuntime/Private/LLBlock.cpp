#include "LLBlock.h"

#include "Algo/Reverse.h"
#include "Components/DynamicMeshComponent.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "DynamicMesh/DynamicMeshAttributeSet.h"
#include "GameFramework/Actor.h"
#include "Materials/MaterialInterface.h"
#include "SegmentTypes.h"
#include "Operations/MeshBoolean.h"
#include "UObject/ConstructorHelpers.h"

namespace LLGeometry
{
    using namespace UE::Geometry;
    constexpr double Eps = 1.e-6;

    static double Turn(FVector2D A, FVector2D B, FVector2D C)
    {
        return FVector2D::CrossProduct(B - A, C - A);
    }

    /** 清理绘制时重复的收尾点和同向共线点。统一为 XY 逆时针。 */
    static bool Outline(const FLLShape& Piece, TArray<FVector2D>& P, FString& Error)
    {
        Error.Reset();
        if (!FMath::IsFinite(Piece.Height) || Piece.Height <= Eps)
        {
            Error = TEXT("拉伸高度须大于零。");
            return false;
        }
        if (Piece.Height > 1000000. || Piece.Points.Num()>512 || Piece.Modifiers.Num()>64)
        {
            Error = TEXT("超出单件上限，最多 512 个轮廓点、64 次实体操作和一万米高度。");
            return false;
        }
        P.Reset();
        for (const FVector2D& V : Piece.Points)
        {
            if (V.ContainsNaN() || V.GetAbsMax()>1000000.)
            {
                Error = TEXT("轮廓坐标无效。");
                return false;
            }
            if (P.IsEmpty() || !P.Last().Equals(V, Eps)) P.Add(V);
        }
        if (P.Num() > 1 && P.Last().Equals(P[0], Eps)) P.Pop();
        for (int32 I = P.Num() - 1; I >= 0 && P.Num() >= 3; --I)
        {
            const FVector2D A = P[(I + P.Num() - 1) % P.Num()], B = P[I], C = P[(I + 1) % P.Num()];
            if (FMath::Abs(Turn(A, B, C)) > Eps) continue;
            if (FVector2D::DotProduct(B - A, C - B) <= 0.)
            {
                Error = TEXT("轮廓边发生折返。");
                return false;
            }
            P.RemoveAt(I);
        }
        const int32 N = P.Num();
        double Area2 = 0.;
        for (int32 I = 0; I < N; ++I)
        {
            const int32 Next = (I + 1) % N;
            Area2 += Turn(P[0], P[I], P[Next]);
            const FSegment2d Edge(P[I], P[Next]);
            for (int32 J = I + 2; J < N; ++J)
            {
                if ((J + 1) % N == I) continue;
                if (Edge.Intersects(FSegment2d(P[J], P[(J + 1) % N]), 1.e-12, Eps))
                {
                    Error = TEXT("轮廓不能自交或重叠。");
                    return false;
                }
            }
        }
        if (N < 3 || !FMath::IsFinite(Area2) || FMath::Abs(Area2) <= Eps)
        {
            Error = TEXT("至少需要三个不共线的点。");
            return false;
        }
        if (Area2 < 0.) Algo::Reverse(P);
        if (Piece.bDoor)
        {
            if (Piece.bRamp || N != 4 || !(P[2] - P[1]).Equals(P[3] - P[0], Eps)
                || FMath::Abs(FVector2D::DotProduct((P[1] - P[0]).GetSafeNormal(), (P[3] - P[0]).GetSafeNormal())) > Eps)
            {
                Error = TEXT("门洞仅支持矩形直墙。");
                return false;
            }
            if ((P[1] - P[0]).SizeSquared() < (P[2] - P[1]).SizeSquared())
            {
                const FVector2D First = P[0];
                P.RemoveAt(0);
                P.Add(First);
            }
            if ((P[1] - P[0]).Size() <= 150. + Eps || Piece.Height <= 230. + Eps)
            {
                Error = TEXT("门墙的长边须超过 150 厘米，高度须超过 230 厘米。");
                return false;
            }
        }
        return true;
    }

    static FVector2D YRange(const TArray<FVector2D>& P)
    {
        FVector2D Range(P[0].Y, P[0].Y);
        for (const FVector2D& V : P)
        {
            Range.X = FMath::Min(Range.X, V.Y);
            Range.Y = FMath::Max(Range.Y, V.Y);
        }
        return Range;
    }

    /** 耳切时，落在候选对角线上的顶点也算阻挡，避免凹角出现裂缝。 */
    static bool Triangulate(const TArray<FVector2D>& P, TArray<FIndex3i>& Faces)
    {
        TArray<int32> Ring;
        for (int32 I = 0; I < P.Num(); ++I) Ring.Add(I);
        while (Ring.Num() >= 3)
        {
            const int32 N = Ring.Num();
            for (int32 I = 0; I < N; ++I)
            {
                const int32 A = Ring[(I + N - 1) % N], B = Ring[I], C = Ring[(I + 1) % N];
                if (Turn(P[A], P[B], P[C]) <= Eps) continue;
                const bool bBlocked = Ring.ContainsByPredicate([&](int32 J)
                {
                    return J != A && J != B && J != C && Turn(P[A], P[B], P[J]) >= -Eps
                        && Turn(P[B], P[C], P[J]) >= -Eps && Turn(P[C], P[A], P[J]) >= -Eps;
                });
                if (bBlocked) continue;
                Faces.Emplace(A, B, C);
                Ring.RemoveAt(I, 1, EAllowShrinking::No);
                break;
            }
            if (Ring.Num() == N) return false;
        }
        return true;
    }

    /** 共享碰撞顶点，逐角点写法线与 UV。顶面按 XY 投影，侧面沿边长和标高展开。 */
    static bool Face(FDynamicMesh3& Mesh, int32 A, int32 B, int32 C, int32 Group)
    {
        const int32 T = Mesh.AppendTriangle(A, B, C, Group);
        if (T < 0) return false;
        const FVector3d Normal = Mesh.GetTriNormal(T);
        const FIndex3i Vertices(A, B, C);
        FIndex3i Normals, UVs;
        auto* N = Mesh.Attributes()->PrimaryNormals();
        auto* UV = Mesh.Attributes()->PrimaryUV();
        for (int32 I = 0; I < 3; ++I)
        {
            const FVector3d V = Mesh.GetVertex(Vertices[I]);
            const double U = FMath::Abs(Normal.Z) > Eps ? V.X : V.Y * Normal.X - V.X * Normal.Y;
            const double W = FMath::Abs(Normal.Z) > Eps ? V.Y : -V.Z;
            Normals[I] = N->AppendElement(FVector3f(Normal));
            UVs[I] = UV->AppendElement(FVector2f(float(U / 100.), float(W / 100.)));
        }
        return N->SetTriangle(T, Normals) == EMeshResult::Ok && UV->SetTriangle(T, UVs) == EMeshResult::Ok;
    }
}

bool ALLBlock::Validate(const FLLShape& Piece, FString& Error)
{
    TArray<FVector2D> P;
    if (!LLGeometry::Outline(Piece,P,Error)) return false;
    if (Piece.Modifiers.Num() || Piece.Cells || Piece.Elevation.Num())
    {
        UE::Geometry::FDynamicMesh3 Candidate;
        return Piece.Build(Candidate,Error);
    }
    return true;
}

bool ALLBlock::Split(const FLLShape& Piece, FVector2D A, FVector2D B, FLLShape& Left, FLLShape& Right)
{
    using namespace LLGeometry;
    FString Error;
    TArray<FVector2D> P;
    if (Piece.Modifiers.Num() || Piece.Cells || Piece.bDoor || A.ContainsNaN() || B.ContainsNaN() || A.Equals(B, Eps) || !Outline(Piece, P, Error)) return false;
    const FVector2D Direction = (B - A).GetSafeNormal(Eps * Eps);
    auto Side = [&](FVector2D V)
    {
        const double D = FVector2D::CrossProduct(Direction, V - A);
        return FMath::Abs(D) <= Eps ? 0. : D;
    };
    FLLShape L = Piece, R = Piece;
    L.Points.Reset();
    R.Points.Reset();
    for (int32 I = 0; I < P.Num(); ++I)
    {
        const FVector2D V = P[I], W = P[(I + 1) % P.Num()];
        const double D = Side(V), E = Side(W);
        if (D >= 0.) L.Points.Add(V);
        if (D <= 0.) R.Points.Add(V);
        if (D * E < 0.)
        {
            const FVector2D Hit = V + (W - V) * (D / (D - E));
            L.Points.Add(Hit);
            R.Points.Add(Hit);
        }
    }
    // 多次穿过凹口会在切线上产生折返或重叠，禁止用虚构的连接边拼成两件。
    if (!Validate(L, Error) || !Validate(R, Error)) return false;
    if (Piece.bRamp && (!YRange(L.Points).Equals(YRange(P), Eps) || !YRange(R.Points).Equals(YRange(P), Eps))) return false;
    R.Id = FGuid::NewGuid();
    Left = MoveTemp(L);
    Right = MoveTemp(R);
    return true;
}

static bool BuildLLBase(const FLLShape& Piece, UE::Geometry::FDynamicMesh3& OutMesh, FString& Error)
{
    using namespace LLGeometry;
    TArray<FVector2D> P;
    if (!Outline(Piece, P, Error)) return false;
    // 门墙沿厚度拉伸一个完整的门字截面，避免相邻长方体的内部面与碰撞缝。
    FVector3d Origin = FVector3d::ZeroVector, X = FVector3d(1., 0., 0.);
    FVector3d Y = FVector3d(0., 1., 0.), Up = FVector3d(0., 0., 1.);
    double Depth = Piece.Height;
    if (Piece.bDoor)
    {
        const FVector2D WidthAxis = P[1] - P[0], DepthAxis = P[0] - P[3];
        const double Width = WidthAxis.Size();
        const double L = (Width - 150.) * .5, R = L + 150.;
        Depth = DepthAxis.Size();
        Origin = FVector3d(P[3], 0.);
        X = FVector3d(WidthAxis / Width, 0.);
        Y = FVector3d(0., 0., 1.);
        Up = FVector3d(DepthAxis / Depth, 0.);
        P = {{0., 0.}, {L, 0.}, {L, 230.}, {R, 230.}, {R, 0.},
             {Width, 0.}, {Width, Piece.Height}, {0., Piece.Height}};
    }
    TArray<FIndex3i> Faces;
    if (!Triangulate(P, Faces))
    {
        Error = TEXT("轮廓无法拆成有效三角面。");
        return false;
    }
    FDynamicMesh3 Mesh;
    Mesh.EnableAttributes();
    Mesh.EnableTriangleGroups();
    const FVector2D Range = YRange(P);
    TArray<int32> Base, Top;
    for (const FVector2D& V : P)
    {
        const double H = Piece.bRamp ? Piece.Height * ((V.Y - Range.X) / (Range.Y - Range.X)) : Depth;
        const FVector3d Q = Origin + X * V.X + Y * V.Y;
        Base.Add(Mesh.AppendVertex(Q));
        // 坡脚共用底面顶点，不生成零面积侧壁。
        Top.Add(H <= Eps ? Base.Last() : Mesh.AppendVertex(Q + Up * H));
    }
    Error = TEXT("白盒封面失败，请检查轮廓和坡高。");
    for (const FIndex3i& T : Faces)
    {
        // UE 使用左手绕序，顶面反转 XY 逆时针三角形，底面保持原顺序。
        if (!Face(Mesh, Top[T.A], Top[T.C], Top[T.B], 0)
            || !Face(Mesh, Base[T.A], Base[T.B], Base[T.C], 1)) return false;
    }
    for (int32 I = 0; I < P.Num(); ++I)
    {
        const int32 J = (I + 1) % P.Num();
        if (Top[J] != Base[J] && !Face(Mesh, Base[I], Top[J], Base[J], I + 2)) return false;
        if (Top[I] != Base[I] && !Face(Mesh, Base[I], Top[I], Top[J], I + 2)) return false;
    }
    if (!Mesh.IsClosed()) return false;
    OutMesh = MoveTemp(Mesh);
    Error.Reset();
    return true;
}

FVector FLLShape::SamplePoint(int32 X,int32 Y) const
{
    if (Cells < 1 || Points.Num()!=4 || X<0 || Y<0 || X>Cells || Y>Cells) return FVector::ZeroVector;
    const FVector2D UV = Points[0]+(Points[1]-Points[0])*(double(X)/Cells)+(Points[3]-Points[0])*(double(Y)/Cells);
    const int32 Index=Y*(Cells+1)+X;
    return FVector(UV,Height+(Elevation.IsValidIndex(Index)?Elevation[Index]:0.));
}

namespace LLGeometry
{
    /** 地形块底面和侧面与顶面共享顶点，接缝处不存在重叠三角形。 */
    static bool Terrain(const FLLShape& S, FDynamicMesh3& Result, FString& Error)
    {
        Error=TEXT("地形块需要矩形底面及与分辨率一致的高度数据");
        const int N=S.Cells;
        if (N<2 || N>(S.IsLandscape()?255:96) || S.bDoor || S.bRamp || S.Elevation.Num()!=(N+1)*(N+1) ||
            S.Points.Num()!=4 || Turn(S.Points[0],S.Points[1],S.Points[2])<=Eps ||
            !(S.Points[2]-S.Points[1]).Equals(S.Points[3]-S.Points[0],.001)) return false;
        Result.EnableAttributes(); Result.EnableTriangleGroups();
        for (int Y=0;Y<=N;++Y) for (int X=0;X<=N;++X)
        {
            FVector V=S.SamplePoint(X,Y);
            if (V.ContainsNaN() || V.Z<1. || V.Z>1000000.) {Error=TEXT("地形表面必须高于底面至少 1 厘米");return false;}
            Result.AppendVertex(V);
            V.Z=0.;
            Result.AppendVertex(V);
        }
        auto Side=[&](int A,int B)
        {
            return Face(Result,A+1,A,B,2) && Face(Result,A+1,B,B+1,2);
        };
        for (int Y=0;Y<N;++Y) for (int X=0;X<N;++X)
        {
            int A=(Y*(N+1)+X)*2,B=A+2,D=A+2*(N+1),C=D+2;
            if(!Face(Result,A,C,B,0)||!Face(Result,A,D,C,0)||
               !Face(Result,A+1,B+1,C+1,1)||!Face(Result,A+1,C+1,D+1,1)) return false;
            if ((Y==0&&!Side(A,B))||(X==N-1&&!Side(B,C))||(Y==N-1&&!Side(C,D))||(X==0&&!Side(D,A))) return false;
        }
        Error.Reset();
        return Result.IsClosed();
    }

    static double Volume(const FDynamicMesh3& Mesh)
    {
        double Total=0.;
        for(int T:Mesh.TriangleIndicesItr())
        {
            const FIndex3i ABC=Mesh.GetTriangle(T);
            Total+=FVector::DotProduct(Mesh.GetVertex(ABC.A),FVector::CrossProduct(Mesh.GetVertex(ABC.B),Mesh.GetVertex(ABC.C)));
        }
        return FMath::Abs(Total/6.);
    }
}

bool FLLShape::Build(UE::Geometry::FDynamicMesh3& Result,FString& Error) const
{
    using namespace LLGeometry;
    FDynamicMesh3 Body;
    if (Cells || !Elevation.IsEmpty())
    {
        TArray<FVector2D> Ring;
        if (!Outline(*this,Ring,Error) || !Terrain(*this,Body,Error)) return false;
    }
    else if (!BuildLLBase(*this,Body,Error)) return false;
    for (int32 I=0;I<Modifiers.Num();++I)
    {
        const FLLVolume& V=Modifiers[I];
        if (!V.Local.IsValid() || V.Local.GetScale3D().GetMin()<.0001 || V.Local.GetScale3D().GetMax()>10000. ||
            V.Local.GetTranslation().GetAbsMax()>10000000. || uint8(V.Kind)>uint8(ELLSolid::Keep))
        {Error=TEXT("无效的实体工具方向、缩放或类型");return false;}
        FLLShape Solid;
        Solid.Points=V.Ring;
        Solid.Height=V.Depth;
        Solid.bRamp=V.bSlope;
        FDynamicMesh3 Tool, Out;
        if (!BuildLLBase(Solid,Tool,Error)) return false;
        using Op=FMeshBoolean::EBooleanOp;
        FMeshBoolean Cut(&Body,FTransformSRT3d::Identity(),&Tool,FTransformSRT3d(V.Local),&Out,
            V.Kind==ELLSolid::Merge?Op::Union:V.Kind==ELLSolid::Keep?Op::Intersect:Op::Difference);
        Cut.bPutResultInInputSpace=true;
        if (!Cut.Compute() || Out.TriangleCount()<4 || Out.TriangleCount()>200000 || !Out.IsClosed() ||
            !Out.CheckValidity(FDynamicMesh3::FValidityOptions(),EValidityCheckFailMode::ReturnOnly))
        {
            Error=FString::Printf(TEXT("第 %d 次实体操作未形成闭合实体，请避开共面边或空结果"),I+1);
            return false;
        }
        const double Before=Volume(Body);
        const double After=Volume(Out);
        if (!FMath::IsFinite(After) || After<.001 || FMath::IsNearlyEqual(After,Before,FMath::Max(.0001,Before*1.e-10)))
        { Error=FString::Printf(TEXT("第 %d 个工具没有改变实体体积"),I+1); return false; }
        Body=MoveTemp(Out);
    }
    Result=MoveTemp(Body);
    Error.Reset();
    return true;
}

bool FLLShape::Slice(FVector PlanePoint,FVector Normal,FLLShape& First,FLLShape& Second,FString& Error) const
{
    using namespace UE::Geometry;
    FDynamicMesh3 Body;
    if (PlanePoint.ContainsNaN() || Normal.ContainsNaN() || !Normal.Normalize() || !Build(Body,Error)) return false;
    const FBox Bounds = static_cast<FBox>(Body.GetBounds());
    const FVector Center=FVector::PointPlaneProject(Bounds.GetCenter(),PlanePoint,Normal);
    const double Radius=Bounds.GetSize().Size()*1.5+50.;
    FLLShape A=*this,B=*this;
    auto Half=[&](FLLShape& S,FVector Axis)
    {
        FLLVolume V;
        V.Local=FTransform(FRotationMatrix::MakeFromZ(Axis).ToQuat(),Center);
        V.Ring={{-Radius,-Radius},{Radius,-Radius},{Radius,Radius},{-Radius,Radius}};
        V.Depth=Radius;
        V.Kind=ELLSolid::Keep;
        S.Modifiers.Add(V);
        return ALLBlock::Validate(S,Error);
    };
    if (!Half(A,Normal)||!Half(B,-Normal)) return false;
    B.Id=FGuid::NewGuid();
    First=MoveTemp(A); Second=MoveTemp(B);
    return true;
}

ALLBlock::ALLBlock()
{
    PrimaryActorTick.bCanEverTick = false;
    Shape.Points = {{-150., -150.}, {150., -150.}, {150., 150.}, {-150., 150.}};
    Surface = CreateDefaultSubobject<UDynamicMeshComponent>(TEXT("BlockMesh"));
    SetRootComponent(Surface);
    Surface->SetMobility(EComponentMobility::Movable);
    Surface->SetGenerateOverlapEvents(false);
    Surface->SetCollisionProfileName(TEXT("BlockAllDynamic"));
    Surface->SetTangentsType(EDynamicMeshComponentTangentsMode::AutoCalculated);
    Surface->bDisableMeshUVHitResults = true;
    static ConstructorHelpers::FObjectFinder<UMaterialInterface> White(
        TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
    if (White.Succeeded()) Surface->SetMaterial(0, White.Object);
}

UDynamicMeshComponent* ALLBlock::Mesh() const
{
    return Surface.Get();
}

bool ALLBlock::Rebuild(const FLLShape& In, bool bRecord)
{
    if (!IsInGameThread() || IsTemplate() || !IsValid(Surface.Get())) return false;
    FLLShape Next = In;
    if (!Next.Id.IsValid()) Next.Id = Shape.Id.IsValid() ? Shape.Id : FGuid::NewGuid();
    const bool bDirty = !BuiltShape.Id.IsValid() || !BuiltShape.SameGeometry(Next);
    UE::Geometry::FDynamicMesh3 Geometry;
    FString Error;
    if (bDirty && !Next.Build(Geometry, Error))
    {
        UE_LOG(LogTemp, Warning, TEXT("白盒未更新：%s"), *Error);
        return false;
    }
    if (bRecord) Modify();
    Shape = Next;
    BuiltShape = Next;
    if (bDirty)
    {
        // 同一组件整体换网格，保留 UE 选择与材质。关闭异步烹饪以便返回后立即查询碰撞。
        Surface->bUseAsyncCooking = false;
        Surface->SetDeferredCollisionUpdatesEnabled(true, false);
        Surface->SetComplexAsSimpleCollisionEnabled(true, false);
        Surface->SetMesh(MoveTemp(Geometry));
        Surface->SetDeferredCollisionUpdatesEnabled(false, true);
    }
    return true;
}

bool ALLBlock::ApplyShape(const FLLShape& In)
{
    return Rebuild(In, true);
}

void ALLBlock::PostLoad()
{
    Super::PostLoad();
    if (!IsTemplate() && !Shape.Id.IsValid()) Shape.Id = FGuid::NewGuid();
    // 等待动态网格子对象和世界都完成加载，再在注册阶段重建碰撞。
    BuiltShape.Id.Invalidate();
}

void ALLBlock::PostDuplicate(EDuplicateMode::Type DuplicateMode)
{
    Super::PostDuplicate(DuplicateMode);
    if (DuplicateMode == EDuplicateMode::Normal && !IsTemplate()) Shape.Id = FGuid::NewGuid();
    BuiltShape.Id.Invalidate();
}

void ALLBlock::PostRegisterAllComponents()
{
    Super::PostRegisterAllComponents();
    if (!BuiltShape.Id.IsValid()) Rebuild(Shape, false);
}

void ALLBlock::OnConstruction(const FTransform& Transform)
{
    Super::OnConstruction(Transform);
    if (!Rebuild(Shape, false) && BuiltShape.Id.IsValid()) Shape = BuiltShape;
}

#if WITH_EDITOR
void ALLBlock::PostEditImport()
{
    Super::PostEditImport();
    Shape.Id = FGuid::NewGuid();
    BuiltShape.Id.Invalidate();
    Rebuild(Shape, false);
}

void ALLBlock::PostEditUndo()
{
    Super::PostEditUndo();
    BuiltShape.Id.Invalidate();
    if (!IsActorBeingDestroyed()) Rebuild(Shape, false);
}

void ALLBlock::PostEditChangeProperty(FPropertyChangedEvent& Event)
{
    if (!Rebuild(Shape, false) && BuiltShape.Id.IsValid()) Shape = BuiltShape;
    Super::PostEditChangeProperty(Event);
}
#endif
