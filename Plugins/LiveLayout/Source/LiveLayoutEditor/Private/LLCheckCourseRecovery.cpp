#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "InputKeyEventArgs.h"

/** 连续三个编辑器进程。保留两组未决改动，中途只采纳一组，最后回到同一处卡点并实走。 */
void FLLSession::CheckCourseRecovery()
{
    if(!bQA || !FApp::IsUnattended() || !Level.IsValid() || Timer<.18f || QAFrames<4)return;
    auto* Pawn=Walker.Get();
    auto Fail=[&](const FString& Why)
    {
        UE_LOG(LogTemp,Error,TEXT("LLQA FAIL [%s] stage=%d %s %s"),*Suite,Stage,*Why,*Notice);
        if(GEditor->PlayWorld)GEditor->RequestEndPlayMap();
        Stage=99;Timer=0.f;
    };
    auto Step=[&](int32 Next){Stage=Next;Timer=0.f;QAFrames=0;};
    auto Key=[&](FKey Code,bool bDown)
    {
        auto* PC=Pawn?Cast<APlayerController>(Pawn->GetController()):nullptr;
        if(PC && View.IsValid())PC->InputKey(FInputKeyEventArgs(View.Pin()->GetActiveViewport(),FInputDeviceId::CreateFromInternalId(0),
            Code,bDown?IE_Pressed:IE_Released,bDown?1.f:0.f,false,FPlatformTime::Cycles64()));
    };
    auto Blocked=[&]()
    {
        FHitResult Hit;
        return Current()->LineTraceSingleByChannel(Hit,{19900,-15700,2600},{20300,-15700,2600},
            ECC_Pawn,FCollisionQueryParams(SCENE_QUERY_STAT(LLReviewDoor),true,Pawn));
    };
    const bool bFirst=Suite==TEXT("CoursePause"),bSecond=Suite==TEXT("CourseResume");
    if(Stage==0)
    {
        if(!FLLCommands::Snapshot(Level.Get()).IsEmpty() || HostProblems.Has())return Fail(TEXT("host not empty"));
        QAPeak=Level->GetOutermost()->IsDirty()?1.:0.;
        if(bFirst)
        {
            OpenCourse();
            if(!Course.Active() || !SelectStop(26,true) || !Course.SelectedRoute() || !Course.SelectedRoute()->bThrough)
                return Fail(TEXT("select doorway"));
        }
    }
    const auto* GateId=Course.Names.FindKey(TEXT("折返门洞"));
    const auto* MidId=Course.Names.FindKey(TEXT("右环中台"));
    if(!GateId || !MidId || !Course.Active() || Course.Index!=26)
        return Fail(FString::Printf(TEXT("course missing draft=%d blocks=%d pending=%d notes=%d stops=%d"),
            IsDraft(),Design().Num(),bPending,Issues().Items.Num(),Course.Stops.Num()));
    const FGuid Gate=*GateId,Mid=*MidId;
    auto HasNotes=[&](bool bGuide=false)
    {
        const auto& List=Issues();
        return List.Items.Num()==2 && List.Index==1 && List.bShow && List.Has() &&
            !List.Items[0]->AsObject()->HasField(TEXT("block")) &&
            LLFlow::String(List.Current().ToSharedRef(),TEXT("block"))==Gate.ToString() &&
            Course.SelectedRoute() && Course.SelectedRoute()->Name==TEXT("中庭与高桥") && Course.bGuide==bGuide;
    };
    if(Stage==0)
    {
        if(!IsDraft() || !bSpawnMarked || !Spawn.Equals(FVector(19600,-15700,2500),.5) ||
            StartAnchor.Id!=Course.Active()->Support || !FMath::IsNearlyZero(SpawnLook.Yaw,.1))
            return Fail(TEXT("lost start"));
        if(bFirst)
        {
            Chosen=Gate;Edit(TEXT("door"));
            if(!Blocked())return Fail(TEXT("close gate"));
            StartPlay();Step(1);return;
        }
        const auto State=Design();
        const auto Changed=FLLCommands::Changes(Base,Live);
        if(!Journal.bRestored || !bPending || !Journal.Draft || State.Num()!=310 || !HasNotes() ||
            !Blocked() || !State.Contains(Mid) || !State.Contains(Gate) || State[Gate].Shape.bDoor ||
            !Changed.Contains(Gate) || !Live.Contains(Gate) || !Live[Gate].Shape.bDoor ||
            Changed.Num()!=(bSecond?2:1) || State[Mid].Shape.Height!=(bSecond?400.:425.))
            return Fail(TEXT("lost pending groups, route or notes"));
        UE_LOG(LogTemp,Display,TEXT("LLQA review recovered groups=%d mid=%.0f stop=27 notes=2 active=2 guide=0 route=1 gate=%s"),
            Changed.Num(),State[Mid].Shape.Height,*Gate.ToString());
        if(bSecond)
        {
            if(!Changed.Contains(Mid))return Fail(TEXT("missing middle platform"));
            if(!Journal.Group(Base,Live).Contains(Mid))ReviewStep(1);
            if(Journal.Group(Base,Live).Num()!=1 || !Journal.Group(Base,Live).Contains(Mid))return Fail(TEXT("cannot isolate group"));
            if(!ReviewDetail().Contains(TEXT("右环中台")) || !ReviewDetail().Contains(TEXT("高度 400 → 425 cm")) ||
                ReviewDetail().Contains(TEXT("卡点 02")))return Fail(TEXT("platform change not identified"));
            Step(14);return;
        }
        if(!ReviewDetail().Contains(TEXT("折返门洞")) || !ReviewDetail().Contains(TEXT("打开门洞")) ||
            !ReviewDetail().Contains(TEXT("卡点 02")))return Fail(TEXT("gate change not identified"));
        Capture(TEXT("88-review-wall"));
        UE_LOG(LogTemp,Display,TEXT("LLQA review describes doorway K02"));
        Accept(true);
        if(bPending || Blocked() || !HasNotes())return Fail(TEXT("door adoption"));
        Edit(TEXT("undo"));if(!Blocked() || Design()[Mid].Shape.Height!=425)return Fail(TEXT("separate undo"));
        Edit(TEXT("redo"));if(Blocked())return Fail(TEXT("redo gate"));
        FocusProblem(0);
        if(Chosen!=Gate || !FMath::IsNearlyEqual(Focus.X,20100.,1.))return Fail(TEXT("focus recovered hit"));
        Step(10);return;
    }
    if(Stage==1 || Stage==11)
    {
        if(!Pawn || !Pawn->GetCharacterMovement()->IsMovingOnGround())return;
        if(!Pawn->HasALS() || !FMath::IsNearlyEqual(Pawn->GetActorLocation().X,19600.,5.) || Blocked()!=bFirst)
            return Fail(TEXT("wrong play start or collision"));
        QARunner=Pawn;
        if(bFirst)Key(EKeys::K,true);
        else Key(EKeys::W,true);
        Step(bFirst?2:12);return;
    }
    if((Stage>=2 && Stage<=6) || Stage==12)
        if(!Pawn || Pawn!=QARunner.Get())return Fail(TEXT("lost runner"));
    if(Stage==2)
    {
        Key(EKeys::K,false);
        if(Issues().Items.Num()!=1 || Issues().Current()->HasField(TEXT("block")))return Fail(TEXT("feet note"));
        Key(EKeys::W,true);Step(3);return;
    }
    if(Stage==3)
    {
        if(Timer<2.25f)return;
        if(!Blocked() || !FMath::IsNearlyEqual(Pawn->GetActorLocation().X,20066.,5.) || Pawn->GetVelocity().Size2D()>5.)
            return Fail(TEXT("no physical wall"));
        Key(EKeys::W,false);Key(EKeys::K,true);Key(EKeys::N,true);
        Step(4);return;
    }
    if(Stage==4)
    {
        Key(EKeys::K,false);Key(EKeys::N,false);
        if(!HasNotes(true))return Fail(TEXT("K / N"));
        Key(EKeys::S,true);Step(5);return;
    }
    if(Stage==5)
    {
        if(Pawn->GetActorLocation().X>19850.)return;
        Key(EKeys::S,false);Key(EKeys::Tab,true);Step(6);return;
    }
    if(Stage==6)
    {
        Key(EKeys::Tab,false);
        if(!bField)return Fail(TEXT("field did not open"));
        FocusProblem(0);
        if(Chosen!=Gate)return Fail(TEXT("focus"));
        Edit(TEXT("door"));Chosen=Mid;Edit(TEXT("up"));
        if(Blocked() || !Live.Contains(Mid) || Live[Mid].Shape.Height!=425 || FLLCommands::Changes(Base,Live).Num()!=2)
            return Fail(TEXT("two separate edits"));
        FieldEdit();Step(7);return;
    }
    if(Stage==7)
    {
        if(Pawn!=QARunner.Get() || bField)return Fail(TEXT("return to runner"));
        Key(EKeys::M,true);Step(9);return;
    }
    if(Stage==9)
    {
        Key(EKeys::M,false);
        if(!HasNotes())return Fail(TEXT("after-edit guide switch"));
        // 再看一次现场写入的文件。结束试玩时的第二次保存不能掩盖中途退出会丢失的状态。
        auto Data=FLLRecords::Read(Journal.File);
        const TSharedPtr<FJsonObject>* Notes=nullptr;
        bool bGuide=true;
        const bool bWritten=Data && Data->TryGetObjectField(TEXT("draftNotes"),Notes) && Notes && *Notes &&
            (*Notes)->TryGetBoolField(TEXT("doubleLoopGuide"),bGuide) && !bGuide;
        UE_LOG(LogTemp,Display,TEXT("LLQA review live capture updated=%d"),bWritten);
        GEditor->RequestEndPlayMap();Step(8);return;
    }
    if(Stage==8)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if(!bPending || !Blocked() || !Journal.Draft || !FPaths::FileExists(Journal.File) ||
            !HasNotes() || !FLLCommands::Snapshot(Level.Get()).IsEmpty())return Fail(TEXT("premature write"));
        UE_LOG(LogTemp,Display,TEXT("LLQA review unprocessed groups=2 stop=27 notes=2 active=2 guide=0 route=1 gate=%s"),*Gate.ToString());
        return TestExit(true,TEXT("310 blocks / K feet and wall / M N / Tab door and +25 / paused before review"));
    }
    if(Stage==14)
    {
        Capture(TEXT("86-review"));
        UE_LOG(LogTemp,Display,TEXT("LLQA review describes middle +25 no related K"));
        Review(false,true,false);
        if(!bPending || !Blocked() || !HasNotes() || Design()[Mid].Shape.Height!=425 ||
            FLLCommands::Changes(Base,Live).Num()!=1)return Fail(TEXT("partial adoption"));
        return TestExit(!bQABadImage,TEXT("two notes / recovered route / accepted only +25 / wall pending"));
    }
    if(Stage==10)
    {
        Capture(TEXT("87-return-note"));
        StartPlay();Step(11);return;
    }
    if(Stage==12)
    {
        if(Pawn->GetActorLocation().X<20580.)return;
        Key(EKeys::W,false);
        UE_LOG(LogTemp,Display,TEXT("LLQA review replay cleared x=%.2f"),Pawn->GetActorLocation().X);
        GEditor->RequestEndPlayMap();Step(13);return;
    }
    if(Stage==13)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if(bPending || !HasNotes() || Blocked())return Fail(TEXT("lost notes or door after replay"));
        DropDraft();
        if(IsDraft() || Course.Active() || Issues().Has() || !FLLCommands::Snapshot(Level.Get()).IsEmpty() ||
            Level->GetOutermost()->IsDirty()!=(QAPeak>.5))return Fail(TEXT("host contaminated"));
        return TestExit(!bQABadImage,TEXT("second recovery / wall only / undo redo / focus K / F6 through gate / clean host"));
    }
}
