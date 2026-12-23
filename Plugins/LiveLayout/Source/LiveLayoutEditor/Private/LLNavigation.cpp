#include "LLCourse.h"
#include "LLPlayCharacter.h"
#include "LLWorkflow.h"
#include "DrawDebugHelpers.h"
#include "Engine/World.h"
#include "GameFramework/Controller.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Components/CapsuleComponent.h"

bool FLLCourse::LoadPaths(const TSharedPtr<FJsonObject>& Source)
{
    using namespace LLFlow;
    const TArray<TSharedPtr<FJsonValue>>* Paths=nullptr;
    if(!Source || !Source->TryGetArrayField(TEXT("routes"),Paths) || Paths->IsEmpty() || Paths->Num()>32)return false;
    for(const auto& Row:*Paths)
    {
        const TSharedPtr<FJsonObject>* Path=nullptr;
        const TArray<TSharedPtr<FJsonValue>>* Steps=nullptr;
        if(!Row || !Row->TryGetObject(Path) || !(*Path)->TryGetArrayField(TEXT("points"),Steps) ||
           Steps->IsEmpty() || Steps->Num()>2048)return false;
        FRoute Route;
        Route.Name=String(Path->ToSharedRef(),TEXT("name"));
        Route.Stop=String(Path->ToSharedRef(),TEXT("stop"));
        if(!Route.Stop.IsEmpty() && !Vector(Path->ToSharedRef(),TEXT("origin"),Route.Origin))return false;
        Route.bThrough=String(Path->ToSharedRef(),TEXT("kind"))==TEXT("through");
        for(const auto& Step:*Steps)
        {
            const TSharedPtr<FJsonObject>* RawPoint=nullptr;
            if(!Step || !Step->TryGetObject(RawPoint))return false;
            const auto At=RawPoint->ToSharedRef();
            FPoint Goal;
            if(!At->TryGetNumberField(TEXT("x"),Goal.Target.X) || !At->TryGetNumberField(TEXT("y"),Goal.Target.Y) ||
               !At->TryGetNumberField(TEXT("z"),Goal.Target.Z) || Goal.Target.GetAbsMax()>1.e7)return false;
            Goal.Action=String(At,TEXT("action"));
            Goal.Edge=Number(At,TEXT("edge"));
            Route.Points.Add(MoveTemp(Goal));
        }
        const TArray<TSharedPtr<FJsonValue>>* Parts=nullptr;
        if((*Path)->TryGetArrayField(TEXT("sectors"),Parts))
        {
            int32 Previous=-1,Seq=0;
            for(const auto& It:*Parts)
            {
                const TSharedPtr<FJsonObject>* Part=nullptr;
                int32 First;
                if(!It || !It->TryGetObject(Part) || !(*Part)->TryGetNumberField(TEXT("first"),First) ||
                   First<=Previous || !Route.Points.IsValidIndex(First))return false;
                Route.Points[First].Sector=++Seq;
                Route.Points[First].Area=String(Part->ToSharedRef(),TEXT("name"));
                Previous=First;
            }
            FString Area;
            for(auto& Step:Route.Points)
            {
                if(Step.Sector)Area=Step.Area;
                else Step.Area=Area;
            }
        }
        Routes.Add(MoveTemp(Route));
    }
    Routes.StableSort([](const auto& A,const auto& B){return A.bThrough && !B.bThrough;});
    RouteIndex=0;
    return Routes[0].bThrough;
}

/** 选线只影响参考提示。保留实走时间和里程，重跑时再清零。 */
bool FLLCourse::UseRoute(const FString& Name)
{
    const auto At=Routes.IndexOfByPredicate([&](const auto& R){return R.Name==Name;});
    if(!Routes.IsValidIndex(At))return false;
    RouteIndex=At;
    GuidePoint=INDEX_NONE;
    bRouteList=false;
    bGuide=true;bJumpNow=false;
    return true;
}

/** 同一路线在去程和返程可能重合。仅在起步、换线和确实走远后找最近线段。 */
namespace
{
    // 参考线不跟随建模重排，在每道已标注断口前后 1.2 米内复核起跳边缘。
    constexpr double LipSearchLL=120.;

