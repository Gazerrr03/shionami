#include "LLModel.h"
#include "DynamicMesh/DynamicMesh3.h"

FTransform FLLModel::Surface(FVector Origin,FVector Normal)
{
    Normal=Normal.GetSafeNormal();
    const FVector Right=FMath::Abs(Normal.Z)>.99?FVector::ForwardVector:FVector::CrossProduct(FVector::UpVector,Normal).GetSafeNormal();
    return FTransform(FRotationMatrix::MakeFromZX(Normal,Right).ToQuat(),Origin);
}

bool FLLModel::Project(FVector Start,FVector Direction,const FTransform& Frame,double Step,FVector& World)
{
    const FVector D=Frame.InverseTransformVector(Direction);
    const FVector A=Frame.InverseTransformPosition(Start);
    if (FMath::Abs(D.Z)<1.e-6) return false;
    const double T=-A.Z/D.Z;
    if (T<=0 || T>300000.) return false;
    const FVector B=A+D*T;
    World=Frame.TransformPosition(FVector(FMath::GridSnap(B.X,Step),FMath::GridSnap(B.Y,Step),0));
    return true;
}

bool FLLModel::Sketch(FLLShape& Target,int32 Vertex,bool Edge,FVector2D Delta,FString& Error)
{
    if (Target.Cells || Target.bProtected || !Target.Points.IsValidIndex(Vertex)) {Error=TEXT("轮廓不可编辑");return false;}
    FLLShape Out=Target;
    Out.Points[Vertex]+=Delta;
    if (Edge) Out.Points[(Vertex+1)%Out.Points.Num()]+=Delta;
    if (!ALLBlock::Validate(Out,Error)) return false;
    Target=MoveTemp(Out);
    return true;
}

bool FLLModel::Combine(FLLItem& Target,const FLLItem& Tool,ELLSolid Kind,FString& Error,TArray<FVector>* PreviewEdges)
{
    if(PreviewEdges) PreviewEdges->Reset();
    if (Tool.Shape.bProtected) { Error=TEXT("已锁定的工具件不能在确认时移除");return false; }
    if (Target.Shape.Id==Tool.Shape.Id || Target.Shape.bProtected || Tool.Shape.bDoor || Tool.Shape.Cells || Tool.Shape.Modifiers.Num())
    {
        Error=TEXT("工具需要另一件普通拉伸体、坡道或多边形");
        return false;
    }
    const FTransform Rel=Tool.Pose.GetRelativeTransform(Target.Pose);
    // 非均匀缩放有时会引入剪切，拒绝使用失真的相对变换。
    for (FVector Axis : {FVector::ForwardVector,FVector::RightVector,FVector::UpVector})
        if (!Target.Pose.TransformVector(Rel.TransformVector(Axis)).Equals(Tool.Pose.TransformVector(Axis),.0001))
        { Error=TEXT("目标含非均匀缩放，请把尺寸改入轮廓后再运算");return false; }
    FLLVolume V;
    V.Ring=Tool.Shape.Points;
    V.Depth=Tool.Shape.Height;
    V.Local=Rel;
    V.bSlope=Tool.Shape.bRamp;
    V.Kind=Kind;
    FLLShape S=Target.Shape;
    S.Modifiers.Add(MoveTemp(V));
    UE::Geometry::FDynamicMesh3 Candidate;
    if (!S.Build(Candidate,Error)) return false;
    // 从已验证的同一张网格提取折边，等待确认时不再反复求布尔或显示共面三角线。
    if (PreviewEdges)
    {
        constexpr int32 MaxLines=5000;
        for (int32 I:Candidate.EdgeIndicesItr())
        {
            const auto T=Candidate.GetEdgeT(I);
            if (T.B>=0 && FVector::DotProduct(Candidate.GetTriNormal(T.A),Candidate.GetTriNormal(T.B))>.9998) continue;
            const auto Ends=Candidate.GetEdgeV(I);
            PreviewEdges->Add(Target.Pose.TransformPosition(Candidate.GetVertex(Ends.A)));
            PreviewEdges->Add(Target.Pose.TransformPosition(Candidate.GetVertex(Ends.B)));
        }
        if(PreviewEdges->Num()>MaxLines*2)
        {
            // 极密地形均匀抽取预览折边。不会改变实体、碰撞或实际提交结果。
            const double Stride=PreviewEdges->Num()/(2.*MaxLines);
            for(int32 J=0;J<MaxLines;++J)
            {
                const int32 Src=FMath::FloorToInt(J*Stride)*2;
                (*PreviewEdges)[2*J]=(*PreviewEdges)[Src];
                (*PreviewEdges)[2*J+1]=(*PreviewEdges)[Src+1];
            }
            PreviewEdges->SetNum(MaxLines*2,EAllowShrinking::No);
        }
    }
    Target.Shape=MoveTemp(S);
    return true;
}

