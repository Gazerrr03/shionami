#include "LLSession.h"
#include "Engine/World.h"
#include "Components/CapsuleComponent.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/ScopeExit.h"

using namespace LLFlow;

namespace
{
    /** 只测脚下高度附近的白盒顶面，隔层和斜墙不作为台阶。 */
    ALLBlock* ProbeStepLL(ALLPlayCharacter* Pawn,FVector At,double& Height)
    {
        FHitResult Hit;
        if(!Pawn->GetWorld()->LineTraceSingleByChannel(Hit,At+FVector(0,0,90),At-FVector(0,0,7),
            ECC_Visibility,FCollisionQueryParams(SCENE_QUERY_STAT(LLPilotStep),true,Pawn)) || Hit.ImpactNormal.Z<.98)
            return nullptr;
        Height=Hit.ImpactPoint.Z;
        return Cast<ALLBlock>(Hit.GetActor());
    }

    int32 AdjustedLL(const TArray<TSharedPtr<FJsonValue>>& Events)
    {
        int32 Count=0;
        for(const auto& Event:Events)if(Event->AsObject()->HasField(TEXT("plannedAction")))++Count;
        return Count;
    }
}

/** 优先沿作者路线原样跑。没有路线时在附近白盒顶面采样，按接近程度及前进方向串起落点。 */
bool FLLPilot::Plan(FLLSession& Owner,FString& Error)
{
    Goals.Reset();bCourse=false;Offset=0;RouteName.Reset();
    auto* W=Owner.Current();
    auto* Pawn=Owner.Walker.Get();
    if(!W)return false;
    const auto Feet=Pawn?Pawn->GetActorLocation()-FVector(0,0,Pawn->GetCapsuleComponent()->GetScaledCapsuleHalfHeight()):Owner.Spawn;
    Entry=Feet;Heading=Owner.SpawnLook;
    if(!Custom.IsEmpty()){Goals=Custom;RouteName=TEXT("自定义路线");}
    else if(const auto* Path=Owner.Course.SelectedRoute();Path && Path->Points.Num())
    {
        Goals=Path->Points;bCourse=true;RouteName=Path->Name;
    }
    if(Goals.Num())
    {
        int32 Begin=0;
        if(bCourse && Pawn)
        {
            Owner.Course.AdvanceHint(Feet);
            if(Goals.IsValidIndex(Owner.Course.GuidePoint))Begin=Owner.Course.GuidePoint;
        }
        else if(!bCourse && (Pawn || FVector::Dist2D(Feet,Goals[0].Target)<52.))
        {
            if(Pawn)for(int32 I=1;I<Goals.Num();++I)
                if(FVector::DistSquared(Feet,Goals[I].Target)<FVector::DistSquared(Feet,Goals[Begin].Target))Begin=I;
            if(Goals.IsValidIndex(Begin+1) && FVector::Dist(Feet,Goals[Begin].Target)<55.)++Begin;
        }
        Offset=Begin;
        if(Begin)Goals.RemoveAt(0,Begin);
        return true;
    }
    RouteName=TEXT("自动识别平台");
    const auto State=Owner.Design();
    struct FSurface{FVector P;FBox B;FGuid Key;};
    TArray<FSurface> Stops;
    TArray<FGuid> Order;State.GetKeys(Order);Order.Sort();
    for(auto Id:Order)
    {
        const auto& Item=State[Id];
        const auto B=Bounds(Item);
        if(Item.Shape.bDoor || !B.IsValid || FMath::Min(B.GetSize().X,B.GetSize().Y)<95.)continue;
        FHitResult Hit;
        if(!W->LineTraceSingleByChannel(Hit,B.GetCenter()+FVector(0,0,B.GetExtent().Z+6.),B.GetCenter()-FVector(0,0,B.GetExtent().Z+6.),
            ECC_Visibility,FCollisionQueryParams(SCENE_QUERY_STAT(LLPilotTarget),true,Pawn)) ||
            Hit.ImpactNormal.Z<.65 || Hit.GetActor()!=FLLCommands::Find(W,Id))continue;
        Stops.Add({Hit.ImpactPoint,B,Id});
        if(Stops.Num()>=512)break;
    }
    if(Stops.IsEmpty()){Error=TEXT("没有找到可站立的平台");return false;}
    int32 First=0;
    for(int32 I=1;I<Stops.Num();++I)
        if(Stops[I].Key==Owner.StartAnchor.Id || (Stops[First].Key!=Owner.StartAnchor.Id &&
           FVector::DistSquared(Stops[I].P,Feet)<FVector::DistSquared(Stops[First].P,Feet)))First=I;
    auto Here=Stops[First];Stops.RemoveAt(First);
    FVector PreviousPoint=Feet,Forward=Owner.SpawnLook.Vector().GetSafeNormal2D();
    auto Reach=[](const FSurface& Surface,FVector From,FVector Dir){
        const FVector To=Surface.B.GetClosestPointTo(From+Dir*1.e6)-From;
        double D=1.e7;
        if(FMath::Abs(Dir.X)>.001)D=FMath::Min(D,To.X/Dir.X);
        if(FMath::Abs(Dir.Y)>.001)D=FMath::Min(D,To.Y/Dir.Y);
        return FMath::Max(0.,D);
    };
    while(Stops.Num() && Goals.Num()<128)
    {
        int32 Next=INDEX_NONE;
        double Cost=1.e10;
        for(int32 J=0;J<Stops.Num();++J)
        {
            const auto V=Stops[J].P-PreviousPoint;
            if(V.Size2D()<65.)continue;
            const double D=V.Size2D()+FMath::Abs(V.Z)*1.5+(1.-(V.GetSafeNormal2D()|Forward))*220.;
            if(D<Cost){Next=J;Cost=D;}
        }
        if(Next==INDEX_NONE)break;
        const auto There=Stops[Next];Stops.RemoveAt(Next);
        const auto Delta=There.P-PreviousPoint;
        const auto Unit=Delta.GetSafeNormal2D();
        const double Edge=FMath::Max(0.,Delta.Size2D()-Reach(Here,PreviousPoint,Unit));
        const double Gap=Edge-Reach(There,There.P,-Unit);
        const FString Action=Gap>32.?TEXT("jump"):Delta.Z>85.?TEXT("climb"):Delta.Z< -80.?TEXT("drop"):TEXT("walk");
        Goals.Add({There.P,Action,Edge,0,TEXT("白盒")});
        PreviousPoint=There.P;Forward=Unit;Here=There;
        if(There.Key==Owner.Chosen && !Owner.bPlaying)break;
    }
    if(!Goals.Num()){Error=TEXT("自动跑图需要至少两个落点，或提供一条路线");return false;}
    return true;
}

