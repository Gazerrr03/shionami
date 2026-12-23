#include "LLUI.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "Components/DynamicMeshComponent.h"
#include "Camera/CameraActor.h"
#include "GameFramework/PlayerController.h"
#include "DrawDebugHelpers.h"
#include "EngineUtils.h"
#include "Components/LineBatchComponent.h"
#include "EditorViewportClient.h"
#include "Engine/World.h"
#include "InputCoreTypes.h"
#include "SceneView.h"
#include "Rendering/DrawElements.h"
#include "Layout/Children.h"

static FVector2D LLMouse(const FGeometry& G, const FPointerEvent& E)
{
    return G.AbsoluteToLocal(E.GetScreenSpacePosition()) / G.GetLocalSize();
}

FReply SLLCanvas::OnMouseButtonDown(const FGeometry& G, const FPointerEvent& E)
{
    if (HasMouseCapture()) return FReply::Handled();
    StopFlight();
    Button = E.GetEffectingButton();
    if (Button == EKeys::LeftMouseButton)
    {
        const auto Pixel=G.AbsoluteToLocal(E.GetScreenSpacePosition());
        for(const auto& Marker:Owner->PlanMarkers)
        {
            if(!Marker.bStop || !Owner->Course.bGuide || Owner->Desk.Left!=FLLWorkspace::EDock::Drafts)continue;
            const auto Diff=Pixel-Marker.UV*G.GetLocalSize();
            if(FMath::Abs(Diff.X)>14 || FMath::Abs(Diff.Y)>11)continue;
            Owner->SelectStop(Marker.Step-1-Owner->Course.Index,false);
            Button=FKey();
            return FReply::Handled().SetUserFocus(SharedThis(this));
        }
        Owner->Pointer(LLMouse(G,E),0);
    }
    return FReply::Handled().CaptureMouse(SharedThis(this)).SetUserFocus(SharedThis(this));
}

FReply SLLCanvas::OnMouseMove(const FGeometry& G, const FPointerEvent& E)
{
    if (!HasMouseCapture() || Button == EKeys::LeftMouseButton) Owner->Pointer(LLMouse(G,E),1);
    else if (bFlying && Button==EKeys::RightMouseButton)
    {
        const auto D=E.GetCursorDelta();
        if(Owner->bField && !Owner->FieldCamera.IsValid()) return FReply::Handled();
        auto& Client=Owner->ClientForTools();
        auto Rot=Owner->bField?Owner->FieldCamera->GetActorRotation():Client.GetViewRotation();
        const auto Position=Owner->bField?Owner->FieldCamera->GetActorLocation():Client.GetViewLocation();
        Rot.Yaw+=D.X*.21;
        Rot.Pitch=FMath::Clamp(Rot.Pitch-D.Y*.21,-89.9,89.9);
        Owner->Focus=Position+Rot.Vector()*Owner->Distance;
        if (Owner->bField) Owner->FieldCamera->SetActorRotation(Rot);
        else {Owner->Course.bOverview=false;Client.SetViewRotation(Rot);Client.Invalidate();}
    }
    else Owner->Navigate(E.GetCursorDelta(),Button == EKeys::RightMouseButton,0.);
    return FReply::Handled();
}

FReply SLLCanvas::OnMouseButtonUp(const FGeometry& G, const FPointerEvent& E)
{
    if (HasMouseCapture() && Button != E.GetEffectingButton()) return FReply::Handled();
    if (HasMouseCapture() && Button == EKeys::LeftMouseButton) Owner->Pointer(LLMouse(G,E),2);
    Button = FKey();
    StopFlight();
    return FReply::Handled().ReleaseMouseCapture();
}

FReply SLLCanvas::OnMouseWheel(const FGeometry&, const FPointerEvent& E)
{
    Owner->Navigate(FVector2D::ZeroVector,false,E.GetWheelDelta());
    return FReply::Handled().SetUserFocus(SharedThis(this));
}

void SLLCanvas::OnMouseCaptureLost(const FCaptureLostEvent&)
{
    Button=FKey();
    StopFlight();
    if (Owner->bPressed) Owner->CancelGesture();
}

void SLLCanvas::OnFocusLost(const FFocusEvent&)
{
    StopFlight();
    if (Owner->bPressed) Owner->CancelGesture();
}

