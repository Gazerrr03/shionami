#include "LLSession.h"
#include "LLPanelPlacement.h"
#include "Camera/CameraActor.h"
#include "GameFramework/PlayerController.h"
#include "Editor.h"
#include "EditorViewportClient.h"
#include "SceneView.h"
#include "DrawDebugHelpers.h"
#include "Engine/World.h"
#include "FileHelpers.h"
#include "Framework/Application/SlateApplication.h"

UWorld* FLLSession::Current() const { return bPlaying ? (Walker.IsValid() ? Walker->GetWorld() : nullptr) : IsDraft() ? DraftWorld.Get() : Level.Get(); }
bool FLLSession::Busy() const { return bPending || (!bPlaying && GEditor && GEditor->PlayWorld); }
ALLBlock* FLLSession::Selected() const
{
    auto* World=Current();
    if(!Chosen.IsValid() || !World)return nullptr;
    if(auto* Cached=SelectedCache.Get();Cached && !Cached->IsActorBeingDestroyed() &&
        Cached->GetWorld()==World && Cached->Shape.Id==Chosen)return Cached;
    SelectedCache=FLLCommands::Find(World,Chosen);
    return SelectedCache.Get();
}

FLLItem FLLSession::Box(FVector P, double X, double Y, double Z, bool bSlope, bool bHole) const
{
    FLLItem N;
    N.Shape.Id = FGuid::NewGuid();
    X *= .5; Y *= .5;
    N.Shape.Points = {{-X,-Y},{X,-Y},{X,Y},{-X,Y}};
    N.Shape.Height = Z;
    N.Shape.bRamp = bSlope;
    N.Shape.bDoor = bHole;
    N.Pose = FTransform(P);
    return N;
}

bool FLLSession::Change(FLLState Next, FGuid NextId, bool bLocalProtectionChange)
{
    if (Busy() || !Current() || bPositioning) return false;
    FString Error;
    FLLState Prev = Design();
    if (!FLLCommands::Commit(Current(), Prev, Next, Error, Walker.Get(),bLocalProtectionChange)) { Report(Error); return false; }
    Flow.ManualChange(Prev,Next);
    if (bPlaying)
    {
        if (History.Num() >= 64) History.RemoveAt(0);
        History.Add(MoveTemp(Prev));PlayRedo.Reset();
        Live = MoveTemp(Next);
        SavePlay(History.Last());
    }
    else if (IsDraft())
    {
        if(DraftUndo.Num()>=64) DraftUndo.RemoveAt(0);
        bDraftDirty=true;DiscardDeadline=0.;
        DraftUndo.Add(MoveTemp(Prev));
        DraftRedo.Reset();
    }
    Chosen = NextId;
    if (!bPlaying && !bSpawnMarked && Next.Num()==1)
        ChooseStart(true);
    return true;
}

/** 预览、选区和整组搭建通过同一相机定位，给左右工具栏留出空间。 */
void FLLSession::FrameBounds(const FBox& Bounds)
{
    if (!Bounds.IsValid || !View.IsValid() || bPositioning || (bPlaying && !bField))return;
    Focus=Bounds.GetCenter();
    Distance=FMath::Clamp(Bounds.GetExtent().Size()*2.15+180.,500.,49000.);
    // 只在核对提案时把目标投影到左栏和对话框之间，保持原来的镜头角度与拾取方式。
    const auto* Review=Agent.Viewed(*this);
    if(Codex.bOpen && Review && Review->State==LLFlow::EState::Preview && !bField)
    {
        const double Width=Desk.Width;
        const double Left=LLUI::ChatLeftEdge(Desk);
        const double Right=Width-LLUI::EditorChatEdge;
        if(Right-Left>145.)
        {
            const FRotator Angle=ViewAngle();
            const FVector Side=Angle.RotateVector(FVector::RightVector);
            const double Tan=FMath::Tan(FMath::DegreesToRadians(FMath::Clamp(double(ClientForTools().ViewFOV),20.,140.)*.5));
            const double Offset=(Width-Right-Left)*Tan/Width;
            // 用包围盒八角的投影限制距离，避免狭长路线按包围球缩得过小。
            const double SpanX=(Right-Left-56.)*Tan/Width;
            const double SpanY=FMath::Max(100.,double(Desk.Height)-420.)*Tan/Width;
            double Fit=0.;
            const FVector Extent=Bounds.GetExtent();
            for(int K=0;K<8;++K)
            {
                const FVector Corner=Angle.UnrotateVector(FVector(K&1?Extent.X:-Extent.X,
                    K&2?Extent.Y:-Extent.Y,K&4?Extent.Z:-Extent.Z));
                Fit=FMath::Max(Fit,FMath::Max(FMath::Abs(Corner.Y+Offset*Corner.X)/SpanX,
                    FMath::Abs(Corner.Z)/SpanY)-Corner.X);
            }
            Distance=FMath::Clamp(Fit*1.035+45.,500.,97000.);
            Focus+=Side*(Offset*Distance);
        }
    }
    Navigate(FVector2D::ZeroVector,false,0.);
}

