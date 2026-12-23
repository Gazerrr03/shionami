#include "LLSession.h"
#include "Camera/CameraActor.h"
#include "EditorViewportClient.h"
#include "DrawDebugHelpers.h"
#include "Engine/World.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "Components/DynamicMeshComponent.h"

FLLState FLLSession::Design() const
{
    return bPlaying ? Live : FLLCommands::Snapshot(Current());
}

FTransform FLLSession::WorkingPlane() const
{
    if (Mode==ELLTool::Cut) return GestureFrame;
    if (bOnPlane && (Mode==ELLTool::Box || Mode==ELLTool::Wall || Mode==ELLTool::Ramp ||
        Mode==ELLTool::Door || Mode==ELLTool::Path)) return Plane;
    return FTransform(FVector(0,0,Anchor.Z));
}

FVector FLLSession::PathPoint(FVector2D P) const { return WorkingPlane().TransformPosition(FVector(P,0)); }
bool FLLSession::ProjectCursor(const FVector& Start,const FVector& Direction)
{
    return FLLModel::Project(Start,Direction,WorkingPlane(),Grid,Cursor);
}

FLLItem FLLSession::DragItem() const
{
    auto Frame=WorkingPlane();
    FVector D=Frame.InverseTransformVector(Cursor-Anchor).GetAbs();
    if (D.IsNearlyZero()) D=FVector(300,300,0);
    const bool Wall=Mode==ELLTool::Wall || Mode==ELLTool::Door;
    if (Wall) { if (D.X>=D.Y) D.Y=30.; else D.X=30.; }
    const double Z=Wall ? FMath::Max(320.,Height) : Mode==ELLTool::Terrain ? 6. : Height;
    const double Min=Mode==ELLTool::Terrain?TerrainCells*5.:Grid;
    auto Piece=Box((Anchor+Cursor)*.5,FMath::Max(Min,D.X),FMath::Max(Min,D.Y),Z,Mode==ELLTool::Ramp,Mode==ELLTool::Door);
    Piece.Pose.SetRotation(Frame.GetRotation());
    return Piece;
}

void FLLSession::TopView()
{
    if (!View.IsValid()) return;
    if(ViewAngle().Pitch>-89.)Desk.Orbit=ViewAngle();
    const FRotator Top(-89.9,0,0);
    if (bField && FieldCamera.IsValid()) FieldCamera->SetActorRotation(Top);
    else ClientForTools().SetViewRotation(Top);
    Navigate(FVector2D::ZeroVector,false,0.);
}

void FLLSession::SetPage(ELLPage Next)
{
    if (!CanEditNow()) return;
    if (!Points.IsEmpty() || bConfirmTool) {Report(TEXT("先完成当前操作，或按 Esc 取消"));return;}
    if(Next==ELLPage::Finish && (bPlaying || IsDraft())){Report(TEXT("请先放入宿主关卡并结束试跑"));return;}
    if (Page==ELLPage::Finish && Page!=Next) Native.CancelCompare();
    Page=Next;
    Desk.Left=FLLWorkspace::EDock::Tools;
    Desk.Reveal(false);
    Desk.bRunTab=Page==ELLPage::Play;
    if(Next==ELLPage::Finish && Native.Selection.IsEmpty() && Chosen.IsValid())Native.Selection.Add(Chosen);
    Tool(ELLTool::Pick);
}

void FLLSession::CancelStroke()
{
    bConfirmTool=bStrokeValid=bNativeStroke=false;
    StrokeSubject.Invalidate();
    StrokeIssue.Reset();
    StrokeBefore.Reset();
    StrokePreview.Reset();
    StrokeEdges.Reset();
}

void FLLSession::CancelGesture()
{
    bPressed=bMoved=false;
    DragStart.Reset();
    if (!bConfirmTool) CancelStroke();
}

bool FLLSession::ConfirmStroke()
{
    bool Done=false;
    if (bStrokeValid)
    {
        if (bNativeStroke)
        {
            Done=StrokeBefore.Contains(StrokeSubject) && StrokePreview.Contains(StrokeSubject) &&
                FLLLandscape::Write(Level.Get(),StrokeBefore[StrokeSubject],StrokePreview[StrokeSubject],StrokeIssue);
            if(Done) Landscape.Selected=StrokePreview[StrokeSubject];
            Report(Done?TEXT("已写入原生地形图层，可撤销"):StrokeIssue);
            CancelStroke();
            return Done;
        }
        auto Now=Design();
        for (auto Key:FLLCommands::Changes(StrokeBefore,StrokePreview))
        {
            const FLLItem* Old=StrokeBefore.Find(Key);
            if ((Old!=nullptr)!=Now.Contains(Key) || (Old && !Now[Key].Same(*Old)))
            {
                Report(TEXT("手势期间目标已变化，本次预览已过期"));
                CancelStroke();
                return false;
            }
            if (const auto* N=StrokePreview.Find(Key)) Now.Add(Key,*N);
            else Now.Remove(Key);
        }
        Done=Change(MoveTemp(Now),StrokeSubject.IsValid()?StrokeSubject:Chosen);
    }
    else if (!StrokeIssue.IsEmpty()) Report(StrokeIssue);
    CancelStroke();
    return Done;
}

