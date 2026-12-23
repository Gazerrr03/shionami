#include "LLWorkflow.h"
#include "LLAutomation.h"
#include "LLSession.h"
#include "Editor.h"
#include "Engine/Level.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "LevelUtils.h"
#include "JsonObjectConverter.h"
#include "Serialization/JsonSerializer.h"
#include "Components/DynamicMeshComponent.h"
#include "UObject/UObjectGlobals.h"

namespace LLFlow
{
    static FLLWorkflow* Bridge=nullptr;

    FString String(const FData& O,const TCHAR* Key,FString Default)
    {
        FString S;
        return O->TryGetStringField(Key,S)?S:Default;
    }
    double Number(const FData& O,const TCHAR* Key,double Default)
    {
        double N=0.;
        return O->TryGetNumberField(Key,N) && FMath::IsFinite(N)?N:Default;
    }
    bool Flag(const FData& O,const TCHAR* Key)
    {
        bool B=false;
        return O->TryGetBoolField(Key,B) && B;
    }
    bool Vector(const FData& O,const TCHAR* Key,FVector& Out)
    {
        FVector V;
        const TArray<TSharedPtr<FJsonValue>>* XYZ=nullptr;
        const TSharedPtr<FJsonObject>* Object=nullptr;
        if(O->TryGetArrayField(Key,XYZ) && XYZ && XYZ->Num()==3)
        {
            for (int32 I=0;I<3;++I)
                if(!(*XYZ)[I].IsValid() || !(*XYZ)[I]->TryGetNumber(V[I]))return false;
        }
        else if (O->TryGetObjectField(Key,Object) && Object && *Object)
        {
            if (!(*Object)->TryGetNumberField(TEXT("x"),V.X) || !(*Object)->TryGetNumberField(TEXT("y"),V.Y) ||
                !(*Object)->TryGetNumberField(TEXT("z"),V.Z))return false;
        }
        else return false;
        if(V.ContainsNaN() || V.GetAbsMax()>1.e7)return false;
        Out=V;return true;
    }
    FData Vec(FVector V)
    {
        auto R=Data();
        R->SetNumberField(TEXT("x"),V.X);R->SetNumberField(TEXT("y"),V.Y);R->SetNumberField(TEXT("z"),V.Z);
        return R;
    }
    FData Failure(FString Error,FString Code,FGuid Target)
    {
        auto R=Data();
        R->SetBoolField(TEXT("ok"),false);
        R->SetBoolField(TEXT("applied"),false);
        R->SetStringField(TEXT("status"),Code);
        R->SetStringField(TEXT("error"),Error);
        if (Target.IsValid())R->SetStringField(TEXT("reread"),Target.ToString());
        return R;
    }
    FData Reply(FString Status)
    {
        auto R=Data(); R->SetBoolField(TEXT("ok"),true);R->SetStringField(TEXT("status"),Status);
        return R;
    }
    FBox Bounds(const FLLItem& Item)
    {
        FBox B(ForceInit);
        auto Include=[&B](const TArray<FVector2D>& Ring,double Low,double High,const FTransform& Pose)
        {
            for(auto P:Ring) {B+=Pose.TransformPosition(FVector(P,Low));B+=Pose.TransformPosition(FVector(P,High));}
        };
        double Max=Item.Shape.Height;
        for(double E:Item.Shape.Elevation)Max=FMath::Max(Max,Item.Shape.Height+E);
        Include(Item.Shape.Points,0.,Max,Item.Pose);
        for(const auto& M:Item.Shape.Modifiers)
            if(M.Kind==ELLSolid::Merge)Include(M.Ring,0.,M.Depth,M.Local*Item.Pose);
        return B;
    }

