#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "GameFramework/Controller.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/SpringArmComponent.h"
#include "Misc/ConfigCacheIni.h"

/** 同一块台沿依次验证四个预设、局内切换与个人偏好重开，不移动测试障碍。 */
void FLLSession::CheckProfile()
{
    auto* P=Walker.Get();
    const auto Next=[this](int NextStage)
    {
        UE_LOG(LogTemp,Display,TEXT("LLQA profile step=%d version=%s time=%.2f"),Stage,*EffectiveRun().Version(),Timer);
        Stage=NextStage; Timer=0.f; QAFrames=0;
    };
    const auto Fail=[this,P](const TCHAR* Why)
    {
        if(GEditor->PlayWorld)GEditor->RequestEndPlayMap();
        TestExit(false,FString::Printf(TEXT("step=%d %s %s %s"),Stage,Why,P?*P->GetTraversalState():TEXT(""),*Notice));
    };
    if(Suite==TEXT("Prefs"))
    {
        if (Timer<.7) return;
        auto Expected=FLLProfile::Preset(3);
        Expected.bOuter=false;Expected.JumpSpeed=483;
        if (RunConfig.Version()!=Expected.Version() || Lens.Distance!=390 || !Lens.bLeft || Lens.Fov!=77)
            return Fail(TEXT("load last run after restart"));
        const bool Dirty=Level->GetOutermost()->IsDirty();
        Preset(0);
        SavePreset(true);
        if (RunConfig.Version()!=Expected.Version() || !Lens.bLeft) return Fail(TEXT("personal restore"));
        Preset(3); Lens=FLLCamera(); ApplySettings(true);
        if (RunConfig.PresetIndex()!=3 || Lens.bLeft || Lens.Distance!=305 || Dirty!=Level->GetOutermost()->IsDirty())
            return Fail(TEXT("defaults / dirty"));
        return TestExit(true,TEXT("persisted settings / restore one preset / reset / clean map"));
    }
    if (Stage>0 && Stage<22 && Stage!=5 && (!P || !P->GetController() || P->GetWorld()!=GEditor->PlayWorld))
        return Fail(TEXT("lost player"));
    const bool OnGround=P && P->GetCharacterMovement()->IsMovingOnGround();
    const FVector At=P?P->GetActorLocation():FVector::ZeroVector;
    switch(Stage)
    {
    case 0:
    {
        if (Timer<1) return;
        TSet<FString> Versions;
        for(int32 I=0;I<4;++I)Versions.Add(FLLProfile::Preset(I).Version());
        if(Versions.Num()!=4 || FLLProfile::Preset(2).Effective().bHang) return Fail(TEXT("invalid presets"));
        Sample(); QABlock=Chosen;
        Preset(0);
        SetPage(ELLPage::Play);
        Next(23);break;
    }
    case 23:
        if (Timer<.8) return;
        Capture(TEXT("15-settings"));
        StartPlay();Next(5);break;
    case 5:
        if (!OnGround || !P || !P->GetController() || P->IsConfigPending()) return;
        if (!P->HasALS() || P->ActiveProfile().bJump || P->ActiveProfile().bRun || P->StartRoll()) return Fail(TEXT("walk mask"));
        QAStart=At;
        P->Drive(1,0,true,false);
        Next(1);break;
    case 1:
        if (P->IsTraversalBusy() || At.Z>QAStart.Z+6. || P->GetVelocity().Size2D()>151.) return Fail(TEXT("walking only"));
        P->Drive(1,0,false,false);
        if (At.X<-191.) return;
        Preset(1);
        P->Drive(0,0,true,false);
        Next(2);break;
    case 2:
        if (P->IsHanging() || P->IsMantling()) return Fail(TEXT("grab with climb disabled"));
        if (At.Z<QAStart.Z+38) return;
        QAPeak=At.Z;
        SetMode(1);
        if(!P->IsConfigPending() || !P->ActiveProfile().bJump || RunConfig.bJump) return Fail(TEXT("jump queue"));
        Next(3);break;
    case 3:
        QAPeak=FMath::Max(QAPeak,At.Z);
        P->Drive(1,0,false,false);
        if(!OnGround || P->IsConfigPending()) return;
        if(P->ActiveProfile().bJump || QAPeak<QAStart.Z+83. || At.Z>QAStart.Z+5.) return Fail(TEXT("jump trajectory"));
        Preset(2);
        Next(4);break;
    case 4:
        P->Drive(1,0,true,false);
        if(P->IsHanging() || !P->IsMantling() && P->IsTraversalBusy()) return Fail(TEXT("ground mantle must be independent"));
        if(!P->IsMantling())return;
        Next(6);break;
    case 6:
        if (!OnGround || P->IsTraversalBusy()) return;
        if (At.Z<QAStart.Z+173.) return Fail(TEXT("wall only failed"));
        RestartRun(); Preset(3);Next(7);break;
    case 7:
        P->Drive(1,0,false,false);
        if(!P->IsHanging())return;
        SetMode(2);
        if(!P->IsConfigPending() || !P->IsHanging())return Fail(TEXT("hang abort"));
        QASide=At.Y;
        Next(8);break;
    case 8:
        P->Drive(0,1,false,false);
        if(!P->IsHanging() || FMath::Abs(At.Y-QASide)>1.)return Fail(TEXT("pending shimmy"));
        if(Timer<.35)return;
        SetMode(2);
        SetMode(10);
        if (!P->IsConfigPending() || !RunConfig.bOuter || RunConfig.Effective().bOuter) return Fail(TEXT("child preference"));
        SetMode(10);
        Next(9);break;
    case 9:
        P->Drive(0,1,false,false);
        if(At.Y<QASide+70.)return;
        SetMode(10); QASide=At.Y;
        Next(10);break;
    case 10:
        P->Drive(0,1,false,false);
        if(Timer<.25)return;
        if(FMath::Abs(At.Y-QASide)>15.)return Fail(TEXT("shimmy did not stop"));
        SetMode(10);Next(11);break;
    case 11:
        P->Drive(0,1,false,false);
        if(P->GetTraversalState()!=TEXT("Turning"))return;
        SetMode(2);
        Next(12);break;
    case 12:
        if(!P->IsConfigPending() || !P->IsTraversalBusy())return Fail(TEXT("turn cancelled"));
        if(!P->IsHanging())return;
        if(At.Y<310.)return Fail(TEXT("turn incomplete"));
        P->Drive(0,0,false,true);
        Next(13);break;
    case 13:
        if(!OnGround || P->IsConfigPending())return;
        if(P->ActiveProfile().bClimb)return Fail(TEXT("climb still enabled"));
        Preset(3);
        RestartRun();Next(14);break;
    case 14:
        if(!OnGround || Timer<.35)return;
        P->ToggleCrouch();Next(15);break;
    case 15:
        if(Timer<.35)return;
        if(!P->bIsCrouched)return Fail(TEXT("crouch"));
        P->ToggleCrouch();Next(16);break;
    case 16:
        if(Timer<.25 || P->bIsCrouched)return;
        if(!P->StartRoll())return Fail(TEXT("roll input"));
        Next(17);break;
    case 17:
        if (Timer<1. || !OnGround || P->IsRolling())return;
        if (At.X<QAStart.X+125.)return Fail(TEXT("roll movement"));
        MarkStart();
        if (FVector::Dist2D(At,Spawn)>1.)return Fail(TEXT("marker"));
        Lens.Distance=390;Lens.Fov=77;
        FlipCamera(true);
        QAStart=At; QASide=P->GetController()->GetControlRotation().Yaw;
        Next(18);break;
    case 18:
    {
        if(Timer<.5)return;
        auto* Arm=P->FindComponentByClass<USpringArmComponent>();
        if(!Arm || Arm->TargetArmLength!=390 || Arm->SocketOffset.Y>=0.) return Fail(TEXT("left shoulder"));
        FieldEdit();
        if(!bField)return Fail(TEXT("free camera"));
        Navigate({94,45},true,1.);
        Next(19);break;
    }
    case 19:
        if(Timer<.4)return;
        Capture(TEXT("16-field-settings"));
        FieldEdit();
        if(bField || !P->ActiveCamera().bLeft || P->ActiveCamera().Distance!=390 || FVector::Dist(At,QAStart)>3. ||
            FMath::Abs(P->GetController()->GetControlRotation().Yaw-QASide)>1.)return Fail(TEXT("restore camera"));
        RunConfig.bOuter=false;RunConfig.JumpSpeed=483;
        ApplySettings(); SavePreset(false);
        GEditor->RequestEndPlayMap();Next(22);break;
    case 22:
        if (GEditor->PlayWorld || bPlaying) return;
        if (bPending || bQABadImage) return Fail(TEXT("preferences entered scene"));
        TestExit(true,TEXT("ALS / four presets / airborne toggle / shimmy / corner toggle / safe drop / crouch / roll / mark / shoulder / free camera / saved preset"));
        break;
    }
}