FReply SLLCanvas::OnKeyDown(const FGeometry&, const FKeyEvent& E)
{
    if (HasMouseCapture() && Button==EKeys::RightMouseButton)
    {
        const auto K=E.GetKey();
        bFast=E.IsShiftDown();
        if(K==EKeys::W || K==EKeys::A || K==EKeys::S || K==EKeys::D || K==EKeys::Q || K==EKeys::E)
        {
            bFlying=true;
            FlightKeys.Add(K);
        }
        return FReply::Handled();
    }
    if (!E.IsRepeat()) Owner->Action(E.GetKey(), E.IsControlDown());
    return FReply::Handled();
}

FReply SLLCanvas::OnKeyUp(const FGeometry&,const FKeyEvent& E)
{
    FlightKeys.Remove(E.GetKey());
    bFast=E.IsShiftDown();
    return FReply::Handled();
}

void SLLCanvas::StopFlight()
{
    FlightKeys.Reset();
    bFlying=bFast=false;
}

void SLLCanvas::UpdateFlight(float Dt)
{
    if (!bFlying || !FlightKeys.Num())return;
    if(!HasMouseCapture() || Button!=EKeys::RightMouseButton || !HasKeyboardFocus() ||
       !Owner->CanEditNow() || (Owner->bField && !Owner->FieldCamera.IsValid()))
    {StopFlight();return;}
    const auto Axis=[this](FKey A,FKey B){return int(FlightKeys.Contains(A))-int(FlightKeys.Contains(B));};
    const auto Rot=Owner->bField?Owner->FieldCamera->GetActorRotation():Owner->ClientForTools().GetViewRotation();
    const FVector Direction=Rot.Vector()*Axis(EKeys::W,EKeys::S)+Rot.RotateVector(FVector::RightVector)*Axis(EKeys::D,EKeys::A)
        +FVector::UpVector*Axis(EKeys::E,EKeys::Q);
    const double Speed=FMath::Clamp(Owner->Distance*.72,320.,4200.)*(bFast?2.8:1.);
    Owner->Focus+=Direction.GetClampedToMaxSize(1.)*(Speed*FMath::Clamp(Dt,0.f,.06f));
    Owner->Navigate(FVector2D::ZeroVector,false,0.);
}

int32 SLLCanvas::OnPaint(const FPaintArgs&, const FGeometry& G, const FSlateRect&, FSlateWindowElementList& Out, int32 Z, const FWidgetStyle&, bool) const
{
    // 在视口上层绘制，避免白盒边线被深度测试或原生选择样式遮挡。
    const FVector2D Size=G.GetLocalSize();
    for (const auto& Guide : Owner->Guides)
    {
        TArray<FVector2f> P={FVector2f(Guide.A*Size),FVector2f(Guide.B*Size)};
        FSlateDrawElement::MakeLines(Out,Z,G.ToPaintGeometry(),P,ESlateDrawEffect::None,FLinearColor(0,0,0,.58f),true,Guide.Width+1.75f);
        FSlateDrawElement::MakeLines(Out,Z+1,G.ToPaintGeometry(),P,ESlateDrawEffect::None,FLinearColor::FromSRGBColor(Guide.Color),true,Guide.Width);
    }
    // 标注直接跟随投影，大小以 Slate 逻辑像素计，近看远看都能辨认。
    const auto DrawLabel=[&](FVector2D At,const FString& Text,float Width)
    {
        const auto P=FVector2f(At*Size);
        if(P.X<0 || P.X>Size.X || P.Y<0 || P.Y>Size.Y)return;
        auto Area=[&](float X,float Y,float W,float H)
        {
            return G.ToPaintGeometry(FVector2f(W,H),FSlateLayoutTransform(P+FVector2f(X,Y)));
        };
        FSlateDrawElement::MakeBox(Out,Z+2,Area(13,-29,Width,23),LLUI::Brush(),ESlateDrawEffect::None,LLUI::Ink);
        FSlateDrawElement::MakeBox(Out,Z+3,Area(13,-29,3,23),LLUI::Brush(),ESlateDrawEffect::None,LLUI::Signal);
        FSlateDrawElement::MakeText(Out,Z+4,Area(22,-26,Width-9,18),Text,FCoreStyle::GetDefaultFontStyle("Bold",9),ESlateDrawEffect::None,LLUI::Paper);
    };
    TArray<FVector2f,TInlineAllocator<16>> Taken;
    if(Owner->StartLabel)Taken.Add(FVector2f(Owner->StartLabel.GetValue()*Size)+FVector2f(33,-17.5f));
    for(const auto& Marker:Owner->PlanMarkers)
    {
        FVector2f Point(Marker.UV*Size);
        if(Point.X<0 || Point.Y<0 || Point.X>Size.X || Point.Y>Size.Y ||
            (!Marker.bStop && Taken.ContainsByPredicate([Point](const FVector2f& P){return (P-Point).SizeSquared()<30.f*30.f;})))continue;
        Taken.Add(Point);
        FSlateDrawElement::MakeBox(Out,Z+2,G.ToPaintGeometry(FVector2f(26,19),FSlateLayoutTransform(Point-FVector2f(13,9))),LLUI::Brush(),
            ESlateDrawEffect::None,FLinearColor::FromSRGBColor(Marker.Color));
        FSlateDrawElement::MakeText(Out,Z+3,G.ToPaintGeometry(FVector2f(22,16),FSlateLayoutTransform(Point-FVector2f(7,7))),
            FString::Printf(TEXT("%02d"),Marker.Step),FCoreStyle::GetDefaultFontStyle("Bold",9),ESlateDrawEffect::None,LLUI::Ink);
    }
    if(Owner->StartLabel && !Owner->bPending)DrawLabel(Owner->StartLabel.GetValue(),TEXT("起点"),40);
    if(Owner->DragLabel)DrawLabel(Owner->DragLabel.GetValue(),Owner->DragInfo,Owner->DragInfo.Len()*7.5f+20);
    return Z+4;
}