void FLLSession::ChooseTerrainBrush(ELLBrush Kind)
{
    BrushMode=Kind;
    Tool(ELLTool::Sculpt);
}

void FLLSession::UndoModifier()
{
    auto S=Design();
    auto* N=S.Find(Chosen);
    if (!N || N->Shape.Modifiers.IsEmpty()) {Report(TEXT("请选择做过实体运算的白盒"));return;}
    N->Shape.Modifiers.Pop();
    Change(MoveTemp(S),Chosen);
}

void FLLSession::Combine(ALLBlock* A)
{
    auto S=Design();
    if (!S.Contains(Chosen) || !A || A->Shape.Id==Chosen || !S.Contains(A->Shape.Id))
    {
        if (A) Chosen=A->Shape.Id;
        Report(TEXT("选好目标后，再点一件白盒作为运算工具"));
        return;
    }
    StrokeBefore=S;
    StrokeSubject=Chosen;
    if (!FLLModel::Combine(S[Chosen],S[A->Shape.Id],SolidOp,StrokeIssue,&StrokeEdges))
    { Report(StrokeIssue);CancelStroke();return; }
    S.Remove(A->Shape.Id);
    StrokePreview=MoveTemp(S);
    bStrokeValid=bConfirmTool=true;
    Report(TEXT("预览已生成，确认后移除工具件。Enter 采纳，Esc 取消"));
}

void FLLSession::Stamp()
{
    const FVector2D Size(GestureFrame.InverseTransformVector(Cursor-Anchor).GetAbs());
    if (Size.GetMin()<1.) { StrokeIssue=TEXT("请拖出有面积的洞口");return; }
    const auto* A=Selected();
    if (!A) return;
    const double Depth=bThrough?A->GetComponentsBoundingBox().GetSize().Size()+10.:ToolDepth;
    auto Volume=Box((Anchor+Cursor)*.5-GestureFrame.GetUnitAxis(EAxis::Z)*Depth,Size.X,Size.Y,Depth+3.);
    Volume.Pose.SetRotation(GestureFrame.GetRotation());
    bStrokeValid=FLLModel::Combine(StrokePreview[Chosen],Volume,ELLSolid::Remove,StrokeIssue);
}

void FLLSession::UpdateBrush(const FHitResult& Hit,int Phase)
{
    auto* A=Cast<ALLBlock>(Hit.GetActor());
    const bool HitNative=!bPlaying && !IsDraft() && Landscape.Contains(Hit);
    bBrushHover=(HitNative || (A && A->Shape.Cells)) && Hit.ImpactNormal.Z>.05;
    if (Phase==0)
    {
        if (!bBrushHover) {Report(TEXT("请在地形块上绘制，先用「新建地块」拖出矩形"));return;}
        bNativeStroke=HitNative;
        if (HitNative)
        {
            if (!Landscape.Refresh(Level.Get(),StrokeIssue)) {Report(StrokeIssue);CancelStroke();return;}
            StrokeSubject=Landscape.Selected->Shape.Id;
            StrokeBefore.Reset();
            StrokeBefore.Add(StrokeSubject,Landscape.Selected.GetValue());
        }
        else
        {
            Chosen=A->Shape.Id;
            StrokeSubject=Chosen;
            StrokeBefore=Design();
        }
        StrokePreview=StrokeBefore;
        BrushZ=Hit.ImpactPoint.Z;
        bPressed=true;
    }
    if (bBrushHover && (!bPressed || HitNative==bNativeStroke))
    {
        BrushAt=Hit.ImpactPoint;
        if (bPressed && (Phase==0 || FVector::Dist2D(LastSample,BrushAt)>FMath::Max(10.,BrushRadius*.22)))
        {
            const int Num=Phase==0 ? 1 : FMath::Clamp(FMath::CeilToInt(FVector::Dist2D(LastSample,BrushAt)/(BrushRadius*.3)),1,64);
            for (int I=1;I<=Num;++I)
            {
                const FVector P=FMath::Lerp(LastSample,BrushAt,double(I)/Num);
                if (FLLModel::Sculpt(StrokePreview,P,BrushRadius,BrushPower,BrushMode,BrushZ,StrokeIssue,StrokeSubject)) bStrokeValid=true;
                else if (!StrokeIssue.Contains(TEXT("没有可改变")))
                {
                    Report(StrokeIssue);
                    CancelGesture();
                    return;
                }
            }
            LastSample=BrushAt;
        }
    }
    if (Phase==2 && bPressed)
    {
        bPressed=false;
        ConfirmStroke();
    }
}