    /** 只在朝向断口、能正常起跳、预计落处有真实白盒支撑时亮起提示，不替角色按键。 */
    FString JumpCueLL(ALLPlayCharacter* Pawn,const FLLCourse::FPoint& Goal,FVector Feet,double Remaining,bool& Ready)
    {
        const auto* Move=Pawn->GetCharacterMovement();
        const FVector Along=(Goal.Target-Feet).GetSafeNormal2D();
        const FVector Velocity(Move->Velocity.X,Move->Velocity.Y,0.);
        const double Forward=FVector::DotProduct(Along,Velocity);
        const double Speed=Velocity.Size2D();
        if(!Move->IsMovingOnGround() || Pawn->IsTraversalBusy())return TEXT("先落稳    再助跑");
        if(!Pawn->CanJump())return TEXT("暂时无法起跳    先站稳");
        // 现场改形会同时移动中台两侧。用原边缘确定搜索范围，当前支撑消失处才是起跳边。
        const auto* World=Pawn->GetWorld();
        const FCollisionQueryParams Params(SCENE_QUERY_STAT(LLJumpCue),true,Pawn);
        auto Floor=[&](FVector At)
        {
            FHitResult Hit;
            const FVector Dz(0.,0.,22.);
            return World->LineTraceSingleByChannel(Hit,At+Dz,At-Dz,ECC_Pawn,Params) && Hit.ImpactNormal.Z>=Move->GetWalkableFloorZ();
        };
        const auto Support=[&](double Ahead){return Floor(Feet+Along*Ahead);};
        // 常态只需在标注两侧取两点。边缘改变时沿前进方向找第一个断点，净空不足则不提示跳跃。
        if(Remaining<1. || !Support(Remaining-1.) || Support(Remaining+1.))
        {
            double Lo=FMath::Max(0.,Remaining-LipSearchLL);
            const double Limit=Remaining+LipSearchLL;
            if(Limit<=Lo || !Support(Lo))return TEXT("未确认起跳边    退后检查平台");
            double Hi=Lo;
            do
            {
                Lo=Hi;
                Hi=FMath::Min(Hi+30.,Limit);
                if(!Support(Hi))break;
                if(Hi>=Limit)return TEXT("前方有支撑    检查参考线");
            }
            while(Hi<Limit);
            // 最后一个有支撑的位置，误差不超过 0.24 厘米。
            for(int I=0;I<7;++I)
            {
                const double Mid=(Lo+Hi)*.5;
                if(Support(Mid))Lo=Mid;
                else Hi=Mid;
            }
            Remaining=Lo;
        }
        const double Meters=Remaining*.01;
        if(Speed>30. && Forward<Speed*.92)return FString::Printf(TEXT("断口  %.1f m    对准落点"),Meters);
        if(Forward<=30.)return FString::Printf(TEXT("前方断口  %.1f m    先助跑"),Meters);
        const double Gravity=-double(Move->GetGravityZ());
        const double Up=Move->JumpZVelocity;
        const double D=Up*Up+2.*Gravity*(Feet.Z-Goal.Target.Z);
        if(Gravity<1. || D<0.)return TEXT("检查落差与跳跃预设");
        const double Flight=(Up+FMath::Sqrt(D))/Gravity;
        const double Radius=Pawn->GetCapsuleComponent()->GetScaledCapsuleRadius();
        const double Height=Pawn->GetCapsuleComponent()->GetScaledCapsuleHalfHeight();
        // 预告与起跳分开。只在离边缘约四分之一秒时显示按键。平面位移沿当前速度外推。
        const double Window=FMath::Clamp(Forward*.27,45.,215.);
        if(Remaining>Window+55.)return FString::Printf(TEXT("前方断口  %.1f m    保持助跑"),Meters);
        if(Forward*Flight<Remaining+Radius*2.)return TEXT("助跑不足    退后再加速");
        if(Remaining>Window)return FString::Printf(TEXT("前方断口  %.1f m    准备起跳"),Meters);
        FVector Immediate=Feet+Velocity*Flight;
        Immediate.Z=Goal.Target.Z;
        // 提示在本帧刷新，最快也要下一帧才能响应。最多外推 1/30 秒，卡帧时不放大预计位移。
        const double InputStep=FMath::Clamp(double(World->GetDeltaSeconds()),0.,1./30.);
        const FVector Center=Immediate+Velocity*InputStep;
        const FVector Travel=Velocity.GetSafeNormal2D()*Radius;
        const FVector Side=FVector::CrossProduct(FVector::UpVector,Travel);
        if(Floor(Feet+Along*(Remaining+Radius+20.)))return TEXT("前方有支撑    检查参考线");
        // 临场可移动、删掉或挖空落台。按当下碰撞检查中心、四周和站立空间。
        if(!Floor(Immediate) || !Floor(Center) || !Floor(Center-Travel) || !Floor(Center+Travel) ||
           !Floor(Center+Side) || !Floor(Center-Side) ||
           World->OverlapBlockingTestByChannel(Center+FVector(0,0,Height+5.),FQuat::Identity,ECC_Pawn,
                FCollisionShape::MakeCapsule(float(Radius),float(Height)),Params))
            return Forward*Flight<Remaining+200.?TEXT("助跑不足    退后再加速"):TEXT("落点未确认    检查平台");
        Ready=true;
        return FString::Printf(TEXT("距边  %.1f m    现在起跳"),Meters);
    }