void FLLSession::Sample()
{
    if (bPlaying || Busy() || bPositioning) return;
    auto S = FLLCommands::Snapshot(Current());
    auto First = Box(FVector(50,0,Ground),400,550,180);
    auto Add = [&S](const FLLItem& I) { S.Add(I.Shape.Id, I); };
    for (const auto& It : S)
        if (It.Value.Pose.GetTranslation().Equals(First.Pose.GetTranslation(),1.))
        { Report(TEXT("起点附近已有平台，未重复添加")); return; }
    FHitResult Existing;
    if (!Current()->LineTraceSingleByChannel(Existing,FVector(-650,0,Ground+10),FVector(-650,0,Ground-10),ECC_Visibility))
        Add(Box(FVector(450,0,Ground - 45),3200,2150,45));
    Add(First);
    Add(Box(FVector(600,0,Ground),350,475,180));
    Add(Box(FVector(1240,0,Ground),590,600,100));
    Add(Box(FVector(1230,0,Ground + 100),45,600,335,false,true));
    Add(Box(FVector(50,-575,Ground),400,600,180,true));
    Add(Box(FVector(-300,585,Ground),240,350,55));
    Add(Box(FVector(75,585,Ground),250,350,110));
    Add(Box(FVector(480,585,Ground),275,350,160));
    if (Change(MoveTemp(S), First.Shape.Id))
    {
        bSpawnMarked=true;
        Spawn = FVector(-650,0,Ground);
        SpawnLook=FRotator(-12,0,0);StartAnchor={};
        Home();
        Tool(ELLTool::Pick);
        Report(TEXT("按 F6 试跑，向前抓边，左侧走坡道，右侧练跳跃"));
    }
}