bool FLLModel::Terrain(FLLItem& Target,int32 N,double Thickness,FString& Error)
{
    if (N<2 || N>96 || Thickness<1. || !FMath::IsFinite(Thickness) || Target.Shape.bProtected || Target.Shape.Cells ||
        Target.Shape.Modifiers.Num() || Target.Shape.bRamp || Target.Shape.bDoor)
    { Error=TEXT("请选择矩形平台，地形分辨率为 2 至 96 格");return false; }
    FLLShape S=Target.Shape;
    S.Height=Thickness;
    S.Cells=N;
    S.Elevation.SetNumZeroed((N+1)*(N+1));
    if (!ALLBlock::Validate(S,Error)) return false;
    Target.Pose.AddToTranslation(Target.Pose.TransformVector(FVector(0,0,Target.Shape.Height-Thickness)));
    Target.Shape=MoveTemp(S);
    return true;
}

namespace
{
    FIntPoint SeamKey(FVector P) { return FIntPoint(FMath::RoundToInt(P.X*10.),FMath::RoundToInt(P.Y*10.)); }

    bool Brushable(const FLLItem& Item)
    {
        return Item.Shape.Cells>0 && Item.Pose.GetUnitAxis(EAxis::Z).Z>.99999 && Item.Pose.GetScale3D().Z>.001;
    }
}

