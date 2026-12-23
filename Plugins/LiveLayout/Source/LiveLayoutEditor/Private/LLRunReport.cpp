#include "LLRunReport.h"
#include "LLRecords.h"
#include "LLPlayCharacter.h"
#include "Components/CapsuleComponent.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Engine/World.h"
#include "JsonObjectConverter.h"

namespace
{
    TArray<TSharedPtr<FJsonValue>> LocateLL(FVector P)
    {
        return {MakeShared<FJsonValueNumber>(P.X),MakeShared<FJsonValueNumber>(P.Y),MakeShared<FJsonValueNumber>(P.Z)};
    }
    FString LLId(FGuid Guid) { return Guid.IsValid()?Guid.ToString():FString(); }
}

void FLLRunReport::Open(UWorld* Editor,const FLLState& Initial)
{
    const auto OldTarget=Target;
    *this=FLLRunReport();
    Target=OldTarget;
    Geometry=FLLRecords::SceneVersion(Initial);
    Id=FGuid::NewGuid().ToString();
    File=FLLRecords::Directory(Editor)/TEXT("latest-run.json");
    Report=MakeShared<FJsonObject>();
    Report->SetStringField(TEXT("session"),Id);
    Report->SetStringField(TEXT("map"),Editor->GetOutermost()->GetName());
    Report->SetStringField(TEXT("started"),FDateTime::UtcNow().ToIso8601());
    Report->SetStringField(TEXT("units"),TEXT("cm"));
    Report->SetBoolField(TEXT("measured"),false);
}

void FLLRunReport::Load(UWorld* Editor)
{
    *this=FLLRunReport();
    File=FLLRecords::Directory(Editor)/TEXT("latest-run.json");
    Report=FLLRecords::Read(File);
    if(!Report)return;
    Report->TryGetStringField(TEXT("session"),Id);
    Report->TryGetStringField(TEXT("lastResult"),LastMessage);
    Report->TryGetStringField(TEXT("abilityVersion"),Capabilities);
    Report->TryGetStringField(TEXT("runner"),ActorType);
    Report->TryGetStringField(TEXT("geometry"),Geometry);
}

void FLLRunReport::Changed(const FLLState& Revised)
{
    Interrupt(TEXT("geometry_changed"));
    Geometry=FLLRecords::SceneVersion(Revised);
}

void FLLRunReport::Interrupt(const FString& Reason)
{
    if (Motion) FinalizeEvent(LastFoot,LastTime,FGuid(),Reason);
    bReady=false;
    LastPose.Empty(); LastTime=-1.;
}

bool FLLRunReport::IsCurrent(FString Revision,const FLLProfile& Profile,const FString& Role) const
{
    if (!Report) return false;
    FString Measured,Used,Character;
    return Report->TryGetStringField(TEXT("geometry"),Measured) && Measured==Revision &&
        Report->TryGetStringField(TEXT("abilityVersion"),Used) && Used==Profile.Version() &&
        Report->TryGetStringField(TEXT("runner"),Character) && Character==Role;
}

int32 FLLRunReport::ReduceTrail(TArray<TSharedPtr<FJsonValue>>& Samples)
{
    const int32 Count=Samples.Num();
    if(Count<4)return 0;
    TArray<TSharedPtr<FJsonValue>> Kept;
    Kept.Reserve(Count/2+32);
    auto Stable=[&](int I)
    {
        const auto& Here=Samples[I]->AsObject();
        const auto& After=Samples[I+1]->AsObject();
        if(Here->GetBoolField(TEXT("startSegment")) || After->GetBoolField(TEXT("startSegment")))return false;
        const FString Pose=Here->GetStringField(TEXT("pose"));
        return Pose==Samples[I-1]->AsObject()->GetStringField(TEXT("pose")) && Pose==After->GetStringField(TEXT("pose"));
    };
    for(int32 I=0;I<Count;++I)
    {
        if(I%2 && I+1<Count && Stable(I))continue;
        Kept.Add(Samples[I]);
    }
    Samples=MoveTemp(Kept);
    return Count-Samples.Num();
}

