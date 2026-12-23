#include "LLSession.h"
#include "LLModel.h"
#include "Engine/World.h"
#include "Editor.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "Components/DynamicMeshComponent.h"

void FLLSession::TestExit(bool Passed, const FString& Detail)
{
    if (!bQA) return;
    // 输入、采样与计时结束后再压缩跑图画面，全部成功后才能发出通过回执。
    for(auto& Write:PendingQAShots)
    {
        if(!Write())Passed=false;
        Write.Reset();
    }
    PendingQAShots.Reset();
    if (Passed) { UE_LOG(LogTemp,Display,TEXT("LLQA PASS [%s] %s"),*Suite,*Detail); }
    else UE_LOG(LogTemp,Error,TEXT("LLQA FAIL [%s] %s"),*Suite,*Detail);
    Stage=-1;
    FPlatformMisc::RequestExit(false);
}

void FLLSession::CheckModel()
{
    using namespace UE::Geometry;
    FString Why;
    auto Require=[&](bool Condition,const TCHAR* Step)
    {
        if (Condition) { UE_LOG(LogTemp,Display,TEXT("LLQA model OK %s"),Step); }
        else TestExit(false,FString(Step)+TEXT(" ")+Why+TEXT(" ")+Notice);
        return Condition;
    };
    FDynamicMesh3 Solid;
    auto A=Box(FVector(0,0,Ground),600.,100.,360.);
    if (!Require(A.Shape.Build(Solid,Why) && Solid.TriangleCount()==12,TEXT("prism"))) return;
    auto Tool=Box(FVector::ZeroVector,125.,150.,280.);
    for(double X : {-140.,140.})
    {
        FLLVolume V;
        V.Ring=Tool.Shape.Points; V.Depth=Tool.Shape.Height;
        V.Local=FTransform(FVector(X,0,-20.));
        A.Shape.Modifiers.Add(V);
    }
    if (!Require(A.Shape.Build(Solid,Why) && Solid.IsClosed(),TEXT("two cutouts"))) return;
    FLLState S;
    S.Add(A.Shape.Id,A);
    if (!Require(Change(S,A.Shape.Id),TEXT("mesh commit"))) return;
    auto Blocked=[&](double X)
    {
        FHitResult Hit;
        return Current()->LineTraceSingleByChannel(Hit,FVector(X,-160,Ground+130.),FVector(X,160,Ground+130.),ECC_Pawn);
    };
    if (!Require(Blocked(0) && !Blocked(-140) && !Blocked(140),TEXT("passable holes and solid center"))) return;
    FLLShape Left,Right;
    if (!Require(A.Shape.Slice(FVector(0,0,125),FVector(1,0,.26),Left,Right,Why),TEXT("angled split"))) return;
    if (!Require(Left.Id==A.Shape.Id && Left.Id!=Right.Id,TEXT("split identities"))) return;
    auto T=Box(FVector(0,-550,Ground-120.),800.,800.,120.);
    T.Shape.Cells=16;
    T.Shape.Elevation.SetNumZeroed(17*17);
    T.Shape.Elevation[8*17+8]=125.;
    if (!Require(T.Shape.Build(Solid,Why) && Solid.IsClosed() && Solid.CheckValidity({},EValidityCheckFailMode::ReturnOnly),TEXT("closed terrain"))) return;
    S.Add(T.Shape.Id,T);
    if (!Require(Change(S,T.Shape.Id),TEXT("terrain commit"))) return;
    FHitResult Hit;
    FVector P=T.Pose.GetLocation()+FVector(0,0,550.);
    if (!Require(Current()->LineTraceSingleByChannel(Hit,P,P-FVector(0,0,600.),ECC_Pawn) &&
        FMath::Abs(Hit.ImpactPoint.Z-Ground-125.)<1.,TEXT("terrain collision"))) return;
    auto Other=T;
    Other.Shape.Id=FGuid::NewGuid();
    Other.Pose.AddToTranslation(FVector(800,0,0));
    S.Add(Other.Shape.Id,Other);
    const FVector Seam(400.,-550.,Ground);
    if (!Require(FLLModel::Sculpt(S,Seam,210.,70.,ELLBrush::Raise,0.,Why) &&
            S[T.Shape.Id].Shape.Elevation[8*17+16]==70. && S[Other.Shape.Id].Shape.Elevation[8*17]==70.,TEXT("shared terrain samples"))) return;
    for (auto Op:{ELLBrush::Smooth,ELLBrush::Lower,ELLBrush::Level})
        if (!Require(FLLModel::Sculpt(S,Seam,180.,9.,Op,Ground+40.,Why),TEXT("brush"))) return;
    if (!Require(Change(S,Other.Shape.Id),TEXT("two sculpted tiles"))) return;
    auto Extra=Box(FVector(0,650,Ground),400.,400.,180.);
    auto Knife=Box(FVector(190,675,Ground+55.),400.,180.,80.);
    TArray<FVector> Creases;
    Knife.Shape.bProtected=true;
    if(!Require(!FLLModel::Combine(Extra,Knife,ELLSolid::Merge,Why,&Creases) && Creases.IsEmpty() &&
        Extra.Shape.Modifiers.IsEmpty(),TEXT("preserve locked tool"))) return;
    Knife.Shape.bProtected=false;
    if(!Require(FLLModel::Combine(Extra,Knife,ELLSolid::Merge,Why,&Creases) && Creases.Num()>=24 &&
        Creases.Num()%2==0,TEXT("union and crease preview"))) return;
    // 独立枚举全图半径内的样本，校验旋转、非等比缩放和斜四边形没有在裁剪时丢点。
    auto Skew=T;
    Skew.Shape.Points[2].X+=75.;
    Skew.Shape.Points[3].X+=75.;
    Skew.Pose.SetRotation(FRotator(0.,-33.,0.).Quaternion());
    Skew.Pose.SetScale3D(FVector(1.3,.65,1.));
    const FVector Aim=Skew.Pose.TransformPosition(Skew.Shape.SamplePoint(5,8))+FVector(2.,-5.,0.);
    const FIntRect Search=FLLModel::BrushRegion(Skew,Aim,98.);
    bool Valid=Search.Area()>0 && Search.Area()<100;
    for(int Y=0;Y<=16;++Y) for(int X=0;X<=16;++X)
        if (FVector::Dist2D(Aim,Skew.Pose.TransformPosition(Skew.Shape.SamplePoint(X,Y)))<98.)
            Valid&=Search.Contains(FIntPoint(X,Y));
    if(!Require(Valid,TEXT("bounded brush on skew rotated nonuniform grid")))return;
    Knife.Pose.AddToTranslation(FVector(-120,0,40.));
    if(!Require(FLLModel::Combine(Extra,Knife,ELLSolid::Keep,Why),TEXT("intersect")))return;
    auto Sketch=Box(FVector::ZeroVector,300,400,128);
    if(!Require(FLLModel::Sketch(Sketch.Shape,2,false,FVector2D(60,0),Why) &&
        FLLModel::Sketch(Sketch.Shape,0,true,FVector2D(0,-40),Why),TEXT("vertex and edge")))return;
    FTransform WallFrame=FLLModel::Surface(FVector(100,0,0),FVector::ForwardVector);
    FVector Projected;
    if(!Require(FLLModel::Project(FVector(900,52,63),-FVector::ForwardVector,WallFrame,25.,Projected)
        && Projected.Equals(FVector(100,50,75),.01),TEXT("surface grid")))return;
    Capture(TEXT("model"));
    TestExit(true,TEXT("model feature stack"));
}
