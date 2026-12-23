#include "LLCommands.h"
#include "LLPlayCharacter.h"
#include "LLLandscape.h"
#include "LLModel.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "Editor.h"
#include "EngineUtils.h"
#include "ScopedTransaction.h"
#include "LevelUtils.h"
#include "Components/DynamicMeshComponent.h"
#include "Components/CapsuleComponent.h"
#include "Misc/PackageName.h"

namespace
{
    TWeakObjectPtr<UWorld> WorkspaceWorld;
    FGuid WorkspaceId;
}

bool FLLCommands::IsSelected(const ALLBlock* Block)
{
    return Block && (WorkspaceWorld.Get() == Block->GetWorld() ? Block->Shape.Id == WorkspaceId : Block->IsSelected());
}

void FLLCommands::SetWorkspaceSelection(UWorld* World, FGuid Id)
{
    WorkspaceWorld = World;
    WorkspaceId = Id;
}

ALLBlock* FLLCommands::Find(UWorld* W, FGuid Id)
{
    if (W && Id.IsValid())
        for (TActorIterator<ALLBlock> It(W); It; ++It)
            if (It->Shape.Id == Id) return *It;
    return nullptr;
}

FLLState FLLCommands::Snapshot(UWorld* W)
{
    FLLState State;
    if (W)
        for (TActorIterator<ALLBlock> It(W); It; ++It)
            State.Add(It->Shape.Id, {It->Shape, It->GetActorTransform()});
    return State;
}

TArray<FGuid> FLLCommands::Changes(const FLLState& From, const FLLState& To)
{
    TArray<FGuid> Result;
    for (const auto& E : From)
    {
        const auto* N = To.Find(E.Key);
        if (!N || !E.Value.Same(*N)) Result.Add(E.Key);
    }
    for (const auto& E : To) if (!From.Contains(E.Key)) Result.Add(E.Key);
    return Result;
}

bool FLLCommands::Apply(UWorld* W, const FLLShape& Shape, const FTransform& Pose, FString& Error)
{
    const FLLState Old = Snapshot(W);
    FLLState Next = Old;
    Next.Add(Shape.Id, {Shape, Pose});
    return Commit(W, Old, Next, Error);
}

