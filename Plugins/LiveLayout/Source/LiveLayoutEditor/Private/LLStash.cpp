#include "LLSession.h"
#include "EditorViewportClient.h"
#include "Engine/World.h"
#include "HAL/FileManager.h"
#include "Misc/Paths.h"

namespace
{
    using namespace LLFlow;

    /** 本机记录只保存跑图标记。不在宿主添加地标或 PlayerStart，也不替换游戏出生设置。 */
    FData SnapshotStartLL(FLLSession& Owner)
    {
        Owner.FollowStart(Owner.Current());
        auto O=Data();
        O->SetNumberField(TEXT("schema"),1);
        O->SetStringField(TEXT("identity"),FLLRecords::Identity(Owner.Level.Get()));
        O->SetBoolField(TEXT("marked"),Owner.bSpawnMarked);
        O->SetObjectField(TEXT("spawn"),Vec(Owner.Spawn));
        O->SetObjectField(TEXT("view"),Vec(Owner.SpawnLook.Euler()));
        if (Owner.StartAnchor.Id.IsValid())
        {
            const auto& Anchor=Owner.StartAnchor;
            O->SetStringField(TEXT("support"),Anchor.Id.ToString());
            O->SetObjectField(TEXT("relative"),Vec(Anchor.Local));
            O->SetNumberField(TEXT("heading"),Anchor.RelativeYaw);
            O->SetNumberField(TEXT("height"),Anchor.Height);
            O->SetBoolField(TEXT("top"),Anchor.bTop);
        }
        return O;
    }

    void SavePilotLL(const FLLPilot& Pilot,const FData& O)
    {
        TArray<TSharedPtr<FJsonValue>> Items;
        for(const auto& Goal:Pilot.Custom)
        {
            auto Row=Data();Row->SetObjectField(TEXT("targetCm"),Vec(Goal.Target));
            Row->SetStringField(TEXT("action"),Goal.Action);Row->SetNumberField(TEXT("edgeCm"),Goal.Edge);
            Items.Add(MakeShared<FJsonValueObject>(Row));
        }
        if(Items.Num())O->SetArrayField(TEXT("autoRoute"),Items);
    }
    void LoadPilotLL(FLLPilot& Pilot,const FData& O)
    {
        Pilot.Custom.Reset();
        const TArray<TSharedPtr<FJsonValue>>* Items=nullptr;
        if(!O->TryGetArrayField(TEXT("autoRoute"),Items) || Items->Num()>512)return;
        TArray<FLLCourse::FPoint> Temp;
        for(auto& V:*Items)
        {
            const TSharedPtr<FJsonObject>* P=nullptr;
            if(!V || !V->TryGetObject(P) || !*P)return;
            auto Row=P->ToSharedRef();FVector Target;
            const auto Action=String(Row,TEXT("action"));const double Edge=Number(Row,TEXT("edgeCm"));
            if(!Vector(Row,TEXT("targetCm"),Target) || Target.GetAbsMax()>1.e7 || Edge<0. || Edge>1.e5 ||
               (Action!=TEXT("walk") && Action!=TEXT("jump") && Action!=TEXT("climb") && Action!=TEXT("drop")))return;
            Temp.Add({Target,Action,Edge,0,TEXT("快速搭建")});
        }
        Pilot.Custom=MoveTemp(Temp);
    }

    bool MatchesLL(const FData& O,UWorld* Host)
    {
        return Host && Number(O,TEXT("schema"))==1. &&
            String(O,TEXT("identity"))==FLLRecords::Identity(Host);
    }

    bool ApplyStartLL(FLLSession& Owner,const FData& O)
    {
        FVector Spawn,Angles;
        if (!Vector(O,TEXT("spawn"),Spawn) || Spawn.GetAbsMax()>1.e7 ||
            !Vector(O,TEXT("view"),Angles) || Angles.GetAbsMax()>1.e4) return false;
        FLLSession::FStartAnchor A;
        if (O->HasField(TEXT("support")))
        {
            if(!FGuid::Parse(String(O,TEXT("support")),A.Id) || !Vector(O,TEXT("relative"),A.Local))return false;
            A.Support=FLLCommands::Find(Owner.Current(),A.Id);
            if(!A.Support.IsValid())return false;
            A.RelativeYaw=Number(O,TEXT("heading"));
            A.Height=Number(O,TEXT("height"));
            A.bTop=Flag(O,TEXT("top"));
            if(A.Height<=0. || A.Height>1.e6 || !FMath::IsFinite(A.RelativeYaw) || A.Local.GetAbsMax()>1.e7) return false;
        }
        Owner.StartAnchor=A;
        Owner.Spawn=Spawn;Owner.SpawnLook=FRotator::MakeFromEuler(Angles);
        Owner.bSpawnMarked=Flag(O,TEXT("marked"));
        Owner.FollowStart(Owner.Current());
        return true;
    }
}