void FLLRunReport::AddPoint(FVector Where,double Seconds,const FString& State)
{
    Report->SetBoolField(TEXT("measured"),true);
    auto Point=MakeShared<FJsonObject>();
    Point->SetNumberField(TEXT("at"),Seconds);
    Point->SetArrayField(TEXT("feet"),LocateLL(Where));
    Point->SetStringField(TEXT("pose"),State);
    Point->SetStringField(TEXT("geometry"),Geometry);
    Point->SetStringField(TEXT("abilityVersion"),Capabilities);
    Point->SetBoolField(TEXT("startSegment"),!bReady);
    if(Trail.Num()>=6000)
    {
        // 同时降低后续定时采样频率，姿态切换仍然逐次记录。极端全是切换点时另保留入口与近期记录。
        if(Trail.Num()==6000 || Trail.Num()%1000==0)
        {
            Reduced+=ReduceTrail(Trail);
            Interval=FMath::Min(Interval*2.,2.);
        }
        if(Trail.Num()>=12000)
        {
            Trail.RemoveAt(1,1000,EAllowShrinking::No);
            Reduced+=1000;
            Trail[1]->AsObject()->SetBoolField(TEXT("startSegment"),true);
            Report->SetBoolField(TEXT("partialTrail"),true);
        }
        Report->SetNumberField(TEXT("reducedSamples"),Reduced);
    }
    Trail.Add(MakeShared<FJsonValueObject>(Point));
    LastTime=Seconds;
}

void FLLRunReport::FinalizeEvent(FVector Position,double Seconds,FGuid Floor,FString Result)
{
    if (!Motion) return;
    const bool bSolved=Result==TEXT("arrived");
    if (bSolved || Result==TEXT("missed") || Result==TEXT("landed")) ++Completed;
    if (bSolved) ++Successes;
    Motion->SetArrayField(TEXT("landing"),LocateLL(Position));
    Motion->SetStringField(TEXT("landedOn"),LLId(Floor));
    Motion->SetNumberField(TEXT("endedAt"),Seconds);
    Motion->SetNumberField(TEXT("apexZ"),Peak);
    Motion->SetStringField(TEXT("result"),Result);
    const FString Action=Motion->GetStringField(TEXT("action"));
    bLastLedgeAssist=(Action==TEXT("fall") || Action==TEXT("jump")) &&
        Motion->HasField(TEXT("Hanging")) && Motion->HasField(TEXT("Mantling"));
    Motion->SetBoolField(TEXT("ledgeAssist"),bLastLedgeAssist);
    // 自由跑图没有指定落点时只记录哪件承接了角色，不作为目标命中测试。
    Motion->SetBoolField(TEXT("goalChecked"),Goal.IsValid() && (bSolved || Result==TEXT("missed")));
    Motion->SetBoolField(TEXT("passed"),bSolved);
    UE_LOG(LogTemp,Display,TEXT("LiveLayout run %s"),*FLLRecords::EncodeText(Motion.ToSharedRef()));
    const TCHAR* Outcome=bSolved?TEXT("到达目标"):Result==TEXT("missed")?TEXT("未落在目标"):
        Result==TEXT("landed")?TEXT("已落地"):Result==TEXT("recovered")?TEXT("自动救回 · 中断位置"):
        Result==TEXT("restart")?TEXT("主动重跑 · 中断位置"):TEXT("记录中断");
    LastMessage=FString::Printf(TEXT("%s%s   %.0f / %.0f / %.0f cm"),
        bLastLedgeAssist?TEXT("抓边翻上 · "):TEXT(""),Outcome,Position.X,Position.Y,Position.Z);
    Report->SetStringField(TEXT("lastResult"),LastMessage);
    for(auto Key:{TEXT("geometry"),TEXT("runner"),TEXT("abilityVersion"),TEXT("class")})
        Report->SetStringField(Key,Motion->GetStringField(Key));
    if (Events.Num()>=256) Events.RemoveAt(0);
    Events.Add(MakeShared<FJsonValueObject>(Motion));
    Motion.Reset();
    Save();
}