    FData Describe(const FLLItem& Item)
    {
        const auto& S=Item.Shape;
        const auto& T=Item.Pose;
        auto R=Data();
        R->SetStringField(TEXT("id"),S.Id.ToString());
        R->SetStringField(TEXT("kind"),S.Cells?TEXT("terrain"):S.bDoor?TEXT("door"):S.bRamp?TEXT("ramp"):TEXT("solid"));
        R->SetObjectField(TEXT("baseCenterCm"),Vec(T.GetLocation()));
        R->SetObjectField(TEXT("localSizeCm"),Vec(FVector(FBox2D(S.Points).GetSize(),S.Height)));
        R->SetObjectField(TEXT("rotationEulerDegrees"),Vec(T.GetRotation().Euler()));
        R->SetObjectField(TEXT("scale"),Vec(T.GetScale3D()));
        R->SetObjectField(TEXT("axisX"),Vec(T.GetUnitAxis(EAxis::X)));
        R->SetObjectField(TEXT("axisY"),Vec(T.GetUnitAxis(EAxis::Y)));
        R->SetObjectField(TEXT("axisZ"),Vec(T.GetUnitAxis(EAxis::Z)));
        R->SetStringField(TEXT("version"),FLLRecords::Fingerprint(Item));
        R->SetBoolField(TEXT("protected"),S.bProtected);
        R->SetNumberField(TEXT("vertices"),S.Points.Num());
        R->SetNumberField(TEXT("operations"),S.Modifiers.Num());
        return R;
    }

    FString FTask::Status() const
    {
        switch(State)
        {
        case EState::Preview:return TEXT("Previewed");
        case EState::Approved:return TEXT("Approved");
        case EState::Running:return TEXT("Running");
        case EState::Paused:return TEXT("Paused");
        case EState::Stopped:return TEXT("Stopped");
        case EState::Reverted:return TEXT("Reverted");
        case EState::Conflict:return TEXT("Conflict");
        case EState::Finished:return TEXT("Complete");
        default:return TEXT("Expired");
        }
    }
    bool FTask::Final() const {return State>=EState::Conflict;}
}

using namespace LLFlow;

FString FLLAutomation::Invoke(const FString& Method,const TSharedRef<FJsonObject>& Arguments)
{
    using namespace LLFlow;
    if (!IsInGameThread() || !Bridge)return FLLRecords::EncodeText(Failure(TEXT("编辑服务不可用"),TEXT("Unavailable")));
    return FLLRecords::EncodeText(Bridge->Dispatch(Method,Arguments,EOrigin::MCP));
}

/** 仅绑定编辑器内事件。不会启动 MCP 服务或枚举其他工程的端口。 */
void FLLWorkflow::Start(FLLSession& In)
{
    Owner=&In;Bridge=this;
    MapHandle=FEditorDelegates::OnMapOpened.AddLambda([this](const FString&,bool){Reset();});
    UndoHandle=FEditorDelegates::PostUndoRedo.AddRaw(this,&FLLWorkflow::Invalidate);
    if(GEngine)MoveHandle=GEngine->OnActorMoved().AddLambda([this](AActor* Actor){AdvanceVersion(Cast<ALLBlock>(Actor));});
    PropertyHandle=FCoreUObjectDelegates::OnObjectPropertyChanged.AddLambda([this](UObject* Object,FPropertyChangedEvent&)
    {
        if(!Object || bExecuting || !World.IsValid())return;
        auto* Piece=Cast<ALLBlock>(Object);
        if(!Piece)if(auto* Component=Cast<UActorComponent>(Object)) Piece=Cast<ALLBlock>(Component->GetOwner());
        AdvanceVersion(Piece);
    });
}

void FLLWorkflow::Shutdown()
{
    FEditorDelegates::OnMapOpened.Remove(MapHandle);
    FEditorDelegates::PostUndoRedo.Remove(UndoHandle);
    if (GEngine) GEngine->OnActorMoved().Remove(MoveHandle);
    FCoreUObjectDelegates::OnObjectPropertyChanged.Remove(PropertyHandle);
    Reset();Owner=nullptr;Bridge=nullptr;
}

void FLLWorkflow::AdvanceVersion(ALLBlock* Actor)
{
    if (!bExecuting && Actor && Actor->GetWorld()==World.Get() && Actor->Shape.Id.IsValid())
        ++Revisions.FindOrAdd(Actor->Shape.Id);
}

void FLLWorkflow::Reset()
{
    for(auto& T:Tasks)if(T.Steps.IsValidIndex(T.Index) && T.Steps[T.Index].NativeTool)T.Steps[T.Index].NativeTool->Abort();
    Reads.Empty();Tasks.Empty();Revisions.Empty();PastKeys.Empty();PastIds.Empty();
    World.Reset();Layer.Reset();Session.Reset();LastId.Reset();
}

void FLLWorkflow::Invalidate()
{
    Reads.Empty();
    for(auto& Plan:Tasks)
        if(!Plan.Final())
        {
            if(Plan.Steps.IsValidIndex(Plan.Index) && Plan.Steps[Plan.Index].NativeTool)Plan.Steps[Plan.Index].NativeTool->Abort();
            Plan.State=EState::Conflict;
            Plan.Reason=TEXT("发生撤销或重做，请重读上下文");
        }
}