void FLLSession::Edit(const FString& Op)
{
    if (Busy() || !Current() || bPositioning) return;
    if (Op == TEXT("undo") || Op == TEXT("redo"))
    {
        if (!Points.IsEmpty()) { if(Op==TEXT("undo"))Points.Pop(); return; }
        if(!bPlaying && IsDraft()){UndoDraft(Op==TEXT("redo"));return;}
        if (bPlaying)
        {
            const bool Again=Op==TEXT("redo");
            auto& Take=Again?PlayRedo:History;
            auto& Put=Again?History:PlayRedo;
            if (Take.IsEmpty()) {Report(Again?TEXT("没有可重做的现场操作"):TEXT("没有可撤销的现场操作"));return;}
            FString Error;
            if (!FLLCommands::Commit(Current(), Live, Take.Last(), Error, Walker.Get())) { Report(Error); return; }
            Flow.ManualChange(Live,Take.Last());
            Put.Add(MoveTemp(Live));Live=Take.Pop();
            SavePlay(Put.Last());
            if(!Live.Contains(Chosen))Chosen.Invalidate();
            Report(Again?TEXT("已重做上次现场修改"):TEXT("已撤销上次现场修改"));
        }
        else if (Op == TEXT("undo")) GEditor->UndoTransaction();
        else GEditor->RedoTransaction();
        return;
    }
    if (Op == TEXT("save") && !bPlaying)
    {
        if(IsDraft()) {StashDraft();return;}
        // 新工程从引擎空场景进入。第一次保存正式白盒时始终让用户选择自己的项目路径。
        const bool bEntry=Level.IsValid() && Level->GetOutermost()->GetName()==TEXT("/Engine/Maps/Entry");
        const bool bSaved=bEntry?FEditorFileUtils::SaveLevelAs(Level->GetCurrentLevel()):FEditorFileUtils::SaveCurrentLevel();
        if (!bSaved) Report(TEXT("未完成保存，请检查关卡写权限和 UE 提示"));
        else Report(SaveStart()?TEXT("当前关卡已保存"):TEXT("关卡已保存，本机试跑起点未能写入"));
        return;
    }
    auto S = bPlaying ? Live : FLLCommands::Snapshot(Current());
    auto* N = S.Find(Chosen);
    const double D = FMath::Max(5.,Grid);
    if (!N)
    {
        if (Op == TEXT("up") || Op == TEXT("down"))
            Height = FMath::Clamp(Height + (Op == TEXT("up") ? D : -D), 5., 5000.);
        else Report(TEXT("请先选中白盒"));
        return;
    }
    FGuid Id = Chosen;
    if (Op == TEXT("up") || Op == TEXT("down")) N->Shape.Height = FMath::Max(5., N->Shape.Height + (Op == TEXT("up") ? D : -D));
    else if (Op == TEXT("lift") || Op == TEXT("sink")) N->Pose.AddToTranslation(FVector(0,0, Op == TEXT("lift") ? D : -D));
    else if (Op == TEXT("wide") || Op == TEXT("narrow"))
    {
        FBox2D B(N->Shape.Points);
        const double Width = B.GetSize().X;
        const double K = FMath::Max(5., Width + (Op == TEXT("wide") ? D : -D)) / Width;
        for (auto& P : N->Shape.Points) P.X = B.GetCenter().X + (P.X - B.GetCenter().X) * K;
    }
    else if (Op == TEXT("rotate")) N->Pose.ConcatenateRotation(FRotator(0,90,0).Quaternion());
    else if (Op == TEXT("door"))
    {
        N->Shape.bDoor = !N->Shape.bDoor;
        if (N->Shape.bDoor) { N->Shape.Height = FMath::Max(300., N->Shape.Height); N->Shape.bRamp = false; }
    }
    else if (Op == TEXT("copy"))
    {
        FLLItem Copy = *N;
        Copy.Shape.Id = Id = FGuid::NewGuid();
        Copy.Pose.AddToTranslation(Copy.Pose.TransformVector(FVector(0,FBox2D(Copy.Shape.Points).GetSize().Y + D,0)));
        S.Add(Id, Copy);
    }
    else if (Op == TEXT("delete")) { S.Remove(Id); Id.Invalidate(); }
    else return;
    if (Change(MoveTemp(S), Id) && bPlaying) Report(TEXT("现场已更新 · 退出后可采纳"));
}

void FLLSession::Tool(ELLTool Kind)
{
    if (Busy() || (bPlaying && !bField)) return;
    CancelGesture();
    CancelStroke();
    Points.Reset();
    Mode = Kind;
    bBrushHover=false;
    if ((Kind != ELLTool::Pick && Kind != ELLTool::Cut && Kind < ELLTool::Plane) || Kind==ELLTool::Terrain) Chosen.Invalidate();
}

void FLLSession::BuildOutline()
{
    if (Mode != ELLTool::Path || Points.Num() < 3) { Report(TEXT("请依次点出至少三个轮廓点")); return; }
    auto S = Design();
    FVector2D Center = FBox2D(Points).GetCenter();
    auto N = Box(PathPoint(Center),1,1,Height);
    N.Pose.SetRotation(WorkingPlane().GetRotation());
    N.Shape.Points.Reset();
    for (FVector2D P : Points) N.Shape.Points.Add(P - Center);
    S.Add(N.Shape.Id, N);
    if (Change(MoveTemp(S), N.Shape.Id)) Tool(ELLTool::Pick);
}

