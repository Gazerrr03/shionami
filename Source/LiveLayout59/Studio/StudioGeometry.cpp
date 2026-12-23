#include "Studio/StudioGeometry.h"

#include "Algo/Reverse.h"
#include "Components/DynamicMeshComponent.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "DynamicMesh/DynamicMeshAttributeSet.h"
#include "GameFramework/Actor.h"
#include "Materials/MaterialInterface.h"
#include "SegmentTypes.h"

namespace StudioGeometry
{
    using namespace UE::Geometry;
    constexpr double Eps = 1.e-6;

    static double Turn(FVector2D A, FVector2D B, FVector2D C)
    {
        return FVector2D::CrossProduct(B - A, C - A);
    }

    /** 清理绘制时重复的收尾点和同向共线点。统一为 XY 逆时针。 */
    static bool Outline(const FStudioPiece& Piece, TArray<FVector2D>& P, FString& Error)
    {
        Error.Reset();
        if (!FMath::IsFinite(Piece.Z) || !FMath::IsFinite(Piece.Height) || Piece.Height <= Eps
            || !FMath::IsFinite(Piece.Z + Piece.Height))
        {
            Error = TEXT("请检查底标高，拉伸高度须大于零。");
            return false;
        }
        P.Reset();
        for (const FVector2D& V : Piece.Points)
        {
            if (V.ContainsNaN())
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
            const double U = Group < 2 ? V.X : V.Y * Normal.X - V.X * Normal.Y;
            const double W = Group < 2 ? V.Y : -V.Z;
            Normals[I] = N->AppendElement(FVector3f(Normal));
            UVs[I] = UV->AppendElement(FVector2f(float(U / 100.), float(W / 100.)));
        }
        return N->SetTriangle(T, Normals) == EMeshResult::Ok && UV->SetTriangle(T, UVs) == EMeshResult::Ok;
    }
}

bool FStudioGeometry::Validate(const FStudioPiece& Piece, FString& Error)
{
    TArray<FVector2D> P;
    return StudioGeometry::Outline(Piece, P, Error);
}

bool FStudioGeometry::Split(const FStudioPiece& Piece, FVector2D A, FVector2D B, FStudioPiece& Left, FStudioPiece& Right)
{
    using namespace StudioGeometry;
    FString Error;
    TArray<FVector2D> P;
    if (A.ContainsNaN() || B.ContainsNaN() || A.Equals(B, Eps) || !Outline(Piece, P, Error)) return false;
    const FVector2D Direction = (B - A).GetSafeNormal(Eps * Eps);
    auto Side = [&](FVector2D V)
    {
        const double D = FVector2D::CrossProduct(Direction, V - A);
        return FMath::Abs(D) <= Eps ? 0. : D;
    };
    FStudioPiece L = Piece, R = Piece;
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
    R.Id = FGuid::NewGuid().ToString(EGuidFormats::Digits);
    Left = MoveTemp(L);
    Right = MoveTemp(R);
    return true;
}

bool FStudioGeometry::GenerateMesh(const FStudioPiece& Piece, UE::Geometry::FDynamicMesh3& OutMesh, FString& Error)
{
    using namespace StudioGeometry;
    TArray<FVector2D> P;
    if (!Outline(Piece, P, Error)) return false;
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
        const double H = Piece.bRamp ? Piece.Height * ((V.Y - Range.X) / (Range.Y - Range.X)) : Piece.Height;
        Base.Add(Mesh.AppendVertex(FVector3d(V.X, V.Y, Piece.Z)));
        // 坡脚共用底面顶点，不生成零面积侧壁。
        Top.Add(H <= Eps ? Base.Last() : Mesh.AppendVertex(FVector3d(V.X, V.Y, Piece.Z + H)));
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

UDynamicMeshComponent* FStudioGeometry::Build(AActor* Owner, const FStudioPiece& Piece,
    UMaterialInterface* Material, bool bCollision)
{
    if (!IsInGameThread() || !IsValid(Owner) || !Owner->GetWorld()) return nullptr;
    UE::Geometry::FDynamicMesh3 Mesh;
    FString Error;
    if (!GenerateMesh(Piece, Mesh, Error)) return nullptr;
    auto* Comp = NewObject<UDynamicMeshComponent>(Owner, NAME_None, RF_Transient);
    Comp->SetMobility(EComponentMobility::Movable);
    Comp->SetCanEverAffectNavigation(false);
    Comp->SetGenerateOverlapEvents(false);
    if (Owner->GetRootComponent()) Comp->SetupAttachment(Owner->GetRootComponent());
    Comp->SetAbsolute(true, true, true);
    Comp->SetWorldTransform(FTransform::Identity);
    if (IsValid(Material)) Comp->SetMaterial(0, Material);
    Comp->SetTangentsType(EDynamicMeshComponentTangentsMode::AutoCalculated);
    Comp->SetCastShadow(bCollision);
    Comp->bDisableMeshUVHitResults = true;
    Comp->SetDeferredCollisionUpdatesEnabled(true, false);
    Comp->SetCollisionProfileName(bCollision ? FName(TEXT("BlockAllDynamic")) : FName(TEXT("NoCollision")));
    Comp->SetComplexAsSimpleCollisionEnabled(bCollision, false);
    Comp->SetMesh(MoveTemp(Mesh));
    Comp->SetDeferredCollisionUpdatesEnabled(false, bCollision);
    Comp->RegisterComponent();
    if (!Comp->IsRegistered() || (bCollision && !Comp->IsCollisionEnabled()))
    {
        Comp->DestroyComponent();
        return nullptr;
    }
    return Comp;
}