    int32 ClosestLegLL(const FLLCourse::FRoute& Path,FVector Feet,double& Best)
    {
        Best=TNumericLimits<double>::Max();
        int32 At=INDEX_NONE;
        FVector From=Path.Origin;
        for(int32 I=0;I<Path.Points.Num();++I)
        {
            const FVector To=Path.Points[I].Target;
            const double Error=FVector::Dist(Feet,FMath::ClosestPointOnSegment(Feet,From,To));
            if(Error+.1<Best)
            {
                Best=Error;
                At=I;
            }
            From=To;
        }
        return At;
    }
}

void FLLCourse::MatchStart(FVector Feet)
{
    if(!SelectedRoute())return;
    double Best;
    ClosestLegLL(*SelectedRoute(),Feet,Best);
    if(Best<300.)return;
    for(int32 I=0;I<Routes.Num();++I)
    {
        double Error;
        ClosestLegLL(Routes[I],Feet,Error);
        if(Error+25.<Best)
        {
            RouteIndex=I;Best=Error;
        }
    }
    GuidePoint=INDEX_NONE;
}

/** 依次抵达路点。允许转弯切角和走出参考线，分层交叉、回头弯或落井时不抢换方向。 */
void FLLCourse::AdvanceHint(FVector Feet)
{
    const auto* Path=SelectedRoute();
    if(!Path || Path->Points.IsEmpty())return;
    const auto& Steps=Path->Points;
    if(!Steps.IsValidIndex(GuidePoint))
    {
        double Dist;
        GuidePoint=FVector::Dist(Feet,Path->Origin)<140.?0:ClosestLegLL(*Path,Feet,Dist);
    }
    const auto& Goal=Steps[GuidePoint];
    const FVector From=GuidePoint?Steps[GuidePoint-1].Target:Path->Origin;
    const double Error=FVector::Dist(Feet,FMath::ClosestPointOnSegment(Feet,From,Goal.Target));
    if(Error>650. && Goal.Action!=TEXT("drop"))
    {
        double Best;
        const int32 Near=ClosestLegLL(*Path,Feet,Best);
        if(Best<250. && Near!=INDEX_NONE)GuidePoint=Near;
    }
    if(GuidePoint+1>=Steps.Num())return;
    const auto& Next=Steps[GuidePoint];
    const bool bWalk=Next.Action==TEXT("walk");
    const double To=FVector::Dist2D(Feet,Next.Target);
    if(To<(bWalk?155.:105.) && FMath::Abs(Next.Target.Z-Feet.Z)<85.)
    {
        ++GuidePoint;
        return;
    }
    if(bWalk && To<630.)
    {
        // 原路折返的两段重合。到达折返点前不能把来路当成下一段。
        const FVector Start=GuidePoint?Steps[GuidePoint-1].Target:Path->Origin;
        const FVector Ahead=Steps[GuidePoint+1].Target;
        if(FVector::DotProduct((Next.Target-Start).GetSafeNormal2D(),(Ahead-Next.Target).GetSafeNormal2D())<=-.25)return;
        const auto Beyond=FMath::ClosestPointOnSegment(Feet,Next.Target,Ahead);
        if(FVector::Dist(Feet,Beyond)<240. && FVector::Dist2D(Beyond,Next.Target)>155. && FVector::Dist(Feet,Beyond)+70.<To)
            ++GuidePoint;
    }
}

void FLLCourse::ResetGuide()
{
    GuidePoint=INDEX_NONE;
    bJumpNow=false;
    Time=Meters=0.;
    LastTime=-1.;
    Direction.Reset();
    RouteLabel.Reset();
}

