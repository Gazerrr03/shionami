#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/Paths.h"

/** 从 Slate 打开、F6、角色控制器和真实碰撞收集实走结果。长线不允许重置、暂停或改变时间倍率。 */
void FLLSession::CheckCourse()
{
    using namespace LLFlow;
    auto& Q=CourseQA;
    auto* P=Walker.Get();
    const bool bLong=Suite==TEXT("Course");
    auto Step=[&](int Next){Stage=Next;Timer=0.f;QAFrames=0;};
    auto Record=[&](const FString& Outcome)
    {
        auto Result=Data();
        Result->SetStringField(TEXT("suite"),Suite);
        Result->SetStringField(TEXT("outcome"),Outcome);
        Result->SetNumberField(TEXT("blocks"),QABaseline.Num());
        Result->SetNumberField(TEXT("stops"),Course.Stops.Num());
        Result->SetNumberField(TEXT("worldSeconds"),Q.Elapsed);
        Result->SetNumberField(TEXT("activeSeconds"),Q.MoveTime);
        Result->SetNumberField(TEXT("wallSeconds"),Q.StartWall?FPlatformTime::Seconds()-Q.StartWall:0.);
        Result->SetNumberField(TEXT("horizontalM"),Q.Length*.01);
        Result->SetNumberField(TEXT("peakCmPerSec"),Q.Peak);
        Result->SetNumberField(TEXT("jumps"),Q.Jumps);
        Result->SetNumberField(TEXT("climbs"),Q.Climbs);
        Result->SetNumberField(TEXT("drops"),Q.Drops);
        Result->SetNumberField(TEXT("clearanceCm"),Q.Headroom);
        Result->SetArrayField(TEXT("visits"),Q.Visits);
        Result->SetArrayField(TEXT("samples"),Q.Trace);
        return FLLRecords::Write(FPaths::ProjectLogDir()/(Suite+TEXT("-trace.json")),Result);
    };
    auto Fail=[&](const FString& Why)
    {
        const auto Info=FString::Printf(TEXT("%s stage=%d path=%d point=%d at=%s state=%s msg=%s"),
            *Why,Stage,Q.Run,Q.Point,P?*P->GetActorLocation().ToString():TEXT("-"),P?*P->GetTraversalState():TEXT("-"),*Notice);
        Record(Info);
        UE_LOG(LogTemp,Error,TEXT("LLQA FAIL [%s] %s"),*Suite,*Info);
        Capture(TEXT("course-failure"));
        if(GEditor->PlayWorld)GEditor->RequestEndPlayMap();
        Step(99);
    };
    if(Stage==5)
    {
        if(!P || !P->GetCharacterMovement()->IsMovingOnGround() || !P->GetController())return;
        if(!P->HasALS() || !P->GetActorLocation().Equals(Q.Routes[Q.Run].Origin+FVector(0,0,90),8.) || !Live.Num())return Fail(TEXT("spawn or ALS"));
        QARunner=P;
        Q.Last=P->GetActorLocation();
        Q.PreviousTime=Current()->GetTimeSeconds();
        if(!Q.Run)Q.StartWall=FPlatformTime::Seconds();
        UE_LOG(LogTemp,Display,TEXT("LLQA course start count=%d run=%.0f sprint=%.0f"),Live.Num(),RunConfig.RunSpeed,RunConfig.SprintSpeed);
        Step(6);
        return;
    }
    if(Stage==6)
    {
        if(!P || P!=QARunner.Get() || !P->GetController() || bField || !Current() || !Q.Routes.IsValidIndex(Q.Run))
            return Fail(TEXT("lost runner or world"));
        const auto& Path=Q.Routes[Q.Run];
        if(!Course.bGuide || Course.RouteLabel.IsEmpty() || Course.Direction.IsEmpty())return Fail(TEXT("route HUD offline"));
        if(!Path.Points.IsValidIndex(Q.Point))return Fail(TEXT("invalid waypoint"));
        const auto& Goal=Path.Points[Q.Point];
        auto* Move=P->GetCharacterMovement();
        const auto Pos=P->GetActorLocation();
        const auto Dist=FVector::Dist2D(Pos,Goal.Target);
        // 角色的目标和 HUD 各自计算。接近后允许预告下一段，回头弯和桥面上下层不能串路。
        if(!Course.SelectedRoute() || Course.SelectedRoute()->Name!=Path.Name ||
           (Course.GuidePoint!=Q.Point && !(Course.GuidePoint==Q.Point+1 && Dist<160.)))
            return Fail(FString::Printf(TEXT("guide mismatch expected %d hint %d dist %.1f"),Q.Point,Course.GuidePoint,Dist));
        const auto Now=double(Current()->GetTimeSeconds());
        const double Dt=Now-Q.PreviousTime;
        if(Dt<=0.)return;
        Q.PreviousTime=Now;
        const double Moved=FVector::Dist2D(Pos,Q.Last);
        if(Moved>Dt*1100.+85. || FMath::Abs(Pos.Z-Q.Last.Z)>Dt*1950.+90.)return Fail(TEXT("discontinuous movement"));
        Q.Elapsed+=Dt;Q.Length+=Moved;
        if(FVector::Dist(Pos,Q.Last)>.01)Q.MoveTime+=FMath::Min(Dt,.1);
        Q.Peak=FMath::Max(Q.Peak,Move->Velocity.Size2D());
        Q.Last=Pos;
        if(Move->IsFalling())++Q.AirFrames;
        if(P->IsHanging())++Q.HangFrames;
        if(Q.Elapsed-Q.LastSample>=.24)
        {
            Q.LastSample=Q.Elapsed;
            auto Sample=Vec(Pos);
            Sample->SetNumberField(TEXT("t"),Q.Elapsed);
            Sample->SetNumberField(TEXT("path"),Q.Run);
            Sample->SetNumberField(TEXT("point"),Q.Point);
            Sample->SetNumberField(TEXT("hint"),Course.GuidePoint);
            Sample->SetStringField(TEXT("state"),P->GetTraversalState());
            Q.Trace.Add(MakeShared<FJsonValueObject>(Sample));
        }
        if(Dist<Q.Best-3.){Q.Idle=0.;Q.Best=Dist;}else Q.Idle+=Dt;
        if(Q.Idle>3.5 || Timer>48.)return Fail(TEXT("blocked or missed target ")+Goal.Target.ToString());
        const bool Grounded=Move->IsMovingOnGround();
        const bool bJump=Goal.Action==TEXT("jump"),bClimb=Goal.Action==TEXT("climb"),bDrop=Goal.Action==TEXT("drop");
        const FVector Dir=(Goal.Target-Pos).GetSafeNormal2D();
        const double Yaw=Dir.Rotation().Yaw;
        P->GetController()->SetControlRotation(FRotator(-12,Yaw,0));
        if(bLong && Q.Point==18 && Q.AirFrames==12)Capture(TEXT("69-main-leap"));
        if(bLong && Q.Point==44 && Timer>.35 && !Q.bRecorded){Capture(TEXT("70-door"));Q.bRecorded=true;}
        if(!bLong && Q.Run==1 && Q.Point==2 && Q.HangFrames==8)Capture(TEXT("62-grip"));
        if(!bLong && Q.Run==2 && Q.Point==2 && Q.AirFrames==12)Capture(TEXT("63-leap"));
        if(!bLong && Q.Run==2 && Q.Point==6 && !Q.bRecorded && Pos.X>=10100.)
        {
            FHitResult Ceiling;
            if(!Current()->LineTraceSingleByChannel(Ceiling,Pos,Pos+FVector(0,0,950),ECC_Visibility,
                FCollisionQueryParams(SCENE_QUERY_STAT(LLCourseRoof),true,P)))return Fail(TEXT("no underpass ceiling"));
            Q.Headroom=Ceiling.ImpactPoint.Z-Goal.Target.Z;Q.bRecorded=true;
            Capture(TEXT("64-tunnel"));
            if(Q.Headroom<285. || Q.Headroom>325.)return Fail(TEXT("bridge clearance"));
        }
        if(Dist<53. && Grounded && FMath::Abs(Pos.Z-Goal.Target.Z-90.)<22.)
        {
            if(bJump && (!Q.bPressed || Q.AirFrames<2 || Q.HangFrames))return Fail(TEXT("gap not cleared by jump"));
            if(bClimb && !Q.HangFrames)return Fail(TEXT("expected actual hang"));
            if(bDrop && Q.AirFrames<2)return Fail(TEXT("expected actual descent"));
            if(bJump)++Q.Jumps;
            if(bClimb)++Q.Climbs;
            if(bDrop)++Q.Drops;
            auto Event=Vec(Pos);
            Event->SetStringField(TEXT("path"),Path.Name);
            Event->SetNumberField(TEXT("point"),Q.Point);
            Event->SetStringField(TEXT("action"),Goal.Action);
            Event->SetNumberField(TEXT("seconds"),Q.Elapsed);
            Event->SetNumberField(TEXT("active"),Q.MoveTime);
            Event->SetNumberField(TEXT("distanceM"),Q.Length*.01);
            Event->SetNumberField(TEXT("air"),Q.AirFrames);
            Event->SetNumberField(TEXT("hang"),Q.HangFrames);
            Q.Visits.Add(MakeShared<FJsonValueObject>(Event));
            UE_LOG(LogTemp,Display,TEXT("LLQA course hit path=%d point=%d/%d action=%s t=%.2f active=%.2f m=%.1f speed=%.1f air=%d hang=%d pos=%s"),
                 Q.Run,Q.Point+1,Path.Points.Num(),*Goal.Action,Q.Elapsed,Q.MoveTime,Q.Length*.01,Move->Velocity.Size2D(),Q.AirFrames,Q.HangFrames,*Pos.ToString());
            Q.HangFrames=Q.AirFrames=0;Q.bPressed=false;Q.Best=1.e8;Q.Idle=0.;
            Timer=0.;
            if(++Q.Point<Path.Points.Num())return;
            if(!Course.Direction.Contains(TEXT("已到达")))return Fail(TEXT("guide missed destination"));
            P->Drive(0,0,false,false);
            if(Q.Run+1<Q.Routes.Num())
            {
                if(Q.Routes[Q.Run+1].Stop.IsEmpty()){Step(7);return;}
                Capture(TEXT("71-low-return"));
                GEditor->RequestEndPlayMap();
                Step(9);return;
            }
            if(bLong && (Q.Run!=0 || Q.MoveTime<275. || Q.MoveTime>325. || Q.Length<100000. || Q.Peak<370. || Q.Peak>415. || Q.MoveTime>FPlatformTime::Seconds()-Q.StartWall+2.))
                return Fail(TEXT("continuous run length/time proof"));
            if(!bLong && (Q.Run!=4 || Q.Headroom<285. || Q.Visits.Num()!=63 || Q.Drops!=4))return Fail(TEXT("missing branch coverage"));
            if(bLong && (FMath::Abs(Course.Meters-Q.Length*.01)>1. || FMath::Abs(Course.Time-Q.MoveTime)>2. ||
                         !Course.Direction.Contains(TEXT("已到达"))))
                return Fail(TEXT("timing, distance or arrival HUD mismatch ")+Course.RouteLabel+TEXT(" ")+Course.Direction);
            if(!Record(TEXT("pass")))return Fail(TEXT("trace write failed"));
            Capture(bLong?TEXT("65-arrival"):TEXT("66-return"));
            GEditor->RequestEndPlayMap();
            Step(8);return;
        }
        const bool bLaunch=bJump && !Q.bPressed && Grounded && Dist<=Goal.Edge+65.;
        if(bJump && Course.bJumpNow && (!Grounded || Dist>Goal.Edge+135.))
            return Fail(TEXT("jump hint before approach or in air"));
        if(bLaunch)
        {
            if(!Course.bJumpNow)return Fail(TEXT("missing takeoff prompt ")+Course.Direction);
            UE_LOG(LogTemp,Display,TEXT("LLQA jump cue path=%d point=%d left=%.2f"),Q.Run,Q.Point+1,Dist-Goal.Edge);
            Q.bPressed=true;
        }
        P->Drive(1,0,bLaunch,false);
        return;
    }
    if(Stage==7)
    {
        if(!P || Timer<.32 || P->IsTraversalBusy())return;
        RestartRun();
        if(!Course.UseRoute(Q.Routes[Q.Run+1].Name))return Fail(TEXT("branch selection"));
        if(!P->GetActorLocation().Equals(FVector(0,0,94),6.))return Fail(TEXT("branch reset failed"));
        Q.Last=P->GetActorLocation();
        Q.PreviousTime=Current()->GetTimeSeconds();
        ++Q.Run;Q.Point=0;Q.LastSample=-1.;Step(6);return;
    }
    if(Stage==9)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        ++Q.Run;Q.Point=0;Q.LastSample=-1.;
        const auto At=Course.Stops.IndexOfByPredicate([&](const auto& Stop){return Stop.Name==Q.Routes[Q.Run].Stop;});
        if(bPending || At==INDEX_NONE || !SelectStop(At-Course.Index,true))return Fail(TEXT("return route marker"));
        if(!Course.SelectedRoute() || Course.SelectedRoute()->Name!=Q.Routes[Q.Run].Name)return Fail(TEXT("drop route at start"));
        StartPlay();
        Step(5);return;
    }
    if(Stage==8)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if(!IsDraft() || bPending || !FLLCommands::Changes(QABaseline,Design()).IsEmpty() ||
           !FLLCommands::Snapshot(Level.Get()).IsEmpty() || bQABadImage)return Fail(TEXT("host changed or capture failed"));
        DropDraft();
        TestExit(true,FString::Printf(TEXT("ALS routes=%d hits=%d length=%.2fm moving=%.2fs jumps=%d climbs=%d drops=%d"),
            Q.Routes.Num(),Q.Visits.Num(),Q.Length*.01,Q.MoveTime,Q.Jumps,Q.Climbs,Q.Drops));
        return;
    }
    return Fail(TEXT("unknown course stage"));
}