void FLLSession::UpdateSketch(const FVector& Start,const FVector& Direction,FVector2D UV)
{
    auto& Target=StrokePreview[Chosen];
    Target=StrokeBefore[Chosen];
    bStrokeValid=false;
    if (Mode==ELLTool::Pull)
    {
        const double Delta=FMath::GridSnap((GestureUV.Y-UV.Y)*Distance,Grid);
        Target.Shape.Height=FMath::Max(1.,Target.Shape.Height+Delta);
        bStrokeValid=ALLBlock::Validate(Target.Shape,StrokeIssue);
        return;
    }
    if (!FLLModel::Project(Start,Direction,GestureFrame,Grid,Cursor)) return;
    if (Mode==ELLTool::Stamp) return;
    FVector2D Delta(GestureFrame.InverseTransformVector(Cursor-Anchor));
    bStrokeValid=FLLModel::Sketch(Target.Shape,PointIndex,Mode==ELLTool::Edge,Delta,StrokeIssue);
}

// 每笔编辑先冻结原始身份与参数，松手时重读同一目标。试跑与编辑世界共用这一套手势。
void FLLSession::ModelPointer(const FVector& Start,const FVector& Direction,const FHitResult& Hit,int Phase,FVector2D UV)
{
    if (Mode==ELLTool::Landscape)
    {
        if (Phase==0 && !bPlaying && !IsDraft())
        {
            FString Error;
            if (!Landscape.Select(Level.Get(),Hit,Error)) {Report(Error);return;}
            Tool(ELLTool::Sculpt);
            Report(TEXT("已选中原生组件，确认图层后可直接雕刻或进入试跑"));
        }
        return;
    }
    if (Mode==ELLTool::Sculpt) {UpdateBrush(Hit,Phase);return;}
    if (Phase==0)
    {
        auto* A=Cast<ALLBlock>(Hit.GetActor());
        if (Mode==ELLTool::Plane)
        {
            if(!Hit.bBlockingHit) {Report(TEXT("请点击工作面"));return;}
            Plane=FLLModel::Surface(Hit.ImpactPoint,Hit.ImpactNormal);
            bOnPlane=true;
            Tool(ELLTool::Box);
            Report(TEXT("工作面已锁定，可切换体块或自由轮廓搭建"));
            return;
        }
        if (Mode==ELLTool::Boolean) {Combine(A);return;}
        const bool bSketch=Mode==ELLTool::Vertex || Mode==ELLTool::Edge;
        if (!A && bSketch) A=Selected();
        if (!A) {Report(TEXT("请从白盒表面开始"));return;}
        Chosen=A->Shape.Id;
        GestureUV=UV;
        if (Mode==ELLTool::Stamp) GestureFrame=FLLModel::Surface(Hit.ImpactPoint,Hit.ImpactNormal);
        else
        {
            GestureFrame=A->GetActorTransform();
            GestureFrame.SetLocation(GestureFrame.TransformPosition(FVector(0,0,A->Shape.Height)));
        }
        if (!FLLModel::Project(Start,Direction,GestureFrame,Grid,Anchor)) return;
        Cursor=Anchor;
        if (bSketch)
        {
            double Best=DBL_MAX;
            const FVector2D P(GestureFrame.InverseTransformPosition(Anchor));
            const auto& Shape=A->Shape.Points;
            for(int I=0;I<Shape.Num();++I)
            {
                FVector2D H=Shape[I];
                if(Mode==ELLTool::Edge)
                {
                    auto D=Shape[(I+1)%Shape.Num()]-H;
                    H+=D*FMath::Clamp(FVector2D::DotProduct(P-H,D)/FMath::Max(1.e-6,D.SizeSquared()),0.,1.);
                }
                const double D=(H-P).SizeSquared();
                if(D<Best) {Best=D;PointIndex=I;}
            }
        }
        StrokeSubject=Chosen;
        StrokePreview=StrokeBefore=Design();
        bPressed=StrokeBefore.Contains(Chosen);
        return;
    }
    if (!bPressed || !StrokePreview.Contains(Chosen)) return;
    UpdateSketch(Start,Direction,UV);
    if (Phase==2)
    {
        bPressed=false;
        if(Mode==ELLTool::Stamp) Stamp();
        ConfirmStroke();
    }
}