/** 提示取自参考折线与脚下位置。允许自由换线，不改变控制器、角色移动、出生与物理。 */
void FLLCourse::Track(ALLPlayCharacter* Walker)
{
    bJumpNow=false;
    if(!Walker || !Walker->GetController() || !Walker->GetWorld() || Routes.IsEmpty())return;
    const auto Feet=Walker->GetActorLocation()-FVector(0,0,90.);
    const double Now=Walker->GetWorld()->GetTimeSeconds();
    if(LastTime>=0. && Now>LastTime)
    {
        const double Span=Now-LastTime;
        const double Step=FVector::Dist2D(Last,Feet);
        if(Step<Span*3000.+60.)
        {
            Meters+=Step*.01;
            if(FVector::Dist(Last,Feet)>.01)Time+=Span;
        }
    }
    LastTime=Now;Last=Feet;
    AdvanceHint(Feet);
    const auto* Match=SelectedRoute();
    if(!bGuide || !Match || !Match->Points.IsValidIndex(GuidePoint))return;
    const auto* Next=&Match->Points[GuidePoint];
    const double To=FVector::Dist2D(Feet,Next->Target);
    const double Angle=FRotator::NormalizeAxis((Next->Target-Feet).Rotation().Yaw-Walker->GetController()->GetControlRotation().Yaw);
    const bool AtEnd=Next==&Match->Points.Last() && To<180. && FMath::Abs(Next->Target.Z-Feet.Z)<50.;
    const FString Place=Next->Area.IsEmpty()?Match->Name:Next->Area;
    RouteLabel=FString::Printf(TEXT("%s    %02d:%02d    %.0f m"),*Place,int32(Time)/60,int32(Time)%60,Meters);
    const TCHAR* Turn=FMath::Abs(Angle)>144.?TEXT("回转"):Angle>22.?TEXT("向右"):Angle<-22.?TEXT("向左"):TEXT("向前");
    const auto& Skills=Walker->ActiveProfile();
    if(AtEnd)Direction=TEXT("已到达    N 换线    M 隐藏");
    else if(Walker->IsHanging())
    {
        Direction=TEXT("已抓边");
        if(Skills.bMantle)Direction+=TEXT("    W 翻上");
        if(Skills.bShimmy)Direction+=TEXT("    A / D 横移");
        Direction+=TEXT("    S 松手");
    }
    else if(Next->Action==TEXT("climb") && !Skills.bClimb)
        Direction=TEXT("攀爬已关    按 3 开启或 N 换线");
    else if(Next->Action==TEXT("climb") && !Skills.bWall)
        Direction=TEXT("贴墙起攀已关    在试跑预设中调整");
    else if(Next->Action==TEXT("climb") && Skills.bHang && !Skills.bMantle)
        Direction=TEXT("翻上已关    在试跑预设中调整");
    else if(Next->Action==TEXT("jump") && !Skills.bJump && To<Next->Edge+1200.)
        Direction=TEXT("跳跃已关    按 2 开启或 N 换线");
    else if(Next->Action==TEXT("jump") && Walker->GetCharacterMovement()->IsFalling())
    {
        const double Below=Next->Target.Z-Feet.Z;
        if (Below>90. && Walker->GetVelocity().Z<0.)
            Direction=FString::Printf(TEXT("低于落台  %.1f m%s"),Below*.01,Skills.bAirCatch?TEXT(""):TEXT("    空中抓边已关"));
        else Direction=Walker->GetVelocity().Z>0.?TEXT("已起跳    向前越过断口"):TEXT("空中    注意落点");
    }
    else if(Next->Action==TEXT("jump") && To>=Next->Edge-LipSearchLL && To<Next->Edge+600.)
        Direction=JumpCueLL(Walker,*Next,Feet,To-Next->Edge,bJumpNow);
    else Direction=FString::Printf(TEXT("%s  %.0f m    %s    N 换线   M 隐藏"),Turn,To*.01,
        Next->Action==TEXT("climb")?TEXT("按住 W 攀爬"):Next->Action==TEXT("drop")?TEXT("下落"):TEXT("参考线"));
    if(!AtEnd && To>150. && To<6000.)
    {
        const FVector At=Next->Target+FVector(0,0,15.);
        const FColor Tone(255,208,0);
        DrawDebugLine(Walker->GetWorld(),At,At+FVector(0,0,104),Tone,false,-1.f,0,3.f);
        DrawDebugCircle(Walker->GetWorld(),At,43.f,20,Tone,false,-1.f,0,2.f,FVector::ForwardVector,FVector::RightVector,false);
    }
}
