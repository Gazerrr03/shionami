#include "LLSession.h"
using namespace LLFlow;

EChange LLFlow::ChangeOf(const FStep& Step,FGuid Id)
{
    if(Step.NativeTool)return Step.NativeTool->bPlace?EChange::Create:EChange::Adjust;
    if(!Step.After.Contains(Id))return EChange::Remove;
    return Step.Before.Contains(Id)?EChange::Adjust:EChange::Create;
}

FColor LLFlow::ChangeColor(EChange Kind)
{
    return Kind==EChange::Create?FColor(28,201,120):Kind==EChange::Remove?FColor(255,69,78):FColor(255,202,0);
}

/** 按已校验的提案和步骤回执画线，不创建 Actor，不改变碰撞。 */
void FLLWorkflow::Draw(TFunctionRef<void(FVector,FVector,FColor,float)> Line,TFunctionRef<void(FVector,int32,FColor)> Mark)
{
    if(!Owner || !World.IsValid() || !bAutoPreview || Owner->bPositioning || Owner->bPending)return;
    const bool Play=Owner->bPlaying && !Owner->bField;
    auto& A=Play?Owner->PlayChat.Planner:Owner->Agent;
    auto* T=A.Viewed(*Owner);
    const double Now=FPlatformTime::Seconds();
    // 请求发出时锁定的目标单独用黄框标记。转身或移动不应把标记带到新的准星目标。
    if(A.Waiting() || !T)
    {
        if(A.PendingSession!=Session || !A.bSentScene || !A.RequestTarget.IsValid() ||
            (!A.Waiting() && (A.Received<A.Began || Now-A.Received>8. || A.Answer.IsEmpty() || A.HistoryId.IsEmpty())))return;
        auto* Target=FLLCommands::Find(World.Get(),A.RequestTarget);
        if(!Target)return;
        const FBox Box=Target->GetComponentsBoundingBox();
        if(!Box.IsValid)return;
        const auto Yellow=ChangeColor(EChange::Adjust);
        for(int32 Mask=0;Mask<8;++Mask)
        {
            const FVector P(Mask&1?Box.Max.X:Box.Min.X,Mask&2?Box.Max.Y:Box.Min.Y,Mask&4?Box.Max.Z:Box.Min.Z);
            for(int Axis=0;Axis<3;++Axis)if(!(Mask&(1<<Axis)))
            {
                FVector Q=P;
                Q[Axis]=Box.Max[Axis];
                Line(P,Q,Yellow,2.f);
            }
        }
        return;
    }
    if(T->Steps.IsEmpty() || T->Session!=Session)return;
    if(T->Source!=EOrigin::Assistant && Owner->Page!=ELLPage::Assistant)return;
    if(T->Final() && (T->State!=EState::Finished || Now-T->FinishedAt>2.2))return;
    const int32 Active=FMath::Clamp(T->State==EState::Preview?A.InspectorIndex:T->Index,0,T->Steps.Num()-1);
    const FColor Gray(151,163,181);
    auto Arrow=[&](FVector P,FVector Q,FColor Color)
    {
        if(P.Equals(Q,1.))return;
        const FVector Axis=(Q-P).GetSafeNormal();
        FVector X,Y;Axis.FindBestAxisVectors(X,Y);
        double D=FMath::Min(22.,(Q-P).Size()*.32);
        Line(P,Q,Color,2.f);
        for(auto Side:{X,-X,Y,-Y})Line(Q,Q-Axis*D+Side*(.45*D),Color,2.f);
    };
    int32 Budget=4400;
    auto Edge=[&](FVector P,FVector Q,FColor Color,float Width){if(Budget>0){--Budget;Line(P,Q,Color,Width);}};
    auto Prism=[&](const TArray<FVector2D>& Points,const FTransform& Pose,double Height,bool Ramp,FColor Color,float Width)
    {
        if(Points.Num()<3 || Budget<=0)return;
        const FBox2D Box(Points);
        auto At=[&](int32 I,bool Top)
        {
            const auto& P=Points[I];
            const double Ratio=Ramp?(P.Y-Box.Min.Y)/FMath::Max(.001,Box.GetSize().Y):1.;
            return Pose.TransformPosition(FVector(P,Top?Height*Ratio:0.));
        };
        for(int32 K=0;K<Points.Num() && Budget>0;++K)
        {
            const int32 J=(K+1)%Points.Num();
            Edge(At(K,false),At(J,false),Color,Width);
            Edge(At(K,true),At(J,true),Color,Width);
            Edge(At(K,true),At(K,false),Color,Width);
        }
    };
    auto Shape=[&](const FLLItem& Item,FColor Color,float Width,bool Detail)
    {
        const auto& S=Item.Shape;
        const auto& Pose=Item.Pose;
        if(S.Cells>0)
        {
            const int32 Inc=FMath::Max(1,FMath::DivideAndRoundUp(S.Cells,Detail?14:5));
            auto P=[&](int32 X,int32 Y){return Pose.TransformPosition(S.SamplePoint(X,Y));};
            for(int32 Y=0;Y<=S.Cells && Budget>0;Y=Y==S.Cells?S.Cells+1:FMath::Min(Y+Inc,S.Cells))
                for(int32 X=0;X<S.Cells && Budget>0;X+=Inc)
                {
                    const auto End=FMath::Min(X+Inc,S.Cells);
                    Edge(P(X,Y),P(End,Y),Color,Width);
                    Edge(P(Y,X),P(Y,End),Color,Width);
                }
        }
        else if(S.bDoor && S.Points.Num()==4)
        {
            const FVector2D X=S.Points[1]-S.Points[0],Y=S.Points[0]-S.Points[3];
            const double W=X.Size(),L=(W-150.)*.5,R=L+150.;
            TArray<FVector2D> Ring={{0,0},{L,0},{L,230},{R,230},{R,0},{W,0},{W,S.Height},{0,S.Height}};
            auto P=[&](int32 K,int Side){return Pose.TransformPosition(FVector(S.Points[3]+X*(Ring[K].X/W)+Y*Side,Ring[K].Y));};
            for(int32 K=0;K<8;K++)
            {
                for(int Side:{0,1})Edge(P(K,Side),P((K+1)%8,Side),Color,Width);
                Edge(P(K,0),P(K,1),Color,Width);
            }
        }
        else Prism(S.Points,Pose,S.Height,S.bRamp,Color,Width);
        if(Detail)for(const auto& M:S.Modifiers)
            Prism(M.Ring,M.Local*Pose,M.Depth,M.bSlope,Color,Width);
    };
    for(int32 Offset=0;Offset<T->Steps.Num() && Budget>0;++Offset)
    {
        const int32 I=(Offset+Active)%T->Steps.Num();
        const auto& S=T->Steps[I];
        const bool Done=I<T->Index,Focus=I==Active && !Done;

        const float Width=Focus?2.1f+.36f*FMath::Sin(float(FMath::Fmod(Now,1.)*2.*PI)):1.15f;
        if(auto N=S.NativeTool)
        {
            const auto C=ChangeColor(ChangeOf(S,FGuid()));
            if(!N->bPlace && !N->Target.IsValid())continue;
            const auto Transform=N->bPlace || N->Tool==TEXT("SetActorTransform")?N->Pose:N->Target->GetActorTransform();
            const FVector P=Transform.GetLocation();
            for(int Axis=0;Axis<3;++Axis)
            {
                FVector X(0.),Y(0.); X[Axis]=32.;Y[(Axis+1)%3]=32.;
                auto Circle=[&](double Angle){return P+X*FMath::Cos(Angle)+Y*FMath::Sin(Angle);};
                for(int J=0;J<18;++J)Edge(Circle(J*PI/9.),Circle((J+1)*PI/9.),C,Width);
                Edge(P-X*1.6,P+X*1.6,C,Width);
            }
            if(N->Target.IsValid() && N->Tool==TEXT("SetActorTransform"))Arrow(N->Target->GetActorLocation(),P,C);
            auto Kind=String(N->Intent,TEXT("kind"));
            if(Kind==TEXT("CameraActor") || Kind==TEXT("SpotLight"))
            {
                auto Corner=[&](int K){return P+Transform.GetRotation().RotateVector(FVector(180.,(K==0 || K==3)?-95.:95.,K<=1?55.:-55.));};
                for(int K=0;K<4;++K){Edge(P,Corner(K),C,Width);Edge(Corner(K),Corner((K+1)%4),C,Width);}
            }
            Mark(P+FVector(0,0,72),I+1,C);
        }
        for(auto Id:S.Edits)
        {
            const auto C=ChangeColor(ChangeOf(S,Id));
            auto* Old=S.Before.Find(Id);auto* Next=S.After.Find(Id);
            auto* Item=Next?Next:Old;
            if(!Item || !Budget)continue;
            const auto B=Bounds(*Item);
            if(Old && Next && Focus)
            {
                const auto Prior=Bounds(*Old);
                Shape(*Old,Gray,.88f,false);
                Arrow(Prior.GetCenter()+FVector(0,0,Prior.GetExtent().Z),B.GetCenter()+FVector(0,0,B.GetExtent().Z),C);
            }
            Shape(*Item,C,Width,Focus || T->Steps.Num()<=4);
            if(B.IsValid)Mark(B.GetCenter()+FVector(0,0,B.GetExtent().Z+24.),I+1,C);
        }
    }
}