void FLLSession::DrawModel()
{
    auto* W=Current();
    const FColor Line(21,185,237),Light(255,222,0);
    auto Link=[&](FVector A,FVector B,FColor Ink,float Thick=1.5f){DrawDebugLine(W,A,B,Ink,false,-1,1,Thick);};
    if(bOnPlane && Mode!=ELLTool::Sculpt)
    {
        const FVector O=Plane.GetLocation();
        for(int I=0;I<3;++I) Link(O,O+Plane.GetUnitAxis(EAxis::Type(I+1))*95.,I==2?Light:Line,2.f);
    }
    if (Page==ELLPage::Terrain && !IsDraft()) Landscape.Outline(W);
    if (Mode==ELLTool::Sculpt && bBrushHover)
        DrawDebugCircle(W,BrushAt+FVector(0,0,3),BrushRadius,52,Light,false,-1,1,2,FVector::ForwardVector,FVector::RightVector,false);
    if (Mode==ELLTool::Stamp && bPressed)
    {
        const FVector Offset=GestureFrame.InverseTransformVector(Cursor-Anchor);
        const FVector P=Anchor+GestureFrame.GetUnitAxis(EAxis::X)*Offset.X,Q=Anchor+GestureFrame.GetUnitAxis(EAxis::Y)*Offset.Y;
        Link(Anchor,P,Line);Link(Anchor,Q,Line);Link(Cursor,P,Line);Link(Cursor,Q,Line);
    }
    if (!bStrokeValid) return;
    if (bConfirmTool)
    {
        for(int I=1;I<StrokeEdges.Num();I+=2) Link(StrokeEdges[I-1],StrokeEdges[I],Line,1.4f);
        return;
    }
    for(auto Key:FLLCommands::Changes(StrokeBefore,StrokePreview))
    {
        const auto* N=StrokePreview.Find(Key);
        if (!N) continue;
        const auto& S=N->Shape;
        if (S.Cells>0)
        {
            auto At=[&](int X,int Y){return N->Pose.TransformPosition(S.SamplePoint(X,Y));};
            const FIntRect Range=FLLModel::BrushRegion(*N,BrushAt,BrushRadius*2.5);
            const int Stride=FMath::Max(1,FMath::DivideAndRoundUp(FMath::Max(Range.Width(),Range.Height()),48));
            for (int X=Range.Min.X;X<Range.Max.X;X+=Stride) for(int Y=Range.Min.Y;Y<Range.Max.Y;Y+=Stride)
            {
                FVector V=At(X,Y);
                if (FVector::Dist2D(V,BrushAt)>BrushRadius*2.5) continue;
                if (Y<S.Cells) Link(V,At(X,FMath::Min(S.Cells,Y+Stride)),Line,1.);
                if (X<S.Cells) Link(V,At(FMath::Min(S.Cells,X+Stride),Y),Line,1.);
            }
        }
        else for(int I=0;I<S.Points.Num();++I)
        {
            auto At=[&](int J){return N->Pose.TransformPosition(FVector(S.Points[J],S.Height));};
            Link(At(I),At((I+1)%S.Points.Num()),Line,2.);
            DrawDebugPoint(W,At(I),I==PointIndex?13.f:8.f,Line,false,-1,1);
        }
    }
}

FString FLLSession::ModelHint() const
{
    if (bConfirmTool) return TEXT("确认后合并两件并移除工具件    Enter 确认    Esc 取消");
    switch(Mode)
    {
        case ELLTool::Plane: return TEXT("点选斜坡、墙或平台表面，锁定局部工作面");
        case ELLTool::Vertex: return TEXT("拖动顶面附近的轮廓点，松手后检查自交并生成实体");
        case ELLTool::Edge: return TEXT("拖动顶面一条边，同时移动两端的顶点");
        case ELLTool::Pull: return TEXT("在白盒上向上或向下拖动，沿局部高度拉伸");
        case ELLTool::Stamp: return TEXT("在任意平面上拖出矩形，向实体内部挖孔，可多次操作");
        case ELLTool::Boolean: return TEXT("先选目标，再点击另一件作为工具，检查预览后确认");
        case ELLTool::Terrain: return TEXT("拖动创建地块，可与同采样间距的相邻地块连续雕刻");
        case ELLTool::Landscape: return TEXT("点击原生地形，选区与顶层将显示在左侧，试跑时仅替换选区");
        case ELLTool::Sculpt: return TEXT("在地形上按住左键绘制，松手提交整笔，支持 Ctrl+Z");
        default: return FString();
    }
}
