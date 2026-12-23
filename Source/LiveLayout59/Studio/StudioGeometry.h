#pragma once

#include "CoreMinimal.h"

class AActor;
class UDynamicMeshComponent;
class UMaterialInterface;
namespace UE::Geometry { class FDynamicMesh3; }

/** 一个可编辑白盒。底面为世界 XY 厘米坐标，坡道从最低 Y 处向 +Y 升高。 */
struct FStudioPiece
{
    FString Id;
    TArray<FVector2D> Points;
    double Z = 0;
    double Height = 200;
    bool bRamp = false;
};

/** 运行时与编辑器共用的白盒几何。计算失败时保留原件。 */
struct FStudioGeometry
{
    /** 接受顺时针或逆时针的单一简单轮廓，拒绝自交和折返。 */
    static bool Validate(const FStudioPiece& Piece, FString& Error);

    /** 沿 A 到 B 的有向直线切成两件，左件保留原 ID。仅接受能保留原坡面的切法。 */
    static bool Split(const FStudioPiece& Piece, FVector2D A, FVector2D B, FStudioPiece& Left, FStudioPiece& Right);

    /** 输出闭合网格，顶点为世界厘米坐标，可直接供编辑器提取。 */
    static bool GenerateMesh(const FStudioPiece& Piece, UE::Geometry::FDynamicMesh3& OutMesh, FString& Error);

    /** 在游戏线程注册动态网格。需要碰撞时，注册前同步构建三角面碰撞。 */
    static UDynamicMeshComponent* Build(AActor* Owner, const FStudioPiece& Piece, UMaterialInterface* Material, bool bCollision);
};