bool FLLModel::ValidateSeams(const FLLState& State,const TSet<FGuid>& Edited,FString& Error)
{
    // 只比较共边块，重叠楼层不互相吸附。斜置地块需先恢复水平。
    for (auto Key : Edited)
    {
        const auto* Tile=State.Find(Key);
        if (!Tile || !Tile->Shape.Cells) continue;
        if (!Brushable(*Tile)) { Error=TEXT("笔刷仅支持 Z 轴朝上的地块");return false; }
        const int N=Tile->Shape.Cells;
        auto At=[](const FLLItem& A,int I,int J){return A.Pose.TransformPosition(A.Shape.SamplePoint(I,J));};
        for (const auto& Row:State)
        {
            if (Row.Key==Key || !Brushable(Row.Value) || Row.Value.Shape.IsLandscape()!=Tile->Shape.IsLandscape()) continue;
            const FLLItem& B=Row.Value;
            const int M=B.Shape.Cells;
            if (FMath::Abs(B.Pose.GetLocation().Z-Tile->Pose.GetLocation().Z)>.1) continue;
            const FIntPoint ACorner[]={{0,0},{N,0},{N,N},{0,N}};
            const FIntPoint BCorner[]={{0,0},{M,0},{M,M},{0,M}};
            for (int I=0;I<4;++I) for (int J=0;J<4;++J)
            {
                auto P=ACorner[I],Q=ACorner[(I+1)%4],U=BCorner[J],V=BCorner[(J+1)%4];
                const FVector A0=At(*Tile,P.X,P.Y),A1=At(*Tile,Q.X,Q.Y),B0=At(B,U.X,U.Y),B1=At(B,V.X,V.Y);
                const FVector Dir=(A1-A0).GetSafeNormal2D();
                if (FVector::DotProduct(Dir,(B1-B0).GetSafeNormal2D())>-.99999 ||
                    FMath::Abs(FVector::CrossProduct(Dir,B0-A0).Z)>.05) continue;
                const double L=FVector::Dist2D(A0,A1);
                const double Upper=FMath::Min(L,FVector::DotProduct(B0-A0,Dir));
                const double Lower=FMath::Max(0.,FVector::DotProduct(B1-A0,Dir));
                if (Upper-Lower<.05) continue;
                const double Step=L/N;
                if (FMath::Abs(Step-FVector::Dist2D(B0,B1)/M)>.02 ||
                    FMath::Abs(FMath::GridSnap(Lower,Step)-Lower)>.05 ||
                    FMath::Abs(FMath::GridSnap(Upper,Step)-Upper)>.05)
                {Error=TEXT("相邻地块采样间距或原点不匹配，避免形成裂缝");return false;}
                TMap<FIntPoint,double> Border;
                for (int K=0;K<=M;++K)
                {
                    FVector Point=At(B,U.X+(V.X-U.X)*K/M,U.Y+(V.Y-U.Y)*K/M);
                    Border.Add(SeamKey(Point),Point.Z);
                }
                for(int K=0;K<=N;++K) if (K*Step>=Lower-.01 && K*Step<=Upper+.01)
                {
                    const FVector Point=At(*Tile,P.X+(Q.X-P.X)*K/N,P.Y+(Q.Y-P.Y)*K/N);
                    const double* Height=Border.Find(SeamKey(Point));
                    if (!Height || FMath::Abs(Point.Z-*Height)>.1) {Error=TEXT("地形公共边高度不一致，已保留原地形");return false;}
                }
            }
        }
    }
    return true;
}

FIntRect FLLModel::BrushRegion(const FLLItem& Item,const FVector& Center,double Radius,int32 Border)
{
    const auto& Shape=Item.Shape;
    const int32 N=Shape.Cells;
    if(N<1 || Shape.Points.Num()!=4) return FIntRect(0,0,0,0);
    const FVector Base=Item.Pose.TransformPosition(FVector(Shape.Points[0],0));
    const FVector X=Item.Pose.TransformVector(FVector((Shape.Points[1]-Shape.Points[0])/N,0));
    const FVector Y=Item.Pose.TransformVector(FVector((Shape.Points[3]-Shape.Points[0])/N,0));
    const double Area=FVector::CrossProduct(X,Y).Z;
    if (FMath::Abs(Area)<.00001 || Item.Pose.GetUnitAxis(EAxis::Z).SizeSquared2D()>1.e-12)
        return FIntRect(0,0,N+1,N+1);
    const FVector D=Center-Base;
    const double I=FVector::CrossProduct(D,Y).Z/Area,J=FVector::CrossProduct(X,D).Z/Area;
    const double R=Radius/FMath::Abs(Area);
    const double W=R*Y.Size2D()+Border,H=R*X.Size2D()+Border;
    const auto Clamp=[N](double Coord){return FMath::FloorToInt(FMath::Clamp(Coord,0.,double(N+1)));};
    return FIntRect(Clamp(I-W),Clamp(J-H),Clamp(I+W+1.),Clamp(J+H+1.));
}