bool FLLSession::SaveStart()
{
    if (!Level.IsValid() || IsDraft() || bPlaying) return false;
    return FLLRecords::Write(FLLRecords::Directory(Level.Get())/TEXT("start.json"),SnapshotStartLL(*this));
}

void FLLSession::RestoreStart()
{
    if(!Level.IsValid()) return;
    auto O=FLLRecords::Read(FLLRecords::Directory(Level.Get())/TEXT("start.json"));
    if (O && MatchesLL(O.ToSharedRef(),Level.Get())) ApplyStartLL(*this,O.ToSharedRef());
}

/** 只在打开和主动暂存时扫描目录，绘制 Slate 时使用内存索引。 */
void FLLSession::ListDrafts()
{
    DraftFiles.Reset();DraftDates.Reset();DraftIndex=0;
    if (!Level.IsValid())return;
    const auto Folder=FLLRecords::Directory(Level.Get())/TEXT("Drafts");
    auto& FS=IFileManager::Get();
    TArray<FString> Names;
    FS.FindFiles(Names,*(Folder/TEXT("*.json")),true,false);
    TArray<TPair<FDateTime,FString>> Rows;
    for(const auto& File:Names)
    {
        FGuid Key;
        if(FGuid::ParseExact(FPaths::GetBaseFilename(File),EGuidFormats::Digits,Key))
            Rows.Emplace(FS.GetTimeStamp(*(Folder/File)),Folder/File);
    }
    Rows.Sort([](const auto& A,const auto& B){return A.Key>B.Key;});
    const auto LocalOffset=FDateTime::Now()-FDateTime::UtcNow();
    for (const auto& It:Rows)
    {
        DraftFiles.Add(It.Value);
        DraftDates.Add((It.Key+LocalOffset).ToString(TEXT("%m-%d  %H:%M")));
    }
}

FString FLLSession::DraftListLabel() const
{
    if (!DraftDates.IsValidIndex(DraftIndex))return FString();
    return FString::Printf(TEXT("%s    %s    %d / %d"),*DraftDates[DraftIndex],*FPaths::GetBaseFilename(DraftFiles[DraftIndex]).Left(6),DraftIndex+1,DraftFiles.Num());
}

void FLLSession::WriteDraftNotes(const TSharedRef<FJsonObject>& O)
{
    McpQueue.Save(O);
    SavePilotLL(Pilot,O);
    Issues().Save(O);
    if(Course.Active() && Course.SelectedRoute())
    {
        O->SetNumberField(TEXT("doubleLoopStop"),Course.Index);
        O->SetStringField(TEXT("doubleLoopRoute"),Course.SelectedRoute()->Name);
        O->SetBoolField(TEXT("doubleLoopGuide"),Course.bGuide);
    }
}

void FLLSession::ReadDraftNotes(const TSharedRef<FJsonObject>& O)
{
    McpQueue.Load(O);
    LoadPilotLL(Pilot,O);
    Issues().Read(O);
    int32 Stop=0;
    if(O->TryGetNumberField(TEXT("doubleLoopStop"),Stop))
    {
        RestoreCourse(Stop);
        if(!Course.Active())return;
        Course.UseRoute(LLFlow::String(O,TEXT("doubleLoopRoute")));
        O->TryGetBoolField(TEXT("doubleLoopGuide"),Course.bGuide);
    }
}

void FLLSession::StashDraft(bool bClosing)
{
    if (!IsDraft() || bPlaying || bPending || !Level.IsValid() || DraftMap!=FLLRecords::Identity(Level.Get()))return;
    if (!bClosing && (bPressed || bConfirmTool || bPositioning || !Points.IsEmpty() || Flow.Running()))
    {Report(TEXT("请先完成当前操作，或停止任务后再暂存"));return;}
    const auto State=FLLCommands::Snapshot(DraftWorld.Get());
    if (State.IsEmpty() && McpQueue.Draft.IsEmpty()) {if(!bClosing)Report(TEXT("草案里还没有白盒"));return;}
    if (!WriteDraftSnapshot(State))
    {
        if(!bClosing)Report(TEXT("草案未写入，请检查项目 Saved 目录的写入权限和剩余空间"));
        return;
    }
    if(!bClosing)
    {
        ListDrafts();
        Report(FString::Printf(TEXT("已在本机暂存 %d 件，回到关卡可取回"),State.Num()));
    }
}

