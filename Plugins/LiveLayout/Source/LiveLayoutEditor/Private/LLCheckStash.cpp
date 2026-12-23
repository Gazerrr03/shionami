#include "LLSession.h"
#include "Engine/World.h"
#include "InputCoreTypes.h"
#include "Misc/FileHelper.h"
#include "UObject/Package.h"

/** 两次真实启动验证本机暂存，整个过程不保存或污染宿主地图。 */
void FLLSession::CheckStash()
{
    if (Timer<1. || !Level.IsValid())return;
    auto Fail=[this](FString S){TestExit(false,S+TEXT(" / ")+Notice);};
    auto* W=Level.Get();
    const bool Dirty=W->GetOutermost()->IsDirty();
    if (IsDraft() || bPending || !Design().IsEmpty()) return Fail(TEXT("not a clean host"));
    if(Suite==TEXT("Stash"))
    {
        if(DraftFiles.Num())return Fail(TEXT("reused storage namespace"));
        BeginDraft();
        auto A=Box(FVector(30.,40.,10.),560.,350.,155.);
        A.Pose.SetRotation(FRotator(0.,35.,0.).Quaternion());
        auto B=Box(FVector(700.,0.,0.),300.,480.,42.,true);
        auto C=Box(FVector(100.,650.,0.),800.,640.,100.);
        C.Shape.Cells=8;C.Shape.Elevation.SetNumZeroed(81);C.Shape.Elevation[40]=60.;
        for (auto Item:{A,B,C}) QABaseline.Add(Item.Shape.Id,Item);
        if (!Change(QABaseline,A.Shape.Id))return Fail(TEXT("stage blocks"));
        Spawn={30.,40.,165.};SpawnLook=FRotator(-12.,52.,0.);bSpawnMarked=true;AnchorStart(Selected());
        AskDropDraft();
        if(!IsDraft() || DiscardDeadline<=0.)return Fail(TEXT("unconfirmed discard"));
        Action(EKeys::S,true);
        if (bDraftDirty || DraftFiles.Num()!=1 || !FPaths::FileExists(StashFile))return Fail(TEXT("ctrl+s"));
        Edit(TEXT("up")); Action(EKeys::S,true);
        if (bDraftDirty || DraftFiles.Num()!=1 || FMath::Abs(Spawn.Z-190.)>.01)return Fail(TEXT("replace personal slot"));
        Capture(TEXT("41-stash"));
        DropDraft();
        if(IsDraft() || W->GetOutermost()->IsDirty()!=Dirty || !Design().IsEmpty())return Fail(TEXT("stash touched map"));
        TestExit(!bQABadImage,TEXT("Ctrl+S / protected discard / update one snapshot / no host changes"));
        return;
    }
    if (DraftFiles.Num()!=1 || DraftListLabel().IsEmpty())return Fail(TEXT("snapshot not indexed"));
    const auto PreviousFile=DraftFiles[0];
    const auto Previous=FLLRecords::Read(PreviousFile);
    if(!Previous)return Fail(TEXT("checkpoint read"));
    TArray<uint8> OriginalText,AfterCopy;
    if(!FFileHelper::LoadFileToArray(OriginalText,*PreviousFile))return Fail(TEXT("stash bytes"));
    RestoreDraft();
    if(!IsDraft() || Design().Num()!=3 || !Selected() || Selected()->Shape.Id!=StartAnchor.Id || !bSpawnMarked ||
        !Spawn.Equals({30.,40.,190.},.01) || FMath::Abs(SpawnLook.Yaw-52.)>.001) return Fail(TEXT("start restore"));
    FHitResult Hit;
    if(!Current()->LineTraceSingleByChannel(Hit,{100.,650.,400.},{100.,650.,-100.},ECC_Pawn) ||
        FMath::Abs(Hit.ImpactPoint.Z-160.)>.05)return Fail(TEXT("terrain collision restore"));
    auto S=Design();
    S[Chosen].Pose.AddToTranslation({300.,0.,10.});
    S[Chosen].Pose.SetRotation(FRotator(0.,55.,0.).Quaternion());
    if(!Change(S,Chosen))return Fail(TEXT("edit restored draft"));
    FollowStart(Current());
    if (!Spawn.Equals({330.,40.,200.},.01) || FMath::Abs(SpawnLook.Yaw-72.)>.001)return Fail(TEXT("lost relative heading"));
    Action(EKeys::S,true);
    auto Old=FLLRecords::Read(PreviousFile);
    if(DraftFiles.Num()!=2 || StashFile==PreviousFile || !Old ||
        !FFileHelper::LoadFileToArray(AfterCopy,*PreviousFile) || OriginalText!=AfterCopy)return Fail(TEXT("overwrote original"));
    DropDraft();
    if (IsDraft() || W->GetOutermost()->IsDirty()!=Dirty || !Design().IsEmpty())return Fail(TEXT("restore touched map"));
    TestExit(true,TEXT("reopen / 3 shapes / terrain height / position + yaw / independent copy / host clean"));
}
