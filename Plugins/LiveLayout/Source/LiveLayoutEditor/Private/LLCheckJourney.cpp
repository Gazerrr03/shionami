#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"

/** 一段连续操作验证空白草案、提案搭建、落位、真跳跃和一次场内编辑。 */
void FLLSession::CheckJourney()
{
    auto Fail=[&](FString Reason){TestExit(false,FString::Printf(TEXT("stage %d %s %s"),Stage,*Reason,*Notice));};
    auto Step=[&](int Next){Stage=Next;Timer=0.;QAFrames=0;};
    auto* P=Walker.Get();
    if(Stage==0)
    {
        if (Timer<.7f)return;
        BeginDraft();
        Preset(1);
        SetPage(ELLPage::Assistant);
        Agent.Input=TEXT("搭三个跳台，间距 1.4 米");
        return Step(1);
    }
    if (Stage==1)
    {
        if(Timer<.25)return;
        Agent.Request(*this);
        auto* Task=Agent.Viewed(*this);
        if(!Task || Task->Steps.Num()!=4 || !Design().IsEmpty())return Fail(TEXT("missing preview"));
        QABlock=Task->Steps[0].After.CreateConstIterator().Key();
        RunReport.Target=Task->Steps[1].After.CreateConstIterator().Key();
        Agent.Act(*this,TEXT("allow"));
        return Step(2);
    }
    if(Stage==2)
    {
        auto* Task=Agent.Viewed(*this);
        if(!Task || !Task->Final())return;
        if(!IsDraft() || Design().Num()!=4 || !Spawn.Equals({0,0,180},.1) || !FLLCommands::Snapshot(Level.Get()).IsEmpty())
            return Fail(TEXT("unexpected draft or start"));
        PositionDraft();
        DraftTarget=FVector(-550,0,BeforeDraftGround);
        bPositionChosen=true;
        CommitDraft();
        if(IsDraft() || Design().Num()!=4 || !Spawn.Equals({-550,0,Ground+180},.1))return Fail(TEXT("placement"));
        QAStart=Spawn;
        FHitResult Test;
        if (!Current()->LineTraceSingleByChannel(Test,Spawn+FVector(340,0,100),Spawn+FVector(340,0,-300),ECC_Pawn) ||
            FMath::Abs(Test.ImpactPoint.Z-Ground)>1.)return Fail(TEXT("no physical gap"));
        SetPage(ELLPage::Build);
        Chosen=FGuid();
        Action(EKeys::F,false);
        return Step(3);
    }
    if(Stage==3)
    {
        if(Timer<.45)return;
        Capture(TEXT("29-jump-course"));
        Action(EKeys::F6,false);
        if(!bPlaying)return Fail(TEXT("no play request"));
        return Step(5);
    }
    if(Stage==5)
    {
        if(!P || !P->GetCharacterMovement()->IsMovingOnGround())return;
        if(!P->HasALS())return Fail(TEXT("missing runner"));
        QARunner=P;
        QAReference=FLLCommands::Find(Current(),QABlock);
        if(!QAReference.IsValid())return Fail(TEXT("missing start block"));
        return Step(6);
    }
    if(Stage>=6 && Stage<=9 && (!P || P!=QARunner.Get() || !QAReference.IsValid()))return Fail(TEXT("pawn or start changed"));
    if(Stage==6)
    {
        bool Launch=P->GetActorLocation().X>QAStart.X+200.;
        P->Drive(1,0,Launch,false);
        if(Launch)return Step(7);
    }
    if(Stage==7)
    {
        if(!P->GetCharacterMovement()->IsMovingOnGround() || Timer<.45)
        {P->Drive(1,0,false,false);return;}
        P->Drive(0,0,false,false);
        if(RunReport.Successes!=1 || FMath::Abs(P->GetActorLocation().Z-QAStart.Z-90.)>6.)return Fail(TEXT("jump missed"));
        Capture(TEXT("30-jump-arrival"));
        FieldEdit();
        if(!bField)return Fail(TEXT("field edit"));
        Chosen=QABlock;
        Edit(TEXT("down"));
        if(Live[QABlock].Shape.Height!=155. || Base[QABlock].Shape.Height!=180.)return Fail(TEXT("height in PIE"));
        FieldEdit();
        return Step(8);
    }
    if(Stage==8)
    {
        if(Timer<.25f)return;
        RestartRun();
        return Step(9);
    }
    if(Stage==9)
    {
        if(Timer<.3f || !P->GetCharacterMovement()->IsMovingOnGround())return;
        if(!P->GetActorLocation().Equals(QAStart+FVector(0,0,65.),5.))return Fail(TEXT("retry did not follow edit"));
        GEditor->RequestEndPlayMap();
        return Step(10);
    }
    if(Stage==10)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if(!bPending || Design()[QABlock].Shape.Height!=180.)return Fail(TEXT("unapproved host change"));
        Review(false,true,false);
        if(bPending || Design()[QABlock].Shape.Height!=155.)return Fail(TEXT("accept"));
        Edit(TEXT("undo"));
        if(Design()[QABlock].Shape.Height!=180.)return Fail(TEXT("undo"));
        Edit(TEXT("redo"));
        if(Design()[QABlock].Shape.Height!=155.)return Fail(TEXT("redo"));
        TestExit(!bQABadImage,TEXT("draft -> 3 jumps preview -> 4 stable blocks -> host -> first 140cm jump -> field -25 -> retry -> review -> undo redo"));
    }
}