void FLLRunReport::Observe(ALLPlayCharacter* Runner)
{
    if(!Runner || !Report || !Runner->GetWorld())return;
    const double Now=Runner->GetWorld()->GetTimeSeconds();
    const auto* Move=Runner->GetCharacterMovement();
    const auto State=Runner->GetTraversalState();
    const auto P=Runner->GetActorLocation()-FVector(0,0,Runner->GetCapsuleComponent()->GetScaledCapsuleHalfHeight());
    if (Runner->GetRecoveryCount()!=Recoveries)
    {
        // 先结束下落，再记录返回后的首点，不把传送跨越的距离和时间当作一次正常着陆。
        Recoveries=Runner->GetRecoveryCount();
        Report->SetNumberField(TEXT("recoveries"),Recoveries);
        if (Motion) Motion->SetArrayField(TEXT("recoveredTo"),LocateLL(P));
        Interrupt(TEXT("recovered"));
    }
    const bool Grounded=Move->IsMovingOnGround() && !Runner->IsTraversalBusy();
    auto* Base=Cast<ALLBlock>(Runner->GetMovementBaseActor(Runner));
    auto Floor=Base?Base->Shape.Id:FGuid();
    const bool bTransition=State!=LastPose;
    if(!bReady && !Grounded)return;
    if(!bReady || bTransition || Now-LastTime>=Interval)
    {
        Capabilities=Runner->ActiveProfile().Version();
        ActorType=Runner->RunnerLabel();
        AddPoint(P,Now,State);
    }
    if(!Motion && bReady && !Grounded)
    {
        Peak=LastFoot.Z;
        Goal=Target;
        Motion=MakeShared<FJsonObject>();
        Motion->SetStringField(TEXT("action"),Move->IsFalling()?Move->Velocity.Z>0?TEXT("jump"):TEXT("fall"):Runner->IsRolling()?TEXT("roll"):TEXT("climb"));
        Motion->SetArrayField(TEXT("takeoff"),LocateLL(LastFoot));
        Motion->SetStringField(TEXT("from"),LLId(LastSupport));
        Motion->SetStringField(TEXT("target"),LLId(Goal));
        Motion->SetStringField(TEXT("runner"),ActorType);
        Motion->SetStringField(TEXT("class"),Runner->GetClass()->GetPathName());
        Motion->SetStringField(TEXT("abilityVersion"),Capabilities);
        Motion->SetStringField(TEXT("geometry"),Geometry);
        Motion->SetNumberField(TEXT("at"),Now);
        auto Params=MakeShared<FJsonObject>();
        FJsonObjectConverter::UStructToJsonObject(FLLProfile::StaticStruct(),&Runner->ActiveProfile(),Params);
        Motion->SetObjectField(TEXT("effective"),Params);
    }
    if(Motion)
    {
        Peak=FMath::Max(Peak,P.Z);
        if(bTransition)Motion->SetBoolField(State,true);
        if(Grounded)FinalizeEvent(P,Now,Floor,!Goal.IsValid()?TEXT("landed"):Goal==Floor?TEXT("arrived"):TEXT("missed"));
    }
    LastPose=State;LastFoot=P;LastSupport=Floor;bReady=true;
}

void FLLRunReport::Save()
{
    if(!Report || File.IsEmpty())return;
    Report->SetArrayField(TEXT("samples"),Trail);
    Report->SetArrayField(TEXT("attempts"),Events);
    if(!FLLRecords::Write(File,Report.ToSharedRef()))
        UE_LOG(LogTemp,Warning,TEXT("LiveLayout 试跑报告写入失败"));
}

void FLLRunReport::Finish()
{
    Interrupt(TEXT("end_play"));
    if(Report)
    {
        Report->SetStringField(TEXT("ended"),FDateTime::UtcNow().ToIso8601());
        Save();
    }
}

TSharedRef<FJsonObject> FLLRunReport::Feedback() const
{
    if(!Report)return MakeShared<FJsonObject>();
    auto Result=MakeShared<FJsonObject>();
    Result->Values=Report->Values;
    if(Trail.Num()) Result->SetArrayField(TEXT("samples"),Trail);
    if(Events.Num()) Result->SetArrayField(TEXT("attempts"),Events);
    return Result;
}