/** 从编辑态开始真实 PIE，或在 F6 试跑中接管当前位置。 */
void FLLPilot::Toggle(FLLSession& Owner)
{
    if(bActive){Stop(Owner,TEXT("stopped"),TEXT("已停止自动跑图"));return;}
    if(Owner.bField || Owner.bPending || Owner.Flow.Running() || Owner.Agent.Waiting() || Owner.PlayChat.Open() || Owner.bPositioning)
    {Owner.Report(TEXT("请结束当前操作后再自动跑图"));return;}
    // 编辑态从所选参考线入口验证全程。F6 后按 F7 则从角色当前位置接管。
    const auto* Path=(!Owner.bPlaying && Custom.IsEmpty())?Owner.Course.SelectedRoute():nullptr;
    const auto SavedAnchor=Owner.StartAnchor;
    const FVector SavedSpawn=Owner.Spawn;
    const FRotator SavedLook=Owner.SpawnLook;
    ON_SCOPE_EXIT
    {
        if(Path){Owner.StartAnchor=SavedAnchor;Owner.Spawn=SavedSpawn;Owner.SpawnLook=SavedLook;}
    };
    if(Path && Path->Points.Num())
    {
        Owner.StartAnchor={};Owner.Spawn=Path->Origin;
        Owner.SpawnLook=FRotator(-12,(Path->Points[0].Target-Path->Origin).Rotation().Yaw,0);
        if(!Owner.ChooseStart(false) || FVector::Dist(Owner.Spawn,Path->Origin)>20.)
        {
            Status=TEXT("blocked");Message=TEXT("参考线入口已变化或没有站立空间，可先 F6 再 F7 从标记处试跑");
            Owner.Report(Message);return;
        }
    }
    FString Why;
    if((!Owner.bPlaying && !Path && !Owner.ChooseStart(true)) || !Plan(Owner,Why))
    {
        Status=TEXT("blocked");Message=Why.IsEmpty()?TEXT("请先设置有效的试跑起点"):Why;
        Owner.Report(Message);return;
    }
    if(!Owner.bPlaying)Owner.StartPlay();
    if(!Owner.bPlaying){Status=TEXT("blocked");Message=Owner.Notice;return;}
    Events.Reset();Index=Air=Hang=Jumps=Climbs=0;Elapsed=Idle=Distance=0.;Last=-1.;Best=1.e10;
    Recoveries=Owner.RunReport.Recoveries;bJumped=false;bActive=true;
    Status=TEXT("running");Message=TEXT("自动跑图   F7 停止");
    UE_LOG(LogTemp,Display,TEXT("LiveLayout autorun start points=%d authored=%d"),Goals.Num(),bCourse);
}