/** 手动暂存与返回 UE 使用完全相同的本机格式。写入成功后才更新文件名和脏标记。 */
bool FLLSession::WriteDraftSnapshot(const FLLState& State)
{
    auto O=SnapshotStartLL(*this);
    O->SetStringField(TEXT("chosen"),Chosen.ToString());
    WriteDraftNotes(O);
    O->SetStringField(TEXT("saved"),FDateTime::UtcNow().ToIso8601());
    TArray<TSharedPtr<FJsonValue>> Blocks;
    for(const auto& Entry:State) Blocks.Add(MakeShared<FJsonValueObject>(FLLRecords::Encode(Entry.Value)));
    O->SetArrayField(TEXT("blocks"),Blocks);
    // 每次新建或另一个窗口取回后使用新编号，互不覆盖。当前窗口反复 Ctrl+S 则替换自己的快照。
    const FString File=StashFile.IsEmpty()
        ? FLLRecords::Directory(Level.Get())/TEXT("Drafts")/(FGuid::NewGuid().ToString()+TEXT(".json"))
        : StashFile;
    if (!FLLRecords::Write(File,O))
    {
        UE_LOG(LogTemp,Warning,TEXT("LiveLayout 草案暂存失败"));
        return false;
    }
    StashFile=File;
    bDraftDirty=false;DiscardDeadline=0.;
    return true;
}

bool FLLSession::PauseDraft()
{
    if (DraftMap!=FLLRecords::Identity(Level.Get()))
    {
        Report(TEXT("当前关卡已变化，无法安全暂存。草案仍保留在这里"));
        return false;
    }
    auto Saved=MakeUnique<FPausedDraft>();
    Saved->Blocks=Design();
    // 没改过的示例不生成暂存文件。空草案仍然保留撤销、重做栈。
    if (bDraftDirty && (!Saved->Blocks.IsEmpty() || !McpQueue.Draft.IsEmpty()) && !WriteDraftSnapshot(Saved->Blocks))
    {
        Report(TEXT("暂存失败，已保留草案。请检查 Saved 目录权限和剩余空间后重试"));
        return false;
    }
    if (bPositioning) PositionDraft(); // 只撤回落位预览，绝不确认写入宿主。
    Saved->Host=Level; Saved->Layer=Layer;
    Saved->Map=DraftMap; Saved->File=StashFile;
    Saved->Start=SnapshotStartLL(*this);
    McpQueue.Save(Saved->Start.ToSharedRef());
    SavePilotLL(Pilot,Saved->Start.ToSharedRef());
    Saved->Eye=ClientForTools().GetViewLocation(); Saved->Look=ClientForTools().GetViewRotation();
    Saved->Focus=Focus; Saved->Distance=Distance;
    Saved->Page=Page; Saved->Tool=Mode; Saved->Chosen=Chosen;
    Saved->Plane=Plane; Saved->bOnPlane=bOnPlane;
    Saved->Desk=Desk;
    Saved->Course=MoveTemp(Course); Saved->Problems=MoveTemp(DraftProblems);
    Saved->Undo=MoveTemp(DraftUndo); Saved->Redo=MoveTemp(DraftRedo);
    PausedDraft=MoveTemp(Saved);
    bDraftDirty=false;
    return true;
}

