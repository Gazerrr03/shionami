#include "LLSession.h"
#include "LLRecords.h"
#include "Editor.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"

/** 同一局的 160、600、160 厘米三次试跳，验证改距只更新目标碰撞。 */
void FLLSession::CheckRoute()
{
    auto* P=Walker.Get();
    auto Next=[this](int32 Step){Stage=Step;QAFrames=0;Timer=0;};
    auto Fail=[this,P](FString Why)
    {
        if (GEditor->PlayWorld) GEditor->RequestEndPlayMap();
        TestExit(false,FString::Printf(TEXT("stage=%d %s at=%s %s"),Stage,*Why,P?*P->GetActorLocation().ToString():TEXT(""),*Notice));
    };
    const auto Floor=Ground+200.;
    if (Stage==0)
    {
        if(Timer<1.)return;
        auto First=Box({0,0,Ground},700,500,200), End=Box({830,0,Ground},640,500,200);
        QABlock=First.Shape.Id; RunReport.Target=End.Shape.Id;
        if(!Change({{QABlock,First},{End.Shape.Id,End}},End.Shape.Id))return Fail(TEXT("prepare route"));
        Preset(1); Spawn={-150,0,Floor};
        auto Preflight=FLLRunReport::Check(Current(),EffectiveRun(),{275,0,Floor},{585,0,Floor},TEXT("jump"));
        if (!Preflight->GetBoolField(TEXT("feasible")) || Preflight->GetBoolField(TEXT("measured")) ||
            FLLRunReport::Check(Current(),FLLProfile::Preset(0),{275,0,Floor},{585,0,Floor},TEXT("jump"))->GetBoolField(TEXT("feasible")))
            return Fail(Preflight->GetStringField(TEXT("reason")));
        StartPlay();Next(5);return;
    }
    if(Stage==5)
    {
        if(!P || !P->GetController() || !P->GetCharacterMovement()->IsMovingOnGround())return;
        QARunner=P;
        QAReference=FLLCommands::Find(Current(),QABlock);
        QABaseline=Live;
        auto Adjusted=Live;
        Adjusted[RunReport.Target].Pose.AddToTranslation(FVector(0,10,0));
        if(!Change(MoveTemp(Adjusted),RunReport.Target))return Fail(TEXT("initial move"));
        Next(1);return;
    }
    if(Stage==4)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if (bPending) Accept(false);
        auto File=FLLRecords::Read(RunReport.File);
        if (!File || File->GetArrayField(TEXT("attempts")).Num()!=3 || File->GetArrayField(TEXT("samples")).Num()<18)
            return Fail(TEXT("persisted run report"));
        return TestExit(true,TEXT("same PIE and pawn / stable platform / 160 passed / 600 missed / 160 passed / stood-on undo blocked / telemetry persisted"));
    }
    if(!P || P!=QARunner.Get() || !QAReference.IsValid() || FLLCommands::Find(Current(),QABlock)!=QAReference.Get())
        return Fail(TEXT("identity changed"));
    auto At=P->GetActorLocation();
    const bool Grounded=P->GetCharacterMovement()->IsMovingOnGround();
    if(Stage==1)
    {
        if(!Grounded)return;
        if(At.X<275.) {P->Drive(1,0,false,false);return;}
        QAStart=At;
        P->Drive(1,0,true,false);
        Next(2);return;
    }
    if(Stage==2)
    {
        if(!Grounded || Timer<.38) {P->Drive(1,0,false,false);return;}
        const int32 Expected=QACorner+1;
        UE_LOG(LogTemp,Display,TEXT("LLQA jump #%d start=%s landed=%s result=%s"),Expected,*QAStart.ToString(),*At.ToString(),*RunReport.LastMessage);
        if (RunReport.Completed!=Expected || RunReport.Successes!=(Expected==3?2:1) ||
            ((QACorner!=1)!=(At.Z>Floor+70)))return Fail(TEXT("unexpected jump record"));
        if (QACorner==0)
        {
            const auto Before=Live;
            Edit(TEXT("undo"));
            if (!FLLCommands::Changes(Before,Live).IsEmpty() || History.IsEmpty())return Fail(TEXT("standing support undo"));
        }
        if (QACorner==2)
        {
            if(!RunReport.IsCurrent(FLLRecords::SceneVersion(Live),EffectiveRun(),P->RunnerLabel()))return Fail(TEXT("current run version"));
            FlipCamera(true);
            if(!RunReport.IsCurrent(FLLRecords::SceneVersion(Live),EffectiveRun(),P->RunnerLabel()))return Fail(TEXT("camera invalidated result"));
            Preset(0);
            if(RunReport.IsCurrent(FLLRecords::SceneVersion(Live),EffectiveRun(),P->RunnerLabel()))return Fail(TEXT("abilities did not invalidate"));
            GEditor->RequestEndPlayMap();Next(4);return;
        }
        RestartRun();Next(3);return;
    }
    if(Stage==3)
    {
        if(!Grounded || Timer<.25)return;
        ++QACorner;
        if(QACorner==1)Edit(TEXT("undo"));
        if (QACorner==1 && !FLLCommands::Changes(QABaseline,Live).IsEmpty())return Fail(TEXT("support undo after leaving"));
        auto Revised=QABaseline;
        if(QACorner==1) Revised[RunReport.Target].Pose.AddToTranslation({440,0,0});
        if(!Change(MoveTemp(Revised),RunReport.Target))return Fail(TEXT("shift target"));
        FHitResult Hit;
        if (!Current()->LineTraceSingleByChannel(Hit,FVector(585,0,Floor+80),FVector(585,0,Ground-20),ECC_Pawn) ||
            ((Hit.GetActor()==FLLCommands::Find(Current(),RunReport.Target))!=(QACorner==2)))return Fail(TEXT("stale collision"));
        Next(1);
    }
}