TSharedRef<FJsonObject> FLLPilot::Report() const
{
    auto Out=Data();
    Out->SetStringField(TEXT("status"),Status);Out->SetStringField(TEXT("message"),Message);
    Out->SetStringField(TEXT("routeName"),RouteName);Out->SetObjectField(TEXT("entryCm"),Vec(Entry));
    Out->SetNumberField(TEXT("startPoint"),Offset+1);
    Out->SetNumberField(TEXT("reached"),Index);Out->SetNumberField(TEXT("total"),Goals.Num());
    Out->SetNumberField(TEXT("seconds"),Elapsed);Out->SetNumberField(TEXT("meters"),Distance*.01);
    Out->SetNumberField(TEXT("jumps"),Jumps);Out->SetNumberField(TEXT("climbs"),Climbs);
    Out->SetNumberField(TEXT("adaptedSteps"),AdjustedLL(Events));
    Out->SetArrayField(TEXT("events"),Events);
    return Out;
}

void FLLPilot::Stop(FLLSession& Owner,FString Result,FString Reason)
{
    bActive=false;Status=Result;Message=Reason;
    if(auto* P=Owner.Walker.Get())
    {
        P->Drive(0,0,false,false);
        if(Status==TEXT("blocked"))
        {
            auto R=Vec(P->GetActorLocation());R->SetNumberField(TEXT("point"),Index+1);
            R->SetNumberField(TEXT("routePoint"),Offset+Index+1);
            R->SetStringField(TEXT("error"),Reason);
            R->SetObjectField(TEXT("previousCm"),Vec(Previous));
            R->SetNumberField(TEXT("airFrames"),Air);R->SetNumberField(TEXT("hangFrames"),Hang);
            if(Goals.IsValidIndex(Index))
            {
                R->SetObjectField(TEXT("targetCm"),Vec(Goals[Index].Target));
                R->SetStringField(TEXT("area"),Goals[Index].Area);
                R->SetStringField(TEXT("action"),Goals[Index].Action);
            }
            Events.Add(MakeShared<FJsonValueObject>(R));Owner.NoteProblem();
        }
    }
    Owner.Report(Reason);
    if(Owner.Level.IsValid())FLLRecords::Write(FLLRecords::Directory(Owner.Level.Get())/TEXT("latest-autorun.json"),Report());
    UE_LOG(LogTemp,Display,TEXT("LiveLayout autorun %s points=%d/%d seconds=%.2f meters=%.2f jumped=%d climbed=%d"),
        *Status,Index,Goals.Num(),Elapsed,Distance*.01,Jumps,Climbs);
}