void FLLSession::Action(FKey K, bool Ctrl)
{
    if ((bPlaying && !bField) || Busy()) return;
    if(Desk.Popup!=FLLWorkspace::EPopup::None)
    {
        if(K==EKeys::Escape || K==EKeys::F1)Popup(FLLWorkspace::EPopup::None);
        return;
    }
    if(K==EKeys::F1 && !bPressed && !bConfirmTool){Popup(FLLWorkspace::EPopup::Keys);return;}
    if(K==EKeys::F4 && !bPressed){Desk.bSolo=!Desk.bSolo;return;}
    if (bPositioning) { if (K==EKeys::Escape) PositionDraft(); else if (K==EKeys::Enter) CommitDraft(); return; }
    if (bField && (K == EKeys::Tab || K == EKeys::F6)) { FieldEdit(); return; }
    if (K==EKeys::Enter && bConfirmTool) {ConfirmStroke();return;}
    if (K==EKeys::Escape && bConfirmTool) {CancelStroke();return;}
    if(K==EKeys::F7 && !bPressed && !bConfirmTool && Points.IsEmpty()){Pilot.Toggle(*this);return;}
    if(!bPressed && !bConfirmTool && Points.IsEmpty())
    {
        if(K==EKeys::Escape && Codex.bOpen){Codex.Hide(*this);return;}
        if(K==EKeys::Enter)
        {
            Codex.Show(*this);
            return;
        }
    }
    if (Ctrl && K == EKeys::Z) Edit(TEXT("undo"));
    else if (Ctrl && K == EKeys::Y) Edit(TEXT("redo"));
    else if (!bField && Ctrl && K == EKeys::S) Edit(TEXT("save"));
    else if (Ctrl && K == EKeys::D) Edit(TEXT("copy"));
    else if (K == EKeys::Delete) Edit(TEXT("delete"));
    else if (K == EKeys::F)
    {
        if (auto* A=Selected()) FrameBounds(A->GetComponentsBoundingBox());
        else if(!bPlaying && IsDraft() && Course.Active())CourseOverview();
        else
        {
            FBox All(ForceInit);
            for(const auto& Row:Design())All+=LLFlow::Bounds(Row.Value);
            if(All.IsValid)FrameBounds(All);else Home();
        }
    }
    else if (K == EKeys::Enter) BuildOutline();
    else if (K == EKeys::Escape) { Tool(ELLTool::Pick); Chosen.Invalidate(); }
    else if (K == EKeys::F6) StartPlay();
    else if (K == EKeys::E) Edit(TEXT("up"));
    else if (K == EKeys::Q) Edit(TEXT("down"));
    else if (K == EKeys::One) Tool(ELLTool::Pick);
    else if (K == EKeys::Two) Tool(ELLTool::Box);
    else if (K == EKeys::Three) Tool(ELLTool::Path);
    else if (K == EKeys::Home) Home();
}

void FLLSession::Navigate(FVector2D D, bool bRotate, double Wheel)
{
    auto V = View.Pin();
    if (!V || (bPlaying && !FieldCamera.IsValid())) return;
    auto& C = ClientForTools();
    if (!bField)Course.bOverview=false;
    auto Rot = bField ? FieldCamera->GetActorRotation() : C.GetViewRotation();
    if (bRotate)
    {
        Rot.Yaw -= D.X * .26;
        Rot.Pitch = FMath::Clamp(Rot.Pitch - D.Y * .22, -89.9, 85.);
        if (!bField) C.SetViewRotation(Rot);
    }
    else Focus += Rot.RotateVector(FVector(0,-D.X,D.Y)) * (Distance * .00125);
    Distance = FMath::Clamp(Distance * FMath::Pow(.83, Wheel), 135., 100000.);
    if (bField)
    {
        FieldCamera->SetActorLocationAndRotation(Focus - Rot.Vector()*Distance,Rot);
        return;
    }
    C.SetViewLocation(Focus - Rot.Vector()*Distance);
    C.Invalidate();
}