void FLLSession::ResumeDraft()
{
    if (!PausedDraft) return;
    auto& Saved=*PausedDraft;
    if (Saved.Host!=Level || Saved.Layer!=Layer || Saved.Map!=FLLRecords::Identity(Level.Get()))
    {
        PausedDraft.Reset();
        return;
    }
    BeginDraft();
    if (!IsDraft()) return;
    FString Why;
    if ((!Saved.Blocks.IsEmpty() && !FLLCommands::Commit(DraftWorld.Get(),{},Saved.Blocks,Why)) ||
        !FLLCommands::Changes(Saved.Blocks,Design()).IsEmpty())
    {
        DropDraft();
        Report(TEXT("草案恢复校验失败，未修改关卡。")+Why);
        return;
    }
    StashFile=Saved.File;
    McpQueue.Load(Saved.Start.ToSharedRef());
    LoadPilotLL(Pilot,Saved.Start.ToSharedRef());
    DraftUndo=MoveTemp(Saved.Undo); DraftRedo=MoveTemp(Saved.Redo);
    Course=MoveTemp(Saved.Course); DraftProblems=MoveTemp(Saved.Problems);
    Desk=MoveTemp(Saved.Desk); Desk.Popup=FLLWorkspace::EPopup::None; Desk.LastRead=0.;
    Page=Saved.Page; Tool(Saved.Tool); Chosen=Saved.Chosen;
    Plane=Saved.Plane; bOnPlane=Saved.bOnPlane;
    Focus=Saved.Focus; Distance=Saved.Distance;
    ClientForTools().SetViewLocation(Saved.Eye);
    ClientForTools().SetViewRotation(Saved.Look);
    const bool bStartRestored=ApplyStartLL(*this,Saved.Start.ToSharedRef());
    PausedDraft.Reset();
    Report(bStartRestored?TEXT("已继续上次草案"):TEXT("已继续上次草案，请重新标记试跑起点"));
}

void FLLSession::RestoreDraft()
{
    if (IsDraft() || !CanEditNow() || bPlaying || !DraftFiles.IsValidIndex(DraftIndex))return;
    if (Flow.Running() || bPressed || bConfirmTool || !Points.IsEmpty())
    {Report(TEXT("请先完成手势或停止搭建任务"));return;}
    const auto File=DraftFiles[DraftIndex];
    auto Saved=FLLRecords::Read(File);
    const TArray<TSharedPtr<FJsonValue>>* Items=nullptr;
    if(!Saved || !MatchesLL(Saved.ToSharedRef(),Level.Get()) || !Saved->TryGetArrayField(TEXT("blocks"),Items) ||
        Items->Num()>100000)
    {Report(TEXT("暂存不属于当前关卡或文件不完整，已保留原文件"));return;}
    FLLMcpQueue Check;
    Check.Load(Saved.ToSharedRef());
    if(Items->IsEmpty() && Check.Draft.IsEmpty()){Report(TEXT("空暂存没有可恢复的内容"));return;}
    FLLState State;
    FBox Bounds(ForceInit);
    for(auto& Row:*Items)
    {
        const TSharedPtr<FJsonObject>* Raw=nullptr;
        FLLItem Item;
        if(!Row || !Row->TryGetObject(Raw) || !FLLRecords::Decode(*Raw,Item) || Item.Shape.IsLandscape() || State.Contains(Item.Shape.Id))
        {Report(TEXT("暂存白盒参数无效，未更改关卡"));return;}
        Bounds+=LLFlow::Bounds(Item);
        State.Add(Item.Shape.Id,MoveTemp(Item));
    }
    FString Why;
    BeginDraft();
    if (!IsDraft())return;
    if((!State.IsEmpty() && !FLLCommands::Commit(DraftWorld.Get(),{},State,Why)) || !FLLCommands::Changes(State,Design()).IsEmpty())
    {DropDraft();Report(TEXT("草案读回校验失败，已保留原文件。")+Why);return;}
    const auto O=Saved.ToSharedRef();
    const bool bRestored=ApplyStartLL(*this,O);
    if(!FGuid::Parse(LLFlow::String(O,TEXT("chosen")),Chosen) || !State.Contains(Chosen))Chosen.Invalidate();
    if(Bounds.IsValid)FrameBounds(Bounds);
    ReadDraftNotes(O);
    Report(bRestored?TEXT("已取回草案，继续暂存会留一份新副本"):TEXT("已取回草案，请重新标记试跑起点"));
}

void FLLSession::AskDropDraft()
{
    if (!IsDraft() || Busy() || bPlaying) return;
    if (Flow.Running()) {Report(TEXT("请先停止本轮搭建任务"));return;}
    if (bDraftDirty && FPlatformTime::Seconds()>=DiscardDeadline)
    {
        DiscardDeadline=FPlatformTime::Seconds()+4.;
        Report(TEXT("修改尚未暂存，按 Ctrl+S 保留。4 秒内再点一次取消将放弃本次修改"));
        return;
    }
    DropDraft();
}