bool FLLModel::Sculpt(FLLState& State,const FVector& Center,double Radius,double Amount,ELLBrush Mode,double AimZ,FString& Error,FGuid Subject)
{
    if (Center.ContainsNaN() || !FMath::IsFinite(Radius) || !FMath::IsFinite(Amount) || !FMath::IsFinite(AimZ)
        || Radius<1. || Radius>50000. || Amount<.01 || Amount>5000.) { Error=TEXT("笔刷范围或强度无效");return false; }
    struct FChange { FGuid Id; int Index; double Old; double New; };
    TArray<FChange> Ops;
    TSet<FGuid> Edited;
    const auto* Target=State.Find(Subject);
    const bool Native=Target && Target->Shape.IsLandscape();
    auto InScope=[&](const FLLItem& Item)
    {
        return Brushable(Item) && (Native?Item.Shape.Id==Subject:!Item.Shape.IsLandscape());
    };
    TMap<FIntPoint, double> Neighbors;
    if (Mode==ELLBrush::Smooth)
    {
        for (auto& P : State) if (InScope(P.Value))
        {
            const auto Bounds=BrushRegion(P.Value,Center,Radius,1);
            for(int Y=Bounds.Min.Y;Y<Bounds.Max.Y;++Y) for(int X=Bounds.Min.X;X<Bounds.Max.X;++X)
            {
                FVector V=P.Value.Pose.TransformPosition(P.Value.Shape.SamplePoint(X,Y));
                Neighbors.Add(SeamKey(V),V.Z);
            }
        }
    }
    for (auto& P:State) if (InScope(P.Value))
    {
        auto& S=P.Value.Shape;
        const auto& Pose=P.Value.Pose;
        const int N=S.Cells;
        const FVector DX=Pose.TransformVector(FVector((S.Points[1]-S.Points[0])/N,0));
        const FVector DY=Pose.TransformVector(FVector((S.Points[3]-S.Points[0])/N,0));
        const double Scale=Pose.GetScale3D().Z;
        const auto Bounds=BrushRegion(P.Value,Center,Radius);
        for(int Y=Bounds.Min.Y;Y<Bounds.Max.Y;++Y) for(int X=Bounds.Min.X;X<Bounds.Max.X;++X)
        {
            // 外圈与相邻 Landscape 共享，局部试改保持边界一致。
            if (S.IsLandscape() && (!X || !Y || X==N || Y==N)) continue;
            const int I=Y*(N+1)+X;
            const FVector V=Pose.TransformPosition(S.SamplePoint(X,Y));
            const double T=1.-FVector::Dist2D(V,Center)/Radius;
            if (T<=0.) continue;
            if (S.bProtected || S.Modifiers.Num()) { Error=TEXT("笔刷范围包含已锁定或已切割地形，已取消本笔");return false; }
            const double K=T*T*(3.-2.*T);
            double Dz=Mode==ELLBrush::Lower?-Amount:Amount;
            if (Mode==ELLBrush::Level) Dz=FMath::Clamp(AimZ-V.Z,-Amount,Amount);
            if (Mode==ELLBrush::Smooth)
            {
                double H=V.Z; int Count=1;
                for (auto D:{DX,-DX,DY,-DY})
                    if (const double* H0=Neighbors.Find(SeamKey(V+D))) { H+=*H0; ++Count; }
                Dz=FMath::Clamp(H/Count-V.Z,-Amount,Amount);
            }
            double Next=FMath::Clamp(S.Elevation[I]+Dz*K/Scale,1.-S.Height,1000000.-S.Height);
            if (S.IsLandscape() && S.VerticalUnit>0.)
                Next=FMath::Clamp(FMath::GridSnap(Next,S.VerticalUnit),-32768.*S.VerticalUnit,32767.*S.VerticalUnit);
            if (FMath::Abs(Next-S.Elevation[I])>.0001)
            {
                Ops.Add({P.Key,I,S.Elevation[I],Next});
                Edited.Add(P.Key);
            }
        }
    }
    if (!Ops.Num()) {Error=TEXT("笔刷内没有可改变的地形格点");return false;}
    for (auto Op:Ops) State[Op.Id].Shape.Elevation[Op.Index]=Op.New;
    if (!ValidateSeams(State,Edited,Error))
    {
        for (auto Op:Ops) State[Op.Id].Shape.Elevation[Op.Index]=Op.Old;
        return false;
    }
    Error.Reset();
    return true;
}