bool FLLSession::Trace(FVector2D UV, FVector& Start, FVector& Dir, FHitResult& Hit) const
{
    auto V = View.Pin();
    if (!V || !V->GetActiveViewport() || !Current()) return false;
    if (bField)
    {
        auto* PC = Current()->GetFirstPlayerController();
        int32 Width = 0, H = 0;
        if (!PC) return false;
        PC->GetViewportSize(Width,H);
        if (!PC->DeprojectScreenPositionToWorld(Width*UV.X,H*UV.Y,Start,Dir)) return false;
        Current()->LineTraceSingleByChannel(Hit,Start,Start+Dir*300000.,ECC_Visibility,
            FCollisionQueryParams(SCENE_QUERY_STAT(LLFieldPick),true,Walker.Get()));
        return true;
    }
    auto& C = ClientForTools();
    auto* VP = ViewportForTools();
    if(!VP || VP->GetSizeXY().X<16) return false;
    FSceneViewFamilyContext Family(FSceneViewFamily::ConstructionValues(VP, C.GetScene(), C.EngineShowFlags).SetRealtimeUpdate(true));
    FSceneView* Scene = C.CalcSceneView(&Family);
    if (!Scene) return false;
    const auto Size = VP->GetSizeXY();
    FViewportCursorLocation Ray(Scene,&C, int32(Size.X * UV.X), int32(Size.Y * UV.Y));
    Start = Ray.GetOrigin();
    Dir = Ray.GetDirection();
    (bPositioning ? Level.Get() : Current())->LineTraceSingleByChannel(Hit,Start,Start + Dir * 300000.,ECC_Visibility);
    return true;
}

FVector FLLSession::Snap(FVector V) const
{
    return FVector(FMath::GridSnap(V.X,Grid), FMath::GridSnap(V.Y,Grid), V.Z);
}