FString FLLWorkflow::WorldName() const
{
    return Owner && Owner->bPlaying?TEXT("PIE"):Owner && Owner->IsDraft()?TEXT("Draft"):TEXT("Editor");
}

bool FLLWorkflow::Bind()
{
    if (!GEditor || !Owner || !IsInGameThread() || IsEngineExitRequested())return false;
    auto* Host=GEditor->GetEditorWorldContext().World();
    if (!Host || !Host->GetCurrentLevel() || (Owner->IsOpen() && Owner->Level.Get()!=Host) ||
        (!Owner->bPlaying && GEditor->PlayWorld)) {Reset();return false;}
    UWorld* Target=Owner->IsOpen()?Owner->Current():Host;
    if (!Target || !Target->GetCurrentLevel() || (Owner->bPlaying && Target!=GEditor->PlayWorld))
    {Reset();return false;}
    if (World.Get()!=Target || Layer.Get()!=Target->GetCurrentLevel() || Session.IsEmpty())
    {
        Reset();World=Target;Layer=Target->GetCurrentLevel();
        Session=FGuid::NewGuid().ToString();
    }
    return true;
}
bool FLLWorkflow::Ready() const
{
    return Owner && Owner->IsOpen() && World.IsValid() && Layer.IsValid() && Owner->Current()==World.Get() &&
        !Owner->Busy() && !Owner->bPositioning && !Owner->bConfirmTool && !Owner->bPressed &&
        Owner->Points.IsEmpty() && !bExecuting;
}

FString FLLWorkflow::Selection() const
{
    TArray<FString> SelectedIds;
    if(World.IsValid())
        for (TActorIterator<ALLBlock> It(World.Get());It;++It)
            if(FLLCommands::IsSelected(*It) || (Owner && Owner->Chosen==It->Shape.Id)) SelectedIds.Add(It->Shape.Id.ToString());
    SelectedIds.Sort();
    return FString::Join(SelectedIds,TEXT(","));
}

FString FLLWorkflow::ActiveAbility() const
{
    return Owner->EffectiveRun().Version()+TEXT("/")+Owner->RunnerClass.ToString()+
        (Owner->Walker.IsValid()?TEXT("/")+Owner->Walker->RunnerLabel():FString());
}

FLLWorkflow::FData FLLWorkflow::Profile() const
{
    auto R=Reply(TEXT("Observed"));
    auto Requested=Data(),Effective=Data();
    const auto Active=Owner->EffectiveRun();
    FJsonObjectConverter::UStructToJsonObject(FLLProfile::StaticStruct(),&Owner->RunConfig,Requested);
    FJsonObjectConverter::UStructToJsonObject(FLLProfile::StaticStruct(),&Active,Effective);
    R->SetObjectField(TEXT("requested"),Requested);
    R->SetObjectField(TEXT("effective"),Effective);
    R->SetStringField(TEXT("abilityVersion"),Active.Version());
    R->SetBoolField(TEXT("pending"),Owner->Walker.IsValid() && Owner->Walker->IsConfigPending());
    R->SetStringField(TEXT("runner"),Owner->Walker.IsValid()?Owner->Walker->RunnerLabel():TEXT("未开始试跑"));
    R->SetStringField(TEXT("adapter"),Owner->RunnerClass.IsNull()?ALLPlayCharacter::StaticClass()->GetPathName():Owner->RunnerClass.ToString());
    R->SetStringField(TEXT("session"),Session);
    return R;
}