void FLLSession::Draw()
{
    UWorld* W = Current();
    auto Vp=View.Pin();
    Guides.Reset();PlanMarkers.Reset();StartLabel.Reset();DragLabel.Reset();
    if (!W || !Vp || !Vp->GetActiveViewport()) return;
    if (bPositioning) {DrawDraftPosition();return;}
    if (IsDraft() && !bPlaying) FlushDraftLines();
    auto& Client=ClientForTools();
    auto* Surface=ViewportForTools();
    if (!Surface) return;
    const FIntPoint Size=Surface->GetSizeXY();
    if(Course.bOverview)FitCourseToViewport(Size);
    FSceneViewFamilyContext Family(FSceneViewFamily::ConstructionValues(Surface,Client.GetScene(),Client.EngineShowFlags).SetRealtimeUpdate(true));
    FSceneView* Scene=(!bField && Size.X>0 && Size.Y>0)?Client.CalcSceneView(&Family):nullptr;
    const FColor Gold(255,227,0), Mint(125,226,246);
    const auto Project=[&](const FVector& Point,FVector2D& UV)
    {
        if(bField)
        {
            auto* PC=W->GetFirstPlayerController();
            int32 X=0,Y=0;
            if(!PC || !PC->ProjectWorldLocationToScreen(Point,UV))return false;
            PC->GetViewportSize(X,Y);
            if(X<1 || Y<1)return false;
            UV/=FVector2D(X,Y);return true;
        }
        if(!Scene || !Scene->WorldToPixel(Point,UV))return false;
        UV/=FVector2D(Size);return true;
    };
    auto Line = [&](FVector A, FVector B, FColor C, float T = 1.5f, uint8 LayerIndex = 1)
    {
        if (LayerIndex)
        {
            FVector2D P,Q;
            if (Project(A,P) && Project(B,Q))
                Guides.Add({P,Q,C,T});
        }
        else DrawDebugLine(W,A,B,C,false,-1.f,LayerIndex,T);
    };
    // 软网格只在工作区逐帧绘制，不进入关卡包。
    // 在视野中心保持可辨认的间距。显示间距取实际吸附步长的整数倍，不改变落点。
    double Step=Grid;
    const double MinSpacing=Distance*43./FMath::Max(700.f,Desk.Width);
    while(Step*5.<MinSpacing)Step*=5.;
    if(Step*2.<MinSpacing)Step*=Step*4.<MinSpacing?5.:4.;
    else if(Step<MinSpacing)Step*=2.;
    const FVector GridCenter(FMath::GridSnap(Focus.X,Step), FMath::GridSnap(Focus.Y,Step),Ground+(IsDraft()?-.85:.8));
    const bool Preview=IsDraft() && !bField;
    // 深度测试仍交给世界，白盒会自然遮挡网格。主刻度固定在世界坐标，平移时不跳动。
    const int32 Cells=FMath::Clamp(FMath::CeilToInt(Distance*2.1/Step),28,96);
    const int32 X0=FMath::RoundToInt(GridCenter.X/Step);
    const int32 Y0=FMath::RoundToInt(GridCenter.Y/Step);
    const auto Tone=[Preview,FieldPreview=IsDraft() && bField](int32 I)
    {
        if(Preview)return I%5 ? FColor(232,236,238) : FColor(218,225,229);
        if(FieldPreview)return I%5 ? FColor(156,166,174) : FColor(167,177,185);
        return I%5 ? FColor(212,215,217) : FColor(194,199,202);
    };
    for(int32 I=-Cells;bGridVisible && I<=Cells;++I)
    {
        Line(GridCenter+FVector(I*Step,-Cells*Step,0),GridCenter+FVector(I*Step,Cells*Step,0),Tone(I+X0),0.f,0);
        Line(GridCenter+FVector(-Cells*Step,I*Step,0),GridCenter+FVector(Cells*Step,I*Step,0),Tone(I+Y0),0.f,0);
    }
    // 世界线只描实体折边。轻微向相机推近以避免与表面闪烁，仍由真实深度遮挡背面。
    // 地形、远景及不可见构件跳过。优先绘制选中件，普通实体的逐帧开销有上限。
    if(Desk.bEdges && Desk.Total && !bPositioning)
    {
        if(auto* Lines=W->GetLineBatcher(UWorld::ELineBatcherType::World))
        {
            const FVector Eye=bField && FieldCamera.IsValid()?FieldCamera->GetActorLocation():Client.GetViewLocation();
            const FVector Forward=ViewAngle().Vector();
            const FLinearColor Color=FLinearColor::FromSRGBColor(FColor(180,184,186));
            TArray<FBatchedLine> Batch;
            Batch.Reserve(FMath::Clamp(Desk.Total*10,64,7500));
            int Budget=16000;
            for(TActorIterator<ALLBlock> It(W);It && Budget>0;++It)
            {
                const auto* Component=It->Mesh();
                if(!Component || It->Shape.Id==Chosen || It->Shape.Cells || !Component->IsVisible())continue;
                const auto Bounds=Component->Bounds;
                const double Depth=FVector::DotProduct(Bounds.Origin-Eye,Forward);
                if(Depth<=-Bounds.SphereRadius || Bounds.SphereRadius<Depth*.008 ||
                    (Scene && !Scene->ViewFrustum.IntersectBox(Bounds.Origin,Bounds.BoxExtent)))continue;
                const auto* Mesh=Component->GetMesh();
                if(!Mesh || Mesh->EdgeCount()>3000 || Mesh->EdgeCount()>Budget)continue;
                Budget-=Mesh->EdgeCount();
                const auto& Pose=Component->GetComponentTransform();
                const FVector LocalEye=Pose.InverseTransformPosition(Eye);
                for(int32 E:Mesh->EdgeIndicesItr())
                {
                    const auto Faces=Mesh->GetEdgeT(E);
                    const FVector First=Mesh->GetTriNormal(Faces.A),Other=Faces.B<0?-First:Mesh->GetTriNormal(Faces.B);
                    if(FVector::DotProduct(First,Other)>.9998)continue;
                    const auto Ends=Mesh->GetEdgeV(E);
                    const FVector A=Mesh->GetVertex(Ends.A),B=Mesh->GetVertex(Ends.B);
                    const FVector ToEye=LocalEye-(A+B)*.5;
                    if(FVector::DotProduct(First,ToEye)<=0. && FVector::DotProduct(Other,ToEye)<=0.)continue;
                    const FVector U=Pose.TransformPosition(A),V=Pose.TransformPosition(B);
                    Batch.Emplace(FMath::Lerp(U,Eye,.0004),FMath::Lerp(V,Eye,.0004),Color,0.f,0.f,0);
                }
            }
            if(!Batch.IsEmpty())Lines->DrawLines(Batch);
        }
    }
    FollowStart(W);
    // 参考线只供阅读，数字标签可聚焦分段。切回绘制工具时一起隐藏。
    if(Course.bGuide && Course.Active() && Desk.Total>0 && Desk.Left==FLLWorkspace::EDock::Drafts && Page==ELLPage::Build &&
       !bField && Mode==ELLTool::Pick && !bPressed && !bPending && Distance>4100. && !Flow.Running())
    {
        if(const auto* Path=Course.SelectedRoute())
        {
            FVector A=Path->Origin;
            for(const auto& Goal:Path->Points)
            {
                const auto B=Goal.Target;
                const FVector Offset(0,0,50);
                Line(A+Offset,B+Offset,Gold,2.5f);
                A=B;
            }
        }
        if(auto Canvas=EditSurface.Pin())
        {
            // 标签占位与鼠标共用一组坐标，向外逐层寻找空位。挪开的标签用短引线连回平台。
            const FVector2D CanvasExtent=Canvas->GetCachedGeometry().GetLocalSize();
            TMap<FGuid,ALLBlock*> Supports;
            for(TActorIterator<ALLBlock> It(W);It;++It)Supports.Add(It->Shape.Id,*It);
            // 记录真正覆盖画布的控件。即使徽标允许鼠标穿透，也不能盖住分段编号。
            const auto& CanvasGeometry=Canvas->GetCachedGeometry();
            TArray<FBox2D,TInlineAllocator<36>> Reserved;
            if(auto LayerView=EditOverlays.Pin())
            {
                auto* Slots=LayerView->GetChildren();
                for(int32 I=0;I<Slots->Num();++I)
                {
                    const auto Widget=Slots->GetChildAt(I);
                    if(!Widget->GetVisibility().IsVisible())continue;
                    const auto& G=Widget->GetCachedGeometry();
                    if(G.GetLocalSize().X<1 || G.GetLocalSize().Y<1)continue;
                    Reserved.Emplace(CanvasGeometry.AbsoluteToLocal(G.LocalToAbsolute(FVector2D::ZeroVector)),
                        CanvasGeometry.AbsoluteToLocal(G.LocalToAbsolute(G.GetLocalSize())));
                }
            }
            const double Left=Desk.Visible(false)?Desk.Size(false)+29.:20.;
            const double Right=CanvasExtent.X-(Desk.Visible(true)?Desk.Size(true)+29.:20.);
            const auto Fits=[&](FVector2D Point,FVector2D Half)
            {
                if(Point.X<Left+Half.X-13 || Point.X>Right-Half.X+13 ||
                    Point.Y<146.+Half.Y || Point.Y>CanvasExtent.Y-132.-Half.Y)return false;
                const auto Border=Half+FVector2D(4.,4.);
                const FBox2D Rect(Point-Border,Point+Border);
                return !Reserved.ContainsByPredicate([&Rect](const FBox2D& Other){return Other.Intersect(Rect);});
            };
            // 起点比普通编号更宽。四个角按优先顺序尝试，保留原始投影供引线使用。
            FVector2D Start;
            if(CanvasExtent.X>200 && CanvasExtent.Y>200 && Project(Spawn+FVector(0,0,3.),Start))
            {
                const FVector2D P=Start*CanvasExtent,Default(33.,-17.5),Half(20.,11.5);
                FVector2D At=P+Default;
                for(const auto& Shift:{Default,FVector2D(-33.,-17.5),FVector2D(33.,17.5),FVector2D(-33.,17.5)})
                {
                    if(!Fits(P+Shift,Half))continue;
                    At=P+Shift;
                    StartLabel=(At-Default)/CanvasExtent;
                    if(Shift!=Default)Guides.Add({Start,At/CanvasExtent,Gold,1.2f});
                    break;
                }
                Reserved.Emplace(At-Half,At+Half);
            }
            const FVector2D MarkerHalf(13.,10.);
            TArray<FVector2D,TInlineAllocator<32>> Taken;
            if(CanvasExtent.X>200 && CanvasExtent.Y>200)for(int32 I=0;I<Course.Stops.Num();++I)
            {
                const auto& Stop=Course.Stops[I];
                const auto* Support=Supports.FindRef(Stop.Support);
                if(!Support)continue;
                auto Local=Stop.Local;Local.Z=Support->Shape.Height;
                const FVector At=Support->GetActorTransform().TransformPosition(Local);
                FVector2D UV;
                if(FVector::Dist(At,Spawn)<50. || !Project(At+FVector(0,0,50),UV))continue;
                const auto From=UV*CanvasExtent;
                if(From.X<Left-15. || From.X>Right+15. || From.Y<130. || From.Y>CanvasExtent.Y-90.)continue;
                for(int32 Try=0;Try<=64;++Try)
                {
                    const double A=(Try-1)*UE_PI*.125;
                    const auto Spot=From+FVector2D(FMath::Cos(A),FMath::Sin(A))*(Try?34.+((Try-1)/16)*14.:0.);
                    if(!Fits(Spot,MarkerHalf))continue;
                    if(Taken.ContainsByPredicate([Spot](const auto& Prior){return (Spot-Prior).SizeSquared()<32.*32.;}))continue;
                    Taken.Add(Spot);
                    Reserved.Emplace(Spot-MarkerHalf,Spot+MarkerHalf);
                    if(Try)Guides.Add({UV,Spot/CanvasExtent,Gold,1.2f});
                    PlanMarkers.Add({Spot/CanvasExtent,I+1,I==Course.Index?Mint:Gold,true});
                    break;
                }
            }
        }
    }
    auto& Board=Issues();
    if(Board.bShow && Board.Has() && !bPressed && !bPending && !bConfirmTool && Mode==ELLTool::Pick)
    {
        FVector At;FVector2D UV;
        if(LLFlow::Vector(Board.Current().ToSharedRef(),TEXT("hit"),At) && Project(At,UV))
        {
            const auto Tip=At+FVector(0,0,65);
            const FColor Marker(244,111,44);
            Line(At,Tip,Marker,2.8f);
            Line(At-FVector(16,0,0),At+FVector(16,0,0),Marker,2.8f);
            Line(At-FVector(0,16,0),At+FVector(0,16,0),Marker,2.8f);
            if(Project(Tip,UV)){DragLabel=UV;DragInfo=FString::Printf(TEXT("卡点 %02d"),Board.Index+1);}
        }
    }
    const bool bPlace=bPressed && Mode==ELLTool::Spawn;
    if(bPlace || bSpawnMarked || StartAnchor.Support.IsValid())
    {
        const FVector At=(bPlace?Anchor:Spawn)+FVector(0,0,3);
        const double Yaw=bPlace?(bMoved?(Cursor-Anchor).Rotation().Yaw:0.):SpawnLook.Yaw;
        const FVector Forward=FRotator(0,Yaw,0).Vector();
        const FVector Right=FVector::CrossProduct(FVector::UpVector,Forward);
        const double Radius=FMath::Clamp(Distance*.011,18.,80.);
        const auto End=At+Forward*Radius*3.1;
        for(int I=0;I<24;++I)
        {
            auto Arc=[&](double T){return At+FVector(FMath::Cos(T),FMath::Sin(T),0)*Radius;};
            Line(Arc(I*UE_PI/12.),Arc((I+1)*UE_PI/12.),Gold,1.6f);
        }
        Line(At,End,Gold,2.3f);
        for(int Sign:{-1,1})Line(End,End-Forward*Radius*.72+Right*Radius*.47*Sign,Gold,2.3f);
        FVector2D UV;
        if(!StartLabel && Project(At,UV))StartLabel=UV;
        if(bPlace)return;
    }
    DrawModel();
    Flow.Draw(Line,[&](FVector Position,int32 StepId,FColor Color)
    {
        FVector2D UV;
        if(Project(Position,UV))PlanMarkers.Add({UV,StepId,Color});
    });
    if(Page==ELLPage::Finish)
        for(auto Key:Native.Selection)
        {
            AActor* SelectedPiece=FLLCommands::Find(W,Key);
            if(!SelectedPiece)SelectedPiece=FLLNative::Find(W,Key);
            if(!SelectedPiece)continue;
            FBox B=SelectedPiece->GetComponentsBoundingBox();
            DrawDebugBox(W,B.GetCenter(),B.GetExtent(),FColor::Yellow,false,-1.f,1,1.6f);
        }
    const auto* Review=Agent.Viewed(*this);
    const bool ShowPlan=Agent.Waiting() || (Review && !Review->Final() && Review->Source==LLFlow::EOrigin::Assistant);
    if (auto* A = Selected(); A && (!ShowPlan || bPressed))
    {
        FTransform Pose = A->GetActorTransform();
        if(bPressed && Mode==ELLTool::Pick)
        {
            const auto Delta=Cursor-Anchor;
            Pose.AddToTranslation(Delta);
            FVector2D UV;
            if(bMoved && Project(Cursor,UV))
            {
                DragLabel=UV;
                DragInfo=FString::Printf(TEXT("X %+.0f   Y %+.0f cm"),Delta.X,Delta.Y);
            }
        }
        const FVector Eye=Pose.InverseTransformPosition(bField && FieldCamera.IsValid()?FieldCamera->GetActorLocation():Client.GetViewLocation());
        const auto& S=A->Shape;
        const auto* Mesh=A->Mesh()->GetMesh();
        // 小型实体沿真实折边描线，过滤共面三角线和背面。雕刻地块只描顶面外沿。
        if(S.Cells>0)
        {
            for(int I=0;I<S.Cells;++I)for(int Edge:{0,S.Cells})
            {
                Line(Pose.TransformPosition(S.SamplePoint(I,Edge)),Pose.TransformPosition(S.SamplePoint(I+1,Edge)),Gold);
                Line(Pose.TransformPosition(S.SamplePoint(Edge,I)),Pose.TransformPosition(S.SamplePoint(Edge,I+1)),Gold);
            }
        }
        else if(Mesh && Mesh->EdgeCount()<=6000)
        {
            for(int Id:Mesh->EdgeIndicesItr())
            {
                const auto Pair=Mesh->GetEdgeV(Id), Faces=Mesh->GetEdgeT(Id);
                const auto U=Mesh->GetVertex(Pair.A),V=Mesh->GetVertex(Pair.B);
                const auto First=Mesh->GetTriNormal(Faces.A);
                const auto Other=Faces.B<0?-First:Mesh->GetTriNormal(Faces.B);
                if(FVector::DotProduct(First,Other)>.9998)continue;
                const auto ToEye=Eye-(U+V)*.5;
                const bool Left=FVector::DotProduct(ToEye,First)>0.;
                const bool Right=FVector::DotProduct(ToEye,Other)>0.;
                if(Left || Right)Line(Pose.TransformPosition(U),Pose.TransformPosition(V),Gold,Left==Right?1.1f:1.9f);
            }
        }
        else
        {
            auto Local=static_cast<USceneComponent*>(A->Mesh())->CalcBounds(FTransform::Identity);
            DrawDebugBox(W,Pose.TransformPosition(Local.Origin),Local.BoxExtent*Pose.GetScale3D().GetAbs(),Pose.GetRotation(),Gold,false,-1.f,1,1.6f);
        }
    }
    if (Mode == ELLTool::Path && !Points.IsEmpty())
    {
        for (int I = 0; I < Points.Num(); ++I)
        {
            FVector P=PathPoint(Points[I]);
            DrawDebugPoint(W,P,9,Gold,false,-1,1);
            Line(P, I+1 < Points.Num() ? PathPoint(Points[I+1]) : Cursor, Mint);
        }
        Line(Cursor,PathPoint(Points[0]),Gold,1);
    }
    if (!bPressed || Mode == ELLTool::Pick) return;
    if (Mode == ELLTool::Cut) { Line(Anchor,Cursor,Mint,3); return; }
    if (Mode>=ELLTool::Plane && Mode!=ELLTool::Terrain) return;
    const auto Candidate=DragItem();
    FVector2D Point;
    if(Project(Cursor,Point))
    {
        DragLabel=Point;
        const auto D=FBox2D(Candidate.Shape.Points).GetSize();
        DragInfo=FString::Printf(TEXT("%.0f × %.0f × %.0f cm"),D.X,D.Y,Candidate.Shape.Height);
    }
    const auto Low=[&](int I){return Candidate.Pose.TransformPosition(FVector(Candidate.Shape.Points[I],0));};
    auto High=[&](int I){return Candidate.Pose.TransformPosition(FVector(Candidate.Shape.Points[I],Mode==ELLTool::Ramp && I<2?0.:Candidate.Shape.Height));};
    for (int I=0; I<4; ++I)
    {
        const int J=(I+1)%4;
        Line(Low(I),Low(J),Mint);
        Line(Low(I),High(I),Mint);
        Line(High(I),High(J),Mint);
    }
}