bool FLLCommands::Commit(UWorld* W, const FLLState& From, const FLLState& To, FString& Error, ALLPlayCharacter* Player, bool bLocalProtectionChange)
{
    auto Fail = [&Error](const TCHAR* Why) { Error = Why; return false; };
    const bool bPreview=W && W->WorldType==EWorldType::EditorPreview && !Player;
    const bool bEditor = !Player && !bPreview;
    if (!W || !GEditor || !W->GetCurrentLevel() ||
        (Player ? W != GEditor->PlayWorld || Player->GetWorld()!=W :
            (!bPreview && W!=GEditor->GetEditorWorldContext().World()) || GEditor->PlayWorld!=nullptr))
        return Fail(TEXT("场景已切换，操作取消"));
    const auto Keys = Changes(From, To);
    if (Keys.IsEmpty()) return Fail(TEXT("没有变化"));
    auto Locked = [](const UObject* Obj)
    {
        FString File;
        return FPackageName::DoesPackageExist(Obj->GetOutermost()->GetName(), &File) &&
               IFileManager::Get().IsReadOnly(*File);
    };
    if (bEditor && (FLevelUtils::IsLevelLocked(W->GetCurrentLevel()) || Locked(W->GetCurrentLevel())))
        return Fail(TEXT("当前关卡已锁定或只读"));
    TMap<FGuid, ALLBlock*> Objects;
    for (TActorIterator<ALLBlock> It(W); It; ++It)
    {
        if (Objects.Contains(It->Shape.Id)) return Fail(TEXT("白盒身份重复，请先检查副本"));
        Objects.Add(It->Shape.Id, *It);
    }
    for (auto Key : Keys)
    {
        auto* A = Objects.FindRef(Key);
        const auto* Prev = From.Find(Key);
        if ((A != nullptr) != (Prev != nullptr) || (A && !Prev->Same({A->Shape,A->GetActorTransform()})))
            return Fail(TEXT("原场景中的目标已改变，保留现场修改，未覆盖原件"));
        if (A && bEditor && (A->GetLevel() != W->GetCurrentLevel() || A->IsLockLocation() || Locked(A)))
            return Fail(TEXT("请选择当前关卡中未锁定的白盒"));
        const auto* Next=To.Find(Key);
        // 解锁是单独的本地操作。不能顺带提交移动、删件、改形或另一件的修改。
        if (A && A->Shape.bProtected && !(bLocalProtectionChange && !Player && Keys.Num()==1 &&
            Next && !Next->Shape.bProtected && Next->Shape.Id==Key && Prev->Shape.SameGeometry(Next->Shape) &&
            Prev->Pose.Equals(Next->Pose,0.)))
            return Fail(TEXT("目标受保护，请先在搭建页取消保护"));
        const bool Native=(Prev && Prev->Shape.IsLandscape()) || (Next && Next->Shape.IsLandscape());
        if(Native && (!Player || !Next || !Prev || !FLLLandscape::Compatible(*Prev,*Next)))
            return Fail(TEXT("原生地形替代块只允许在现场用笔刷修改内部高度"));
        bool DistantSculpt=false;
        if(Player && Prev && Next && Prev->Shape.Cells>0 && Prev->Pose.Equals(Next->Pose))
        {
            const auto& S=Prev->Shape;
            auto SameSurface=S;
            SameSurface.Elevation=Next->Shape.Elevation;
            if(SameSurface==Next->Shape && S.Points.Num()==4 && S.Elevation.Num()==Next->Shape.Elevation.Num()
                && Prev->Pose.GetUnitAxis(EAxis::Z).Z>.99999 && !Player->IsTraversalBusy())
            {
                const double Cell=Prev->Pose.TransformVector(FVector(S.Points[2]-S.Points[0],0)).Size2D()/S.Cells;
                const double Limit=Player->GetCapsuleComponent()->GetScaledCapsuleRadius()+Cell+10.;
                DistantSculpt=true;
                for(int K=0;K<S.Elevation.Num();++K) if(S.Elevation[K]!=Next->Shape.Elevation[K] &&
                    FVector::Dist2D(Player->GetActorLocation(),Prev->Pose.TransformPosition(S.SamplePoint(K%(S.Cells+1),K/(S.Cells+1))))<Limit)
                    return Fail(TEXT("笔刷范围覆盖角色支撑，请移开后再改"));
            }
        }
        if (Player && A && !DistantSculpt && Player->UsesSupport(A->Mesh())) return Fail(TEXT("请先离开脚下或手边的支撑"));
        if (const auto* N = To.Find(Key))
        {
            if (!Key.IsValid() || N->Shape.Id != Key || !N->Pose.IsValid() ||
                N->Pose.GetScale3D().GetAbsMin() < 0.001) return Fail(TEXT("无效的白盒参数或位置"));
            TOptional<UE::Geometry::FDynamicMesh3> Composite;
            if(Player && N->Shape.Modifiers.Num())
            {
                Composite.Emplace();
                if(!N->Shape.Build(Composite.GetValue(),Error))return false;
            }
            else if(!ALLBlock::Validate(N->Shape,Error))return false;
            if (Player && !DistantSculpt)
            {
                FBox Bounds(ForceInit);
                if(Composite)
                {
                    // 合并后的实体可能越出原始轮廓，必须按真实结果保护角色所在空间。
                    for(int Vertex:Composite->VertexIndicesItr())Bounds+=N->Pose.TransformPosition(Composite->GetVertex(Vertex));
                }
                else for (auto P : N->Shape.Points)
                {
                    Bounds += N->Pose.TransformPosition(FVector(P,0));
                    Bounds += N->Pose.TransformPosition(FVector(P,N->Shape.Height));
                }
                if (N->Shape.Cells) for (int Y=0;Y<=N->Shape.Cells;++Y) for(int X=0;X<=N->Shape.Cells;++X)
                    Bounds+=N->Pose.TransformPosition(N->Shape.SamplePoint(X,Y));
                if (Bounds.Intersect(Player->GetCapsuleComponent()->Bounds.GetBox()))
                    return Fail(TEXT("这里会挡住角色，请移开后再改"));
            }
        }
    }

    TSet<FGuid> EditedTerrain;
    for(auto Id:Keys)if(const auto* Next=To.Find(Id);Next && Next->Shape.Cells)EditedTerrain.Add(Id);
    if(EditedTerrain.Num() && !FLLModel::ValidateSeams(To,EditedTerrain,Error))return false;
    FScopedTransaction Transaction(FText::FromString(TEXT("LiveLayout · 编辑白盒")), bEditor);
    if (bEditor) W->GetCurrentLevel()->Modify();
    TArray<ALLBlock*> Created;
    auto Rollback = [&]()
    {
        for (auto* A : Created) W->DestroyActor(A);
        for (auto Key : Keys)
            if (auto* A = Objects.FindRef(Key))
            {
                A->ApplyShape(From[Key].Shape);
                A->SetActorTransform(From[Key].Pose);
            }
        if (bEditor) Transaction.Cancel();
        return Fail(TEXT("创建失败，已还原这一组白盒"));
    };
    // 删除最后进行，避免建模失败时丢失原件。
    for (auto Key : Keys)
    {
        const auto* N = To.Find(Key);
        if (!N) continue;
        auto* A = Objects.FindRef(Key);
        if (!A)
        {
            FActorSpawnParameters Params;
            Params.OverrideLevel = W->GetCurrentLevel();
            Params.bHideFromSceneOutliner=bPreview;
            Params.bTemporaryEditorActor=bPreview;
            Params.ObjectFlags = bEditor ? RF_Transactional : RF_Transient;
            Params.SpawnCollisionHandlingOverride = ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
            A = W->SpawnActor<ALLBlock>(ALLBlock::StaticClass(), N->Pose, Params);
            if (!A) return Rollback();
            Created.Add(A);
            if (bEditor) A->SetActorLabel(FString(TEXT("LL_")) + Key.ToString().Left(8));
        }
        if (bEditor) { A->Modify(); A->Mesh()->Modify(); }
        if (!A->ApplyShape(N->Shape)) return Rollback();
        A->SetActorTransform(N->Pose, false, nullptr, ETeleportType::TeleportPhysics);
        if (bEditor) { A->PostEditMove(true); A->MarkPackageDirty(); }
    }
    for (auto Key : Keys)
        if (!To.Contains(Key))
        {
            auto* A = Objects.FindChecked(Key);
            if (bEditor) { A->Modify(); W->EditorDestroyActor(A, true); }
            else W->DestroyActor(A);
        }
    if (bEditor) GEditor->RedrawLevelEditingViewports();
    Error.Reset();
    return true;
}
