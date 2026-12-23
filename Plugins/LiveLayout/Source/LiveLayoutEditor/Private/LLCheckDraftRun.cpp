#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"

/** 从临时草案直接进入 PIE，退出后重启编辑器恢复并采纳。整个过程不把任何临时件落到宿主。 */
void FLLSession::CheckDraftRun()
{
    if(!bQA || !FApp::IsUnattended() || Timer<.45f || QAFrames<5)return;
    auto* Host=Level.Get();
    auto Fail=[&](FString Issue){TestExit(false,FString::Printf(TEXT("draft stage=%d %s %s"),Stage,*Issue,*Notice));};
    auto Step=[&](int Next){Stage=Next;Timer=0;QAFrames=0;};
    auto* P=Walker.Get();
    if(!Host || !FLLCommands::Snapshot(Host).IsEmpty())return Fail(TEXT("host changed"));
    if(Suite==TEXT("DraftRecover"))
    {
        if(Stage==0)
        {
            if(!bPending || !IsDraft() || !Journal.bRestored || !Journal.Draft || !bSpawnMarked || !Spawn.Equals(FVector(-650,0,0),.1))
                return Fail(TEXT("session did not restore as draft"));
            const auto ChangedIds=FLLCommands::Changes(Base,Live);
            if(ChangedIds.Num()!=1 || !Design().Contains(ChangedIds[0]) || Design().Num()<6)return Fail(TEXT("missing draft body"));
            QABlock=ChangedIds[0];
            QAPeak=Host->GetOutermost()->IsDirty()?1.:0.;
            QABaseline=Design();
            Capture(TEXT("33-draft-review"));
            Accept(true);
            if(bPending || !IsDraft() || Design()[QABlock].Shape.Height!=205)return Fail(TEXT("adoption"));
            Edit(TEXT("undo"));
            if(!FLLCommands::Changes(Design(),QABaseline).IsEmpty())return Fail(TEXT("draft undo"));
            Edit(TEXT("redo"));
            if(Design()[QABlock].Shape.Height!=205)return Fail(TEXT("draft redo"));
            StartPlay();Step(5);return;
        }
        if(Stage==5)
        {
            if(!P || !P->GetCharacterMovement()->IsMovingOnGround())return;
            if(!Live.Contains(QABlock) || Live[QABlock].Shape.Height!=205)return Fail(TEXT("trial after acceptance"));
            GEditor->RequestEndPlayMap();Step(6);return;
        }
        if(Stage==6)
        {
            if(GEditor->PlayWorld || bPlaying)return;
            if(!IsDraft() || bPending)return Fail(TEXT("clean quit"));
            DropDraft();
            if(Host->GetOutermost()->IsDirty()!=(QAPeak>.5) || !Design().IsEmpty())return Fail(TEXT("host modified"));
            return TestExit(!bQABadImage,TEXT("recovered entire draft / adopted into draft / undo-redo / second F6 / discarded without touching host"));
        }
        return;
    }
    if(Stage==0)
    {
        QAPeak=Host->GetOutermost()->IsDirty()?1.:0.;
        BeginDraft();Sample();
        if(!IsDraft() || !Selected() || !bSpawnMarked)return Fail(TEXT("sample"));
        QABlock=Chosen;QABaseline=Design();Action(EKeys::F6,false);Step(5);return;
    }
    if(Stage==5)
    {
        if(!P || !P->GetCharacterMovement()->IsMovingOnGround())return;
        if(!IsDraft() || Current()==DraftWorld.Get() || Current()!=GEditor->PlayWorld || !P->HasALS() ||
            UWorld::RemovePIEPrefix(Current()->GetOutermost()->GetName())!=TEXT("/Engine/Maps/Entry") ||
            !FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("isolated trial"));
        for(TActorIterator<AActor> It(Current());It;++It)
            if(It->GetClass()->GetName()==TEXT("BP_NewMapLayoutExecutor_C"))return Fail(TEXT("executor entered draft"));
        QARunner=P;
        Capture(TEXT("31-draft-play"));FieldEdit();Step(6);return;
    }
    if(Stage==6)
    {
        if(!bField || P!=QARunner.Get())return Fail(TEXT("field"));
        Chosen=QABlock;Edit(TEXT("up"));
        if(Live[QABlock].Shape.Height!=205 || !Journal.Draft || !FPaths::FileExists(Journal.File) ||
            !FLLCommands::Changes(QABaseline,FLLCommands::Snapshot(DraftWorld.Get())).IsEmpty())return Fail(TEXT("edits escaped PIE"));
        Edit(TEXT("undo"));
        if(Live[QABlock].Shape.Height!=180 || !FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("live undo"));
        Edit(TEXT("redo"));
        if(Live[QABlock].Shape.Height!=205 || !Journal.Draft || !FPaths::FileExists(Journal.File))return Fail(TEXT("live redo"));
        Step(7);return;
    }
    if(Stage==7)
    {
        Capture(TEXT("32-draft-field"));FieldEdit();Step(8);return;
    }
    if(Stage==8)
    {
        if(bField || P!=QARunner.Get())return Fail(TEXT("lost player"));
        GEditor->RequestEndPlayMap();Step(9);return;
    }
    if(Stage==9)
    {
        if(GEditor->PlayWorld || bPlaying)return;
        if(!IsDraft() || !bPending || !FLLCommands::Changes(Design(),QABaseline).IsEmpty() ||
            Host->GetOutermost()->IsDirty()!=(QAPeak>.5))return Fail(TEXT("premature adoption"));
        return TestExit(!bQABadImage,TEXT("empty draft / F6 into engine Entry / real ALS / Tab +25 / live undo-redo / same pawn / durable unplaced draft"));
    }
}