FLLWorkflow::FData FLLWorkflow::Context(int32 Offset,EOrigin Origin)
{
    if(!Bind())return Failure(TEXT("找不到可用的编辑世界，普通播放期间禁止写入"),TEXT("Unavailable"));
    if(Offset<0)return Failure(TEXT("无效的页码"));
    FRead Read;
    Read.Source=Origin;Read.Session=Session;Read.Selection=Selection();
    Read.Ability=ActiveAbility(); Read.Versions=Revisions;
    auto* Host=GEditor->GetEditorWorldContext().World();
    for(TActorIterator<ALLBlock> It(World.Get());It;++It)
    {
        auto Id=It->Shape.Id;
        if(!Id.IsValid() || Read.Design.Contains(Id))return Failure(TEXT("白盒身份缺失或重复"),TEXT("Conflict"),Id);
        Read.Design.Add(Id,{It->Shape,It->GetActorTransform()});
        Read.Actors.Add(Id,*It);
        if(It->Shape.bProtected || It->IsLockLocation() || It->GetLevel()!=Layer.Get() || FLevelUtils::IsLevelLocked(*It))Read.Locked.Add(Id);
    }
    TArray<FGuid> Keys;
    Read.Design.GetKeys(Keys);Keys.Sort();
    // 只调整本机助手的一页摘要，保证大关卡里当前选择的部件优先被包含。外部翻页仍按稳定编号。
    if(Origin==EOrigin::Assistant)
    {
        TSet<FGuid> Selected;
        for(auto Key:Keys)if(FLLCommands::IsSelected(Read.Actors[Key].Get()))Selected.Add(Key);
        // 试跑首屏优先准星、面前的通路和近邻。外部 MCP 的页序不变。
        TMap<FGuid,double> Scores;
        if(Owner->bPlaying && !Owner->bField && Owner->PlayChat.Open())
        {
            const auto& Frame=Owner->PlayChat.View.Latest;
            const auto Forward=Frame.Rotation.Vector();
            for(auto Key:Keys)
            {
                const FVector Delta=Read.Design[Key].Pose.GetLocation()-Frame.Eye;
                Scores.Add(Key,Delta.SizeSquared()*(2.-FVector::DotProduct(Forward,Delta.GetSafeNormal())));
            }
        }
        Keys.StableSort([&](const FGuid& A,const FGuid& B)
        {
            auto Rank=[&](const FGuid& K){return K==Owner->Chosen?0:Selected.Contains(K)?1:2;};
            if(Scores.Num() && Rank(A)==Rank(B))return Scores[A]<Scores[B];
            return Rank(A)<Rank(B);
        });
    }
    TArray<TSharedPtr<FJsonValue>> Blocks;
    const int32 End=FMath::Min(Offset,Keys.Num())+FMath::Min(64,FMath::Max(0,Keys.Num()-Offset));
    for (int32 I=Offset;I<End;++I)
    {
        const auto Id=Keys[I];
        auto Block=Describe(Read.Design[Id]);
        auto* Actor=Read.Actors[Id].Get();
        Block->SetBoolField(TEXT("selected"),FLLCommands::IsSelected(Actor) || Owner->Chosen==Id);
        Block->SetBoolField(TEXT("locked"),Read.Locked.Contains(Id));
        Block->SetStringField(TEXT("actorPath"),Actor->GetPathName());
        Block->SetNumberField(TEXT("revision"),Read.Versions.FindRef(Id));
        Blocks.Add(MakeShared<FJsonValueObject>(Block));
    }
    auto R=Reply(TEXT("Observed"));
    R->SetStringField(TEXT("editorInstance"),Instance);
    R->SetStringField(TEXT("contextId"),Read.Id);
    R->SetStringField(TEXT("session"),Session);
    R->SetStringField(TEXT("map"),Host->GetOutermost()->GetName());
    R->SetStringField(TEXT("mapPackage"),Host->GetOutermost()->GetName());
    R->SetStringField(TEXT("targetLevel"),Host->GetCurrentLevel()->GetOutermost()->GetName());
    R->SetStringField(TEXT("world"),WorldName());
    R->SetStringField(TEXT("units"),TEXT("cm"));
    R->SetNumberField(TEXT("schemaVersion"),1);
    R->SetNumberField(TEXT("total"),Keys.Num());
    R->SetNumberField(TEXT("nextOffset"),End<Keys.Num()?End:-1);
    R->SetBoolField(TEXT("workspaceOpen"),Owner->IsOpen());
    R->SetStringField(TEXT("editTarget"),Owner->IsDraft()?TEXT("Draft"):TEXT("Editor"));
    R->SetBoolField(TEXT("requiresApproval"),true);
    R->SetObjectField(TEXT("traversal"),Profile());
    R->SetStringField(TEXT("geometryVersion"),FLLRecords::SceneVersion(Read.Design));
    R->SetArrayField(TEXT("blocks"),MoveTemp(Blocks));
    if (Reads.Num()>=12) Reads.RemoveAt(0);
    Reads.Add(MoveTemp(Read));
    return R;
}
