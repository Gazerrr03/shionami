#include "LLSession.h"
#include "Editor.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "InputKeyEventArgs.h"

/** 右环实测。过早起跳、慢走、移开落台都不应出现起跳按键。撤销后听从提示跳过。 */
void FLLSession::CheckTakeoff()
{
    auto* P=Walker.Get();
    auto& Q=CourseQA;
    auto Step=[this](int To){Stage=To;Timer=0.f;QAFrames=0;};
    auto Fail=[&](const TCHAR* Why)
    {
        UE_LOG(LogTemp,Error,TEXT("LLQA FAIL [CourseTools] takeoff stage=%d %s at=%s hint=%s"),Stage,Why,
               P?*P->GetActorLocation().ToString():TEXT("-"),*Course.Direction);
        Capture(TEXT("course-failure"));
        if(GEditor->PlayWorld)GEditor->RequestEndPlayMap();
        Step(99);
    };
    if(Stage==68)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if(bPending || !IsDraft() || !FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("unreviewed cue changes"));
        DropDraft();
        if(!Design().IsEmpty() || Course.Active())return Fail(TEXT("takeoff host changed"));
        TestExit(!bQABadImage,TEXT("course stops / alias / support / extrusion / split / sculpt / block / Tab subtract / physical pass / review / undo redo / stash restore / isolation / controller input / early, slow and displaced target / live jump cue"));
        return;
    }
    if(Stage==52)
    {
        if(!P || !P->GetController() || !P->GetCharacterMovement()->IsMovingOnGround())return;
        const auto* Target=Course.Names.FindKey(TEXT("右环中台"));
        if(!Target || !Live.Contains(*Target) || !P->HasALS() || !Course.SelectedRoute() ||
           Course.SelectedRoute()->Name!=TEXT("右环与下穿"))return Fail(TEXT("right gap start"));
        Q.Edited=*Target;
        QARunner=P;
    }
    auto* PC=P?Cast<APlayerController>(P->GetController()):nullptr;
    if(!PC || QARunner.Get()!=P || !View.IsValid() || Timer>9.f)return Fail(TEXT("runner or timeout"));
    auto Key=[&](FKey Code,bool bDown)
    {
        PC->InputKey(FInputKeyEventArgs(View.Pin()->GetActiveViewport(),FInputDeviceId::CreateFromInternalId(0),
            Code,bDown?IE_Pressed:IE_Released,bDown?1.f:0.f,false,FPlatformTime::Cycles64()));
    };
    const auto X=P->GetActorLocation().X;
    const auto Speed=P->GetVelocity().Size2D();
    const bool Grounded=P->GetCharacterMovement()->IsMovingOnGround();
    if(Stage==52 || Stage==56 || Stage==59 || Stage==63)
    {
        if(Timer<.4)return;
        Key(EKeys::T,false);
        if(!Grounded || bField || !P->GetActorLocation().Equals(FVector(2250,3050,440),7.) ||
            Course.bJumpNow || !Course.Direction.Contains(TEXT("助跑")))return Fail(TEXT("stationary advice or restart"));
        if(Stage==56)Key(EKeys::LeftAlt,true);
        Key(EKeys::W,true);Step(Stage+1);return;
    }
    if(Stage==53)
    {
        if(Course.bJumpNow)return Fail(TEXT("too early"));
        if(X<2375.)return;
        if(!Grounded || Speed<368. || !Course.Direction.Contains(TEXT("保持助跑")))return Fail(TEXT("early approach"));
        UE_LOG(LogTemp,Display,TEXT("LLQA cue early x=%.2f speed=%.2f"),X,Speed);
        Capture(TEXT("77-approach"));
        Q.bPressed=true;Q.AirFrames=0;Key(EKeys::SpaceBar,true);Step(54);return;
    }
    if(Stage==54 || Stage==65)
    {
        if(Q.bPressed && Timer>.12f){Q.bPressed=false;Key(EKeys::SpaceBar,false);}
        if(!Grounded)++Q.AirFrames;
        if(P->IsHanging())return Fail(TEXT("jump caught ledge instead of landing"));
        if(!Grounded && Course.bJumpNow)return Fail(TEXT("false prompt in flight"));
        if(!Grounded || Q.AirFrames<3)return;
        Key(EKeys::W,false);
        if(Stage==54)
        {
            if(X<2600. || X>=2800.)return Fail(TEXT("premature jump should land before lip"));
            UE_LOG(LogTemp,Display,TEXT("LLQA cue early returned x=%.2f"),X);
            Step(55);return;
        }
        if(X<=2955. || X>3350.)return Fail(TEXT("cue missed roof"));
        UE_LOG(LogTemp,Display,TEXT("LLQA cue same actor landed x=%.2f"),X);
        Step(66);return;
    }
    if(Stage==55)
    {
        if(Timer<.45f)return;
        if(!Grounded || X>=2800.)return Fail(TEXT("early stop"));
        Key(EKeys::T,true);Step(56);return;
    }
    if(Stage==57 || Stage==60)
    {
        if(!Grounded || Course.bJumpNow)return Fail(TEXT("slow walk or absent platform"));
        if(X<2710.)return;
        const bool Slow=Stage==57;
        if(Slow ? (Speed>160. || !Course.Direction.Contains(TEXT("助跑不足"))) :
                  (Speed<365. || !Course.Direction.Contains(TEXT("落点未确认"))))
            return Fail(TEXT("incorrect reason for withheld jump"));
        UE_LOG(LogTemp,Display,TEXT("LLQA cue withheld %s x=%.2f speed=%.2f"),Slow?TEXT("walk"):TEXT("shift"),X,Speed);
        if(!Slow)Capture(TEXT("78-missing"));
        Key(EKeys::W,false);Key(EKeys::LeftAlt,false);
        Step(Stage+1);return;
    }
    if(Stage==58 || Stage==61)
    {
        if(Timer<.45f)return;
        if(!Grounded || X>=2800. || Speed>2.)return Fail(TEXT("approach stop"));
        FieldEdit();
        if(!bField)return Fail(TEXT("field edit"));
        if(Stage==58)
        {
            auto Shifted=Live;
            Shifted[Q.Edited].Pose.AddToTranslation(FVector(0,1500,0));
            if(!Change(MoveTemp(Shifted),Q.Edited) || FLLCommands::Changes(Base,Live).Num()!=1)
                return Fail(TEXT("displace platform"));
        }
        else
        {
            Edit(TEXT("undo"));
            if(!FLLCommands::Changes(Base,Live).IsEmpty())return Fail(TEXT("restore platform"));
        }
        FieldEdit();
        if(bField)return Fail(TEXT("return to player"));
        Key(EKeys::T,true);Step(Stage==58?59:63);return;
    }
    if(Stage==64)
    {
        if(!Grounded || X>=2785.)return Fail(TEXT("no restored cue"));
        if(!Course.bJumpNow)return;
        if(X<2685. || X>2740. || Speed<365. || !Course.Direction.Contains(TEXT("现在起跳")))
            return Fail(TEXT("launch timing"));
        UE_LOG(LogTemp,Display,TEXT("LLQA cue ready x=%.2f speed=%.2f"),X,Speed);
        Step(67);return;
    }
    if(Stage==67)
    {
        // 让实际 HUD 绘制一帧再截图。按键仍通过同一 PlayerController 发送。
        if(!Course.bJumpNow || !Grounded || X>2770.)return Fail(TEXT("cue vanished"));
        Capture(TEXT("79-jump-now"));
        Q.bPressed=true;Q.AirFrames=0;Key(EKeys::SpaceBar,true);Step(65);return;
    }
    if(Stage==66)
    {
        if(Timer<.4f)return;
        if(!Grounded || X>=3500. || !FLLCommands::Changes(Base,Live).IsEmpty())return Fail(TEXT("cue final geometry"));
        GEditor->RequestEndPlayMap();Step(68);return;
    }
    return Fail(TEXT("unknown takeoff stage"));
}
