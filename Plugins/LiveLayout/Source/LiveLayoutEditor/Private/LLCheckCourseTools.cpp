#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "InputKeyEventArgs.h"

namespace
{
    // 专门测试采样逻辑。该组人工构造的数据不写入实走报告。
    bool HasCriticalSamplesLL()
    {
        TArray<TSharedPtr<FJsonValue>> Synthetic;
        for(int32 I=0;I<7000;++I)
        {
            auto Point=LLFlow::Data();
            Point->SetNumberField(TEXT("at"),I);
            Point->SetStringField(TEXT("pose"),I>=1001 && I<=1011?TEXT("Hanging"):TEXT("Grounded"));
            Point->SetBoolField(TEXT("startSegment"),I==0 || I==3001);
            Synthetic.Add(MakeShared<FJsonValueObject>(Point));
        }
        if(FLLRunReport::ReduceTrail(Synthetic)<3000)return false;
        for(int32 Id:{0,1000,1001,1011,1012,3000,3001,6999})
            if(!Synthetic.ContainsByPredicate([Id](const auto& E){return E->AsObject()->GetNumberField(TEXT("at"))==Id;}))return false;
        return true;
    }
}

/** 同一座长线草案测试真实的卡墙、现场开孔、原角色恢复、采纳、撤销与暂存读回。 */
void FLLSession::CheckCourseTools()
{
    if(Stage>=52){CheckTakeoff();return;}
    auto& Q=CourseQA;
    auto* Pawn=Walker.Get();
    const auto FindName=[this](FString Name)
    {
        const auto* Match=Course.Names.FindKey(Name);
        return Match?*Match:FGuid();
    };
    auto Step=[this](int32 Next){Stage=Next;Timer=0.f;QAFrames=0;};
    auto Fail=[&](const FString& Why)
    {
        UE_LOG(LogTemp,Error,TEXT("LLQA FAIL [%s] stage=%d %s %s at=%s"),*Suite,Stage,*Why,*Notice,
            Pawn?*Pawn->GetActorLocation().ToString():TEXT("-"));
        Capture(TEXT("course-failure"));
        if(GEditor->PlayWorld)GEditor->RequestEndPlayMap();
        Step(99);
    };
    auto Solid=[&](FVector A,FVector B,FHitResult& Hit)
    {
        return Current()->LineTraceSingleByChannel(Hit,A,B,ECC_Pawn,FCollisionQueryParams(SCENE_QUERY_STAT(LLDoorQA),true,Pawn));
    };
    auto DoorBlocked=[&]
    {
        FHitResult Hit;
        return Solid({19900,-15700,2600},{20300,-15700,2600},Hit);
    };
    auto UndoExact=[this]
    {
        Edit(TEXT("undo"));
        return FLLCommands::Changes(Design(),QABaseline).IsEmpty();
    };
    const FGuid Gate=Q.Edited;
    if(Stage==20)
    {
        if(!HasCriticalSamplesLL())return Fail(TEXT("7000 samples lost transition"));
        for(int32 I=0;I<Course.Stops.Num();++I)
            if(!SelectStop(1,true) || Course.Active()->Support!=StartAnchor.Id)return Fail(TEXT("invalid stop ")+Course.Active()->Name);
        if(Course.Index!=0 || !Spawn.IsNearlyZero(1.))return Fail(TEXT("stop wrap"));
        const auto Id=Course.Active()->Support;
        Grid=25.;Chosen=Id;
        Edit(TEXT("up"));Edit(TEXT("lift"));FollowStart(Current());
        if(!Spawn.Equals(FVector(0,0,50),.5))return Fail(TEXT("anchor on extrusion/lift"));
        Edit(TEXT("undo"));if(!UndoExact())return Fail(TEXT("lift undo"));
        Edit(TEXT("delete"));
        if(SelectStop(0,true) || !UndoExact() || !SelectStop(0,true))return Fail(TEXT("missing stop not protected"));
        Q.Edited=FindName(TEXT("折返门洞"));
        if(!Q.Edited.IsValid() || DoorBlocked())return Fail(TEXT("initial doorway collision"));
        UE_LOG(LogTemp,Display,TEXT("LLQA course all %d anchors / extrude + lift + remove + undo / 7000 samples OK"),Course.Stops.Num());
        Step(21);return;
    }
    if(Stage==21)
    {
        const auto TargetId=FindName(TEXT("桥底沿边"));
        if(!TargetId.IsValid())return Fail(TEXT("missing split wall"));
        auto Data=Design();
        auto A=Data[TargetId],B=A;
        FString Why;
        if(!Data[TargetId].Shape.Slice(FVector::ZeroVector,FVector(1,0,.15),A.Shape,B.Shape,Why))return Fail(TEXT("cut ")+Why);
        if(A.Shape.Id!=TargetId || B.Shape.Id==TargetId)return Fail(TEXT("cut identifiers"));
        Data[TargetId]=A;Data.Add(B.Shape.Id,B);
        if(!Change(MoveTemp(Data),A.Shape.Id) || Design().Num()!=QABaseline.Num()+1 || !UndoExact())return Fail(TEXT("split commit/undo"));
        const auto Earth=FindName(TEXT("上庭地形"));
        if(!Earth.IsValid())return Fail(TEXT("terrain selection"));
        Data=Design();
        const FVector At=Data[Earth].Pose.GetLocation()+FVector(0,0,300.);
        auto SurfaceZ=[&]
        {
            FHitResult Hit;
            return Solid(At+FVector(0,0,300),At-FVector(0,0,300),Hit)?Hit.ImpactPoint.Z:-1.;
        };
        const auto Z=SurfaceZ();
        if(Z<1000. || !FLLModel::Sculpt(Data,At,310.,45.,ELLBrush::Raise,0.,Why,Earth) || !Change(MoveTemp(Data),Earth) ||
            !FMath::IsNearlyEqual(SurfaceZ(),Z+45.,1.) || !UndoExact() || !FMath::IsNearlyEqual(SurfaceZ(),Z,1.))
            return Fail(TEXT("terrain collision / undo ")+Why);
        UE_LOG(LogTemp,Display,TEXT("LLQA course stable diagonal cut + undo / 45 cm terrain hit change + undo"));
        const auto Slot=Course.Stops.IndexOfByPredicate([](const auto& Stop){return Stop.Name==TEXT("折返门洞");});
        if(Slot==INDEX_NONE || !SelectStop(Slot,true))return Fail(TEXT("doorway checkpoint"));
        Chosen=Gate;
        Edit(TEXT("door"));
        if(Design()[Gate].Shape.bDoor || !DoorBlocked())return Fail(TEXT("failed to close aperture"));
        StashDraft();
        if(bDraftDirty || StashFile.IsEmpty())return Fail(TEXT("course save"));
        DropDraft();RestoreDraft();
        if(!Course.Active() || Course.Index!=Slot || !DoorBlocked() || !Spawn.Equals(FVector(19600,-15700,2500),.5))
            return Fail(TEXT("restore gate and marker"));
        if(!SelectStop(0,false))return Fail(TEXT("frame gate"));
        Step(22);return;
    }
    if(Stage==22)
    {
        if(Timer<.5)return;
        StartPlay();
        if(!bPlaying)return Fail(TEXT("PIE"));
        Step(23);return;
    }
    if(Stage==23)
    {
        if(!Pawn || !Pawn->GetCharacterMovement()->IsMovingOnGround())return;
        if(!Pawn->HasALS() || !DoorBlocked())return Fail(TEXT("closed wall in play"));
        QARunner=Pawn;
        Step(24);return;
    }
    auto Key=[this,Pawn](FKey Code,bool bDown)
    {
        auto* PC=Pawn?Cast<APlayerController>(Pawn->GetController()):nullptr;
        if(PC && View.IsValid())PC->InputKey(FInputKeyEventArgs(View.Pin()->GetActiveViewport(),FInputDeviceId::CreateFromInternalId(0),
            Code,bDown?IE_Pressed:IE_Released,bDown?1.f:0.f,false,FPlatformTime::Cycles64()));
    };
    if(((Stage>=24 && Stage<=28) || (Stage>=32 && Stage<=37)) && (!Pawn || Pawn!=QARunner.Get() || !Pawn->GetController()))return Fail(TEXT("same physical pawn lost"));
    if(Stage==24)
    {
        Pawn->Drive(1,0,false,false);
        if(Timer<2.25)return;
        const auto Here=Pawn->GetActorLocation();
        if(!FMath::IsNearlyEqual(Here.X,20066.,6.) || Pawn->GetVelocity().Size2D()>5. || !DoorBlocked())
            return Fail(TEXT("expected real block"));
        UE_LOG(LogTemp,Display,TEXT("LLQA course intentional block x=%.2f speed=%.2f"),Here.X,Pawn->GetVelocity().Size2D());
        Key(EKeys::K,true);Key(EKeys::M,true);
        Step(32);return;
    }
    if(Stage==32)
    {
        if(Timer<.2)return;
        Key(EKeys::K,false);Key(EKeys::M,false);
        if(Course.bGuide || Issues().Items.Num()!=1 || !Issues().Has() || LLFlow::String(Issues().Current().ToSharedRef(),TEXT("block"))!=Gate.ToString() ||
            !RunReport.Report->HasField(TEXT("problems")))return Fail(TEXT("problem record did not bind wall"));
        Capture(TEXT("67-blocked"));
        Step(33);return;
    }
    if(Stage==33)
    {
        if(Timer<.12)return;
        Q.Length=Course.Meters;
        if(!Course.SelectedRoute() || !Course.SelectedRoute()->bThrough)return Fail(TEXT("door guide"));
        Key(EKeys::M,true);Step(34);return;
    }
    if(Stage==34)
    {
        if(Timer<.12)return;
        Key(EKeys::M,false);
        if(!Course.bGuide)return Fail(TEXT("M restore route guide"));
        Key(EKeys::N,true);Step(37);return;
    }
    if(Stage==37)
    {
        if(Timer<.12)return;
        Key(EKeys::N,false);
        if(!Course.bGuide || !Course.SelectedRoute() || Course.SelectedRoute()->Name!=TEXT("中庭与高桥") ||
            Q.Length<3. || Course.Meters<Q.Length || !FMath::IsNearlyEqual(Pawn->GetActorLocation().X,20066.,6.))
            return Fail(TEXT("N route switch, M restore or runner reset"));
        UE_LOG(LogTemp,Display,TEXT("LLQA course switched path without moving pawn or resetting meters %.2f"),Course.Meters);
        Step(25);return;
    }
    if(Stage==25)
    {
        if(Pawn->GetActorLocation().X>19850.){Pawn->Drive(-1,0,false,false);return;}
        Pawn->Drive(0,0,false,false);
        if(Pawn->GetVelocity().Size2D()>2.)return;
        Key(EKeys::Tab,true);Step(35);return;
    }
    if(Stage==35)
    {
        if(Timer<.15)return;
        Key(EKeys::Tab,false);
        if(!bField)return Fail(TEXT("Tab did not open field"));
        Chosen=FindName(TEXT("折返窄厅"));
        const auto Before=History.Num();
        Edit(TEXT("up"));
        if(History.Num()!=Before || !FLLCommands::Changes(Live,Base).IsEmpty())return Fail(TEXT("modified pawn support"));
        Step(11);return;
    }
    if(Stage==36)
    {
        if(!bField || Chosen!=Gate || !FMath::IsNearlyEqual(Focus.X,20100.,1.))return Fail(TEXT("problem focus"));
        UE_LOG(LogTemp,Display,TEXT("LLQA course problem id=%s typed hit=%s"),*Chosen.ToString(),*Focus.ToString());
        auto Changed=Live;
        const auto Cutter=Box(FVector(20130.,-15700.,2480.),150.,235.,310.);
        FString Why;
        if(!FLLModel::Combine(Changed[Gate],Cutter,ELLSolid::Remove,Why) || !Change(MoveTemp(Changed),Gate) || DoorBlocked())
            return Fail(TEXT("carved hole blocked ")+Why);
        Edit(TEXT("undo"));if(!DoorBlocked())return Fail(TEXT("hole undo"));
        Edit(TEXT("redo"));if(DoorBlocked())return Fail(TEXT("hole redo"));
        FHitResult Hit;
        if(!Solid({19900,-15500,2600},{20300,-15500,2600},Hit))return Fail(TEXT("missing adjacent wall"));
        Desk.Left=FLLWorkspace::EDock::Tools;
        if(!Selected())return Fail(TEXT("lost gate selection"));
        FrameBounds(Selected()->GetComponentsBoundingBox());
        Step(26);return;
    }
    if(Stage==26)
    {
        if(Timer<.45)return;
        Capture(TEXT("68-aperture"));
        FieldEdit();
        if(bField || DoorBlocked())return Fail(TEXT("field did not return"));
        Step(27);return;
    }
    if(Stage==27)
    {
        Pawn->Drive(1,0,false,false);
        if(Timer>5.)return Fail(TEXT("runner did not clear hole"));
        if(Pawn->GetActorLocation().X<20580.)return;
        Pawn->Drive(0,0,false,false);
        UE_LOG(LogTemp,Display,TEXT("LLQA course carved 235x290 same actor cleared x=%.2f"),Pawn->GetActorLocation().X);
        Step(28);return;
    }
    if(Stage==28)
    {
        if(Timer<.35)return;
        GEditor->RequestEndPlayMap();Step(29);return;
    }
    if(Stage==29)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if(!IsDraft() || !bPending || !DoorBlocked())return Fail(TEXT("field applied before approval"));
        const FString Detail=ReviewDetail();
        if(!Detail.Contains(TEXT("折返门洞")) || !Detail.Contains(TEXT("卡点 01")) || !Detail.Contains(TEXT("实体挖空")) ||
            !Detail.Contains(TEXT("1 次运算")) || Detail.Contains(TEXT("打开门洞")))
            return Fail(TEXT("carved aperture not identified in review"));
        UE_LOG(LogTemp,Display,TEXT("LLQA course aperture review identifies boolean and K01"));
        Review(false,true,false);
        if(bPending || DoorBlocked() || Design()[Gate].Shape.Modifiers.Num()!=1)return Fail(TEXT("approval"));
        Edit(TEXT("undo"));
        if(!DoorBlocked())return Fail(TEXT("review undo"));
        Edit(TEXT("redo"));
        if(DoorBlocked())return Fail(TEXT("review redo"));
        StashDraft();DropDraft();RestoreDraft();
        if(!IsDraft() || !Course.Active() || !Course.SelectedRoute() || Course.SelectedRoute()->Name!=TEXT("中庭与高桥") ||
           !Issues().Has() || DoorBlocked() || Design()[Gate].Shape.Modifiers.Num()!=1)
            return Fail(TEXT("carved gate restore"));
        DropDraft();
        if(!Design().IsEmpty() || Course.Active() || Issues().Has() || IsDraft())return Fail(TEXT("host scope"));
        // 回到原始左环，在同一角色上测能力开关。全程只使用游戏控制器输入。
        OpenCourse();
        if(!Course.SelectedRoute() || bDraftDirty || !SelectStop(2,true) ||
           Course.SelectedRoute()->Name!=TEXT("左环与近路") || Issues().Has())return Fail(TEXT("select left ledge"));
        Preset(3);Q.HangFrames=0;Q.AirFrames=0;
        StartPlay();Step(40);return;
    }
    if(Stage==40)
    {
        if(!Pawn || !Pawn->GetController() || !Pawn->GetCharacterMovement()->IsMovingOnGround())return;
        if(!Pawn->HasALS() || !Pawn->ActiveProfile().bClimb || !Pawn->ActiveProfile().bJump || !Pawn->GetActorLocation().Equals(FVector(1400,-2500,90),8.))
            return Fail(TEXT("left ledge start"));
        QARunner=Pawn;Key(EKeys::Three,true);Step(41);return;
    }
    if(Stage==51)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if(bPending || !IsDraft() || Issues().Items.Num()!=2 || !FLLCommands::Changes(QABaseline,Design()).IsEmpty())
            return Fail(TEXT("ability test changed the course"));
        DropDraft();
        if(!Design().IsEmpty() || Issues().Has())return Fail(TEXT("notes escaped from course"));
        OpenCourse();
        if(!IsDraft() || !SelectStop(4,true))return Fail(TEXT("right gap marker"));
        Preset(3);StartPlay();Step(52);
        return;
    }
    if(Stage<41 || Stage>50 || !Pawn || Pawn!=QARunner.Get() || !Pawn->GetController() || bField || Timer>14.)
        return Fail(TEXT("controller test stopped or lost pawn"));
    const FVector Pos=Pawn->GetActorLocation();
    const auto bOnGround=Pawn->GetCharacterMovement()->IsMovingOnGround();
    if(Stage==41)
    {
        if(Timer<.22)return;
        Key(EKeys::Three,false);
        if(Pawn->ActiveProfile().bClimb || !Course.Direction.Contains(TEXT("攀爬已关")))return Fail(TEXT("climb prompt"));
        Key(EKeys::W,true);Step(42);return;
    }
    if(Stage==42)
    {
        if(Timer<2.5)return;
        if(!bOnGround || !Pos.Equals(FVector(1966,-2500,90),5.) || !Course.Direction.Contains(TEXT("攀爬已关")))
            return Fail(TEXT("disabled climb bypass"));
        Capture(TEXT("74-no-climb"));
        UE_LOG(LogTemp,Display,TEXT("LLQA course climb disabled blocked x=%.2f"),Pos.X);
        Key(EKeys::K,true);Step(43);return;
    }
    if(Stage==43)
    {
        if(Timer<.18)return;
        Key(EKeys::K,false);
        if(!Issues().Has() || LLFlow::String(Issues().Current().ToSharedRef(),TEXT("name"))!=TEXT("左环首攀"))
            return Fail(TEXT("disabled climb issue recorded wrong wall"));
        Q.bPressed=true;Key(EKeys::Three,true);Step(44);return;
    }
    if(Stage==44)
    {
        if(Timer>.14 && Q.bPressed){Q.bPressed=false;Key(EKeys::Three,false);}
        if(Pawn->IsHanging())++Q.HangFrames;
        if(Pos.X<3930.)return;
        if(!bOnGround || Q.HangFrames<2 || !Pawn->ActiveProfile().bClimb || !FMath::IsNearlyEqual(Pos.Z,440.,4.))
            return Fail(TEXT("ability reactivation did not climb"));
        Key(EKeys::W,false);Key(EKeys::Two,true);Step(45);return;
    }
    if(Stage==45)
    {
        if(Timer<.45)return;
        Key(EKeys::Two,false);
        if(!bOnGround || Pawn->ActiveProfile().bJump || !Course.Direction.Contains(TEXT("跳跃已关")))return Fail(TEXT("jump prompt"));
        Capture(TEXT("75-no-jump"));
        Key(EKeys::SpaceBar,true);Key(EKeys::K,true);Step(46);return;
    }
    if(Stage==46)
    {
        if(!bOnGround || Pawn->IsTraversalBusy() || FMath::Abs(Pos.Z-440.)>4.)return Fail(TEXT("disabled jump bypass"));
        if(Timer<.35)return;
        Key(EKeys::SpaceBar,false);Key(EKeys::K,false);
        if(Issues().Items.Num()!=2 || !Issues().Has() || Issues().Current()->HasField(TEXT("block")))
            return Fail(TEXT("fallback problem at feet"));
        UE_LOG(LogTemp,Display,TEXT("LLQA course jump disabled grounded x=%.2f z=%.2f"),Pos.X,Pos.Z);
        Key(EKeys::Two,true);Step(47);return;
    }
    if(Stage==47)
    {
        if(Timer<.17)return;
        Key(EKeys::Two,false);
        if(!Pawn->ActiveProfile().bJump || Course.bJumpNow || !Course.Direction.Contains(TEXT("助跑")))return Fail(TEXT("jump not restored"));
        Key(EKeys::W,true);Step(48);return;
    }
    if(Stage==48)
    {
        if(Pos.X<4325.)return;
        if(Pos.X>4395. || !bOnGround || !Course.bJumpNow)return Fail(TEXT("jump takeoff"));
        Q.bPressed=true;Key(EKeys::SpaceBar,true);Step(49);return;
    }
    if(Stage==49)
    {
        if(Timer>.12 && Q.bPressed){Q.bPressed=false;Key(EKeys::SpaceBar,false);}
        if(Pawn->GetCharacterMovement()->IsFalling())++Q.AirFrames;
        if(Pawn->IsHanging())return Fail(TEXT("air catch instead of jump"));
        if(Pos.X<4880.)return;
        if(!bOnGround || Q.AirFrames<3 || !FMath::IsNearlyEqual(Pos.Z,440.,4.))return Fail(TEXT("jump did not land"));
        Key(EKeys::W,false);Step(50);return;
    }
    if(Stage==50)
    {
        if(Timer<.35)return;
        if(!bOnGround || Pos.X>5400. || !Pawn->ActiveProfile().bJump || !Pawn->ActiveProfile().bClimb)
            return Fail(TEXT("unstable landing"));
        UE_LOG(LogTemp,Display,TEXT("LLQA course same pawn toggled 3 and 2 / hang=%d air=%d / landed x=%.2f"),Q.HangFrames,Q.AirFrames,Pos.X);
        Capture(TEXT("76-restored"));
        GEditor->RequestEndPlayMap();Step(51);return;
    }
}