void FLLSession::Pointer(const FVector2D& UV, int Phase)
{
    if (Busy() || (bPlaying && !bField) || !Level.IsValid()) return;
    FVector Start, Dir;
    FHitResult Hit;
    if (bConfirmTool) return;
    if (!Trace(UV,Start,Dir,Hit)) { if (Phase == 2) CancelGesture(); return; }
    if (bPositioning)
    {
        if (Phase==0)
        {
            if (!Hit.bBlockingHit && (Dir.Z>=-.0001 || Start.Z<=BeforeDraftGround)) {Report(TEXT("请选择有效落位表面"));return;}
            DraftTarget=Snap(Hit.bBlockingHit?Hit.ImpactPoint:Start+Dir*((BeforeDraftGround-Start.Z)/Dir.Z));
            bPositionChosen=true;
            Report(TEXT("已显示放置轮廓，按回车确认，Esc 返回草案"));
        }
        return;
    }
    if (Mode>=ELLTool::Plane && Mode!=ELLTool::Terrain) {ModelPointer(Start,Dir,Hit,Phase,UV);return;}
    auto* A = Cast<ALLBlock>(Hit.GetActor());
    if(Page==ELLPage::Finish)
    {
        if(Phase==0)
        {
            const auto Key=A?A->Shape.Id:FLLNative::SourceId(Hit.GetActor());
            if(!FSlateApplication::Get().GetModifierKeys().IsControlDown())Native.Selection.Reset();
            if(Key.IsValid())Native.Toggle(Key);
            else Native.Clear();
            Chosen=Key;
        }
        return;
    }
    if(Mode==ELLTool::Spawn)
    {
        if(Phase==0)
        {
            if(!Hit.bBlockingHit || Hit.ImpactNormal.Z<.65){Report(TEXT("请点击可站立的表面"));return;}
            Anchor=Cursor=Hit.ImpactPoint;bPressed=true;bMoved=false;
            return;
        }
        if(!bPressed)return;
        if(!FMath::IsNearlyZero(Dir.Z))
        {
            const double T=(Anchor.Z-Start.Z)/Dir.Z;
            if(T>0.)Cursor=Start+T*Dir;
        }
        bMoved=FVector::DistSquared2D(Anchor,Cursor)>25.*25.;
        if(Phase==2)
        {
            Spawn=Anchor;bSpawnMarked=true;
            SpawnLook=FRotator(-12,bMoved?(Cursor-Anchor).Rotation().Yaw:0.,0.);
            FHitResult Support;
            Current()->LineTraceSingleByChannel(Support,Spawn+FVector(0,0,4),Spawn-FVector(0,0,4),ECC_Visibility,
                FCollisionQueryParams(SCENE_QUERY_STAT(LLStart),true,Walker.Get()));
            AnchorStart(Support.GetActor());
            if(IsDraft() && !bPlaying){bDraftDirty=true;DiscardDeadline=0.;}
            Tool(ELLTool::Pick);
            Report(FString::Printf(TEXT("试跑起点已设置    朝向 %.0f°    F6 开始试跑"),SpawnLook.Yaw));
        }
        return;
    }
    if (Phase == 0)
    {
        if (Mode == ELLTool::Pick)
        {
            Chosen = A ? A->Shape.Id : FGuid();
            if (!A) return;
            DragPose = A->GetActorTransform();
            DragStart=FLLItem{A->Shape,DragPose};
        }
        if (Mode == ELLTool::Cut && !Selected())
        {
            if (!A) { Report(TEXT("先选一件白盒，再拖出切割线")); return; }
            Chosen = A->Shape.Id;
        }

        if (Points.IsEmpty())
        {
            Anchor.Z = Hit.bBlockingHit && (Mode == ELLTool::Pick || Hit.ImpactNormal.Z > .9) ? Hit.ImpactPoint.Z : Ground;
            if (Mode == ELLTool::Cut && Selected())
            {
                auto* Target=Selected();
                DragStart=FLLItem{Target->Shape,Target->GetActorTransform()};
                GestureFrame=Target->GetActorTransform();
                GestureFrame.SetLocation(GestureFrame.TransformPosition(FVector(0,0,Target->Shape.Height)));
                Anchor.Z=GestureFrame.GetLocation().Z;
            }
        }
    }
    if (!ProjectCursor(Start,Dir)) { if (Phase==2) CancelGesture(); return; }
    if (Phase == 0)
    {
        if (Mode == ELLTool::Path)
        {
            const FVector2D Click(WorkingPlane().InverseTransformPosition(Cursor));
            if (Points.Num() >= 3 && Points[0].Equals(Click,1.)) BuildOutline();
            else if (Points.IsEmpty() || Points.Last()!=Click) Points.Add(Click);
            return;
        }
        Anchor = Cursor;
        bPressed = true;
        bMoved = false;
        return;
    }
    if (!bPressed) return;
    bMoved |= !Anchor.Equals(Cursor,1.);
    if (Phase != 2) return;
    bPressed = false;
    auto S = Design();
    if ((Mode==ELLTool::Pick || Mode==ELLTool::Cut) && (!DragStart || !S.Contains(Chosen) || !S[Chosen].Same(DragStart.GetValue())))
    { Report(TEXT("拖动期间目标已变化，请重新选取"));return; }
    if (Mode == ELLTool::Pick)
    {
        if (!bMoved || !S.Contains(Chosen) || !S[Chosen].Pose.Equals(DragPose)) return;
        S[Chosen].Pose.AddToTranslation(Cursor - Anchor);
        Change(MoveTemp(S), Chosen);
        return;
    }
    if (Mode == ELLTool::Cut)
    {
        if (!S.Contains(Chosen)) return;
        FLLItem R = S[Chosen];
        FLLShape L, RShape;
        const FVector P=R.Pose.InverseTransformPosition(Anchor),Q=R.Pose.InverseTransformPosition(Cursor);
        if (P.Equals(Q,.01)) {Report(TEXT("请拖出一条贯穿目标的切线"));return;}
        if (FMath::Abs(SliceTilt)>.01 || !ALLBlock::Split(R.Shape,FVector2D(P),FVector2D(Q),L,RShape))
        {
            const FVector Axis=(Q-P).GetSafeNormal();
            const FVector Normal=FVector::CrossProduct(FVector::UpVector,Axis).RotateAngleAxis(SliceTilt,Axis);
            FString Error;
            if (!R.Shape.Slice(P,Normal,L,RShape,Error)) {Report(Error);return;}
        }
        S[Chosen].Shape=L;
        R.Shape=RShape;
        S.Add(RShape.Id,R);
        if (Change(MoveTemp(S),RShape.Id)) Tool(ELLTool::Pick);
        return;
    }
    auto N=DragItem();
    if (Mode==ELLTool::Terrain)
    {
        FString Error;
        if (!FLLModel::Terrain(N,TerrainCells,500.,Error)) {Report(Error);return;}
        S.Add(N.Shape.Id,N);
        if (!FLLModel::ValidateSeams(S,{N.Shape.Id},Error)) {Report(Error);return;}
    }
    else S.Add(N.Shape.Id,N);
    Change(MoveTemp(S),N.Shape.Id);
}