TSharedRef<FJsonObject> FLLRunReport::Check(UWorld* World,const FLLProfile& Settings,FVector From,FVector To,FString Action,const AActor* Ignore)
{
    const auto A=Settings.Effective();
    auto Output=MakeShared<FJsonObject>();
    Output->SetStringField(TEXT("action"),Action);
    Output->SetBoolField(TEXT("measured"),false);
    Output->SetStringField(TEXT("abilityVersion"),A.Version());
    Output->SetArrayField(TEXT("from"),LocateLL(From));
    Output->SetArrayField(TEXT("to"),LocateLL(To));
    auto Done=[&](bool Clear,const FString& Why,FVector At)
    {
        Output->SetBoolField(TEXT("feasible"),Clear);
        Output->SetStringField(TEXT("reason"),Why);
        Output->SetArrayField(TEXT("at"),LocateLL(At));
        return Output;
    };
    if (!World || From.ContainsNaN() || To.ContainsNaN() || FVector::Dist(From,To)>100000.)
        return Done(false,TEXT("无效世界或坐标"),FVector::ZeroVector);
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(LLPrecheck),false,Ignore);
    const auto Capsule=FCollisionShape::MakeCapsule(34,88);
    auto Floor=[&](FVector Point,double Limit,FVector& Feet)
    {
        FHitResult FloorHit;
        if (!World->LineTraceSingleByChannel(FloorHit,Point+FVector(0,0,Limit),Point-FVector(0,0,Limit),ECC_Pawn,Query)
            || FloorHit.ImpactNormal.Z<.71)return false;
        Feet=FloorHit.ImpactPoint;
        return !World->OverlapBlockingTestByChannel(Feet+FVector(0,0,91),FQuat::Identity,ECC_Pawn,Capsule,Query);
    };
    if (!Floor(From,12.,From))return Done(false,TEXT("起点缺少地面或站立净空"),From);
    if (!Floor(To,12.,To))return Done(false,TEXT("目标缺少地面或站立净空"),To);
    const double Gap=FVector::Dist2D(From,To),HeightDiff=To.Z-From.Z;
    const double Max=A.bSprint?A.SprintSpeed:A.bRun?A.RunSpeed:A.bWalk?A.WalkSpeed:0.;
    Output->SetNumberField(TEXT("gapCm"),Gap);
    Output->SetNumberField(TEXT("stepCm"),HeightDiff);
    if (Max<=0. && Gap>2.) return Done(false,TEXT("所有水平步态已关闭"),From);
    auto Sweep=[&](FVector Prev,FVector Next)
    {
        return World->SweepTestByChannel(Prev+FVector(0,0,91),Next+FVector(0,0,91),FQuat::Identity,ECC_Pawn,Capsule,Query);
    };
    FVector Last=From;
    if (Action==TEXT("jump"))
    {
        if(!A.bJump)return Done(false,TEXT("当前预设禁用跳跃"),From);
        const double Gravity=FMath::Max(1.,FMath::Abs(World->GetGravityZ())*A.GravityScale);
        const double Disc=A.JumpSpeed*A.JumpSpeed-2.*Gravity*HeightDiff;
        if(Disc<0.)return Done(false,TEXT("超过跳跃最高点"),To);
        const double Time=(A.JumpSpeed+FMath::Sqrt(Disc))/Gravity;
        Output->SetNumberField(TEXT("minHorizontalSpeed"),Gap/Time);
        if (Gap>Time*Max)return Done(false,TEXT("即使满速起跳也无法到达"),To);
        const int32 Count=FMath::Clamp(FMath::CeilToInt(Time*60.),12,720);
        for (int32 I=1;I<=Count;++I)
        {
            const double T=Time*I/Count;
            FVector P=FMath::Lerp(From,To,double(I)/Count);
            P.Z=From.Z+A.JumpSpeed*T-Gravity*T*T*.5;
            if (Sweep(Last,P))return Done(false,TEXT("跳跃路径被阻挡"),P);
            Last=P;
        }
    }
    else if(Action==TEXT("mantle") || Action==TEXT("climb"))
    {
        if (!A.bWall || (Action==TEXT("climb") && !(A.bHang && A.bMantle)))
            return Done(false,TEXT("当前预设不支持指定攀爬动作"),From);
        if(HeightDiff<58. || HeightDiff>A.Reach || Gap>105. || Gap<68.)return Done(false,TEXT("需指定贴墙起点和台沿内侧落点"),To);
        const FVector Direction=(To-From).GetSafeNormal2D();
        FHitResult Face;
        FVector Head=From;Head.Z=To.Z-4;
        if (!World->LineTraceSingleByChannel(Face,Head,Head+Direction*57.,ECC_Pawn,Query) ||
            FVector::DotProduct(Face.ImpactNormal,Direction)>-.72) return Done(false,TEXT("未找到可抓取的墙面"),Head);
        const FVector Up(From.X,From.Y,To.Z+2.);
        if(Sweep(From,Up) || Sweep(Up,To))return Done(false,TEXT("翻越路径受阻"),Up);
        FVector Stand;
        auto Side=FVector::CrossProduct(Direction,FVector::UpVector);
        for(auto D:{Side*21.,-Side*21.,Direction*20.})if(!Floor(To+D,6.,Stand))return Done(false,TEXT("落脚面过窄"),To+D);
    }
    else if(Action==TEXT("walk"))
    {
        const int32 Count=FMath::Max(1,FMath::CeilToInt(Gap/18.));
        for(int32 I=1;I<=Count;++I)
        {
            const FVector P=FMath::Lerp(From,To,double(I)/Count);
            FVector Sample;
            if (!Floor(P,44.,Sample) || FMath::Abs(Sample.Z-Last.Z)>42. || Sweep(Last,Sample))
                return Done(false,TEXT("地面中断、台阶或净空受限"),P);
            Last=Sample;
        }
    }
    else return Done(false,TEXT("未知动作，请选择 walk、jump、mantle 或 climb"),From);
    return Done(true,TEXT("几何预检通过，尚未实际跑测"),To);
}