/** 只转向、前进和起跳。落地或抓边状态从角色读取，救回、偏航与超时都不能算通过。 */
void FLLPilot::Tick(FLLSession& Owner)
{
    auto* P=Owner.Walker.Get();
    if(!bActive || !P || !P->GetController() || !Goals.IsValidIndex(Index))return;
    auto* Move=P->GetCharacterMovement();
    const auto Pos=P->GetActorLocation();
    const double Now=P->GetWorld()->GetTimeSeconds();
    if(Last<0.){Last=Now;Previous=Pos;Recoveries=Owner.RunReport.Recoveries;return;}
    const double Dt=Now-Last;
    if(Dt<=0.)return;
    const auto& Goal=Goals[Index];
    const double Dist=FVector::Dist2D(Pos,Goal.Target);
    const double Step=FVector::Dist2D(Previous,Pos);
    auto Block=[&](const TCHAR* Why){Stop(Owner,TEXT("blocked"),FString::Printf(TEXT("%s 卡在第 %d 点 · %s"),*Goal.Area,Offset+Index+1,Why));};
    if(Recoveries!=Owner.RunReport.Recoveries || Step>Dt*1800.+100. || FMath::Abs(Pos.Z-Previous.Z)>Dt*2600.+100.)
        return Block(TEXT("跌落救回或位置突变"));
    const auto& Abilities=P->ActiveProfile();
    if(Goal.Action==TEXT("jump") && !Abilities.bJump)
        return Block(TEXT("当前预设关闭了跳跃"));
    if(Goal.Action==TEXT("climb") && (!Abilities.bClimb || !Abilities.bHang || !Abilities.bMantle))
        return Block(TEXT("当前预设需要开启攀爬、悬挂和翻上"));
    Last=Now;Previous=Pos;Distance+=Step;Elapsed+=Dt;
    if(Move->IsFalling())++Air;
    if(P->IsHanging())++Hang;
    if(Dist<Best-3.){Idle=0.;Best=Dist;}else Idle+=Dt;
    if(Idle>4.5 || Elapsed>1800.)return Block(TEXT("未能抵达，已记录卡点"));
    const bool Grounded=Move->IsMovingOnGround();
    const bool Jump=Goal.Action==TEXT("jump");
    const double Feet=Pos.Z-P->GetCapsuleComponent()->GetScaledCapsuleHalfHeight();
    const bool Walk=Goal.Action==TEXT("walk");
    double FloorZ=Goal.Target.Z;
    // 参考线仍保留原高程。编辑后的台面须与实际落脚面属于同一个稳定白盒。
    if(bCourse && Walk && Grounded && Dist<53. && Feet-Goal.Target.Z>=23.)
    {
        double Found=0.;
        if(auto* Support=ProbeStepLL(P,Goal.Target,Found);
            Support && Support==Move->CurrentFloor.HitResult.GetActor() && Owner.Course.Names.Contains(Support->Shape.Id) &&
            Found-Goal.Target.Z<=85. && FMath::Abs(Feet-Found)<6.)
            FloorZ=Found;
    }
    if(Dist<53. && Grounded && FMath::Abs(Feet-FloorZ)<23.)
    {
        if(Jump && (!bJumped || Air<2 || Hang))return Block(TEXT("未能独立跳过"));
        if(Goal.Action==TEXT("climb") && !Hang)return Block(TEXT("未抓住边缘"));
        if(Goal.Action==TEXT("drop") && Air<2)return Block(TEXT("未检测到下落"));
        if(bJumped && Air>1)++Jumps;
        if(Hang)++Climbs;
        auto R=Vec(Pos);R->SetNumberField(TEXT("point"),Index+1);R->SetNumberField(TEXT("seconds"),Elapsed);
        R->SetNumberField(TEXT("routePoint"),Offset+Index+1);R->SetStringField(TEXT("area"),Goal.Area);
        R->SetStringField(TEXT("action"),Goal.Action);R->SetNumberField(TEXT("airFrames"),Air);R->SetNumberField(TEXT("hangFrames"),Hang);
        if(Walk && (bJumped || Hang || FloorZ!=Goal.Target.Z))
        {
            R->SetStringField(TEXT("plannedAction"),Goal.Action);
            R->SetStringField(TEXT("action"),Hang?TEXT("climb"):bJumped?TEXT("jump"):TEXT("walk"));
            R->SetNumberField(TEXT("heightOffsetCm"),FloorZ-Goal.Target.Z);
            if(auto* Support=Cast<ALLBlock>(Move->CurrentFloor.HitResult.GetActor()))R->SetStringField(TEXT("support"),Support->Shape.Id.ToString());
        }
        Events.Add(MakeShared<FJsonValueObject>(R));
        Air=Hang=0;bJumped=false;Idle=0.;Best=1.e10;
        if(++Index>=Goals.Num())
        {
            FString Result=FString::Printf(TEXT("自动跑图完成 · %d 点  %.1f m  %.1f s"),Index,Distance*.01,Elapsed);
            if(const int32 Count=AdjustedLL(Events))Result+=FString::Printf(TEXT("  ·  %d 处调整"),Count);
            Stop(Owner,TEXT("passed"),Result);
        }
        return;
    }
    const auto Direction=(Goal.Target-Pos).GetSafeNormal2D();
    P->GetController()->SetControlRotation(FRotator(-12,Direction.Rotation().Yaw,0));
    bool Launch=Jump && !bJumped && Grounded && Dist<=Goal.Edge+65.;
    // 直走受阻时只尝试一次小台阶跳。自定义动作要求、角色能力和物理碰撞保持不变。
    if(Walk && Custom.IsEmpty() && !bJumped && Grounded && Idle>.3 && Dist>53.)
    {
        const auto Ahead=FVector(Pos.X,Pos.Y,Feet)+Direction*(P->GetCapsuleComponent()->GetScaledCapsuleRadius()+35.);
        double Top=0.;
        auto* Riser=ProbeStepLL(P,Ahead,Top);
        if(Riser && Top-Feet>Move->MaxStepHeight-3. && Top-Feet<=85.)
        {
            if(!Abilities.bJump)return Block(TEXT("台阶超过直接迈步高度，当前预设关闭了跳跃"));
            const double Apex=FMath::Square(double(Move->JumpZVelocity))/(2.*FMath::Max(1.,-double(Move->GetGravityZ())));
            if(Top-Feet>Apex-4.)return Block(TEXT("台阶超过当前起跳高度"));
            Launch=true;
            UE_LOG(LogTemp,Display,TEXT("LiveLayout autorun step-up point=%d height=%.1f"),Offset+Index+1,Top-Feet);
        }
    }
    if(Launch)bJumped=true;
    P->Drive(1,0,Launch,false);
    Message=FString::Printf(TEXT("自动跑图   %s  %d / %d   %.1f m    F7 停止"),*Goal.Area,Offset+Index+1,Offset+Goals.Num(),Distance*.01);
}
