#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"

using namespace LLFlow;

/** 向产品的文本规划接口发送固定示例，不发送项目、账号、真实场景或屏幕。 */
void FLLSession::CheckAssistant()
{
    const bool Real=Suite==TEXT("Agent");
    auto Next=[this](int To){Stage=To;Timer=0;QAFrames=0;};
    auto Fail=[this](FString Reason)
    {
        TestExit(false,FString::Printf(TEXT("stage=%d %s %s / %s"),Stage,*Reason,*Agent.Answer,*Notice));
    };
    auto* T=Agent.Viewed(*this);
    switch(Stage)
    {
    case 0:
        if(Timer<.8)return;
        BeginDraft();SetPage(ELLPage::Assistant);
        if(!IsDraft())return Fail(TEXT("blank"));
        Agent.Input=Real?TEXT("只创建三个长方体跳台，长宽各三米，高一米，顶面在 Z=0。第一件中心 X=0，其后两件沿 X 正向排列，净间距为 120 厘米。不要加地面。"):
            TEXT("搭 5 个跳台，间距 1.4 米，附一条坡道和一个门洞");
        Next(1);break;
    case 1:
        if(Timer<.65)return;
        Agent.bShareScene=false;
        Agent.Request(*this);
        if(Real && !Agent.Waiting())return Fail(TEXT("cannot start model"));
        Next(2);break;
    case 2:
        if(Agent.Waiting() || Timer<.6)return;
        if(!T || T->State!=EState::Preview || !Design().IsEmpty() || T->Steps.Num()!=(Real?3:8))return Fail(TEXT("preview"));
        if(Real && Agent.bSentScene)return Fail(TEXT("unexpected data scope"));
        if(!Real)
        {
            const auto First=T->Steps[1].After.CreateConstIterator().Value();
            const auto Second=T->Steps[2].After.CreateConstIterator().Value();
            const auto Gap=Bounds(Second).Min.X-Bounds(First).Max.X;
            if(FMath::Abs(Gap-140.)>.1)return Fail(TEXT("metric parsing"));
        }
        Capture(Real?TEXT("22-agent"):TEXT("20-preview"));
        Agent.Act(*this,TEXT("allow"));Next(3);break;
    case 3:
        if(!T || T->State==EState::Conflict)return Fail(TEXT("unexpected conflict"));
        if(Real)
        {
            if(!T->Final())return;
            auto State=Design();
            if(State.Num()!=3 || T->Index!=3)return Fail(TEXT("did not create 3"));
            TArray<FBox> Blocks;
            for(auto& It:State)Blocks.Add(Bounds(It.Value));
            Blocks.Sort([](const FBox& A,const FBox& B){return A.Min.X<B.Min.X;});
            for (int I=0;I<3;++I)
                if(!Blocks[I].GetSize().Equals({300.,300.,100.},1.) || FMath::Abs(Blocks[I].GetCenter().X-I*420.)>1. ||
                    FMath::Abs(Blocks[I].Max.Z)>1.) return Fail(TEXT("model dimensions"));
            Next(8);return;
        }
        if(T->Index<2)return;
        Agent.Act(*this,TEXT("pause"));
        QABaseline=Design();
        if(T->State!=EState::Paused || QABaseline.Num()>=8)return Fail(TEXT("pause"));
        QABlock=T->Steps[0].After.CreateConstIterator().Key();
        Next(4);break;
    case 4:
        if(Timer<.7)return;
        if(Design().Num()!=QABaseline.Num())return Fail(TEXT("writes while paused"));
        QABaseline[QABlock].Pose.AddToTranslation({0,36,0});
        if(!Change(QABaseline,QABlock))return Fail(TEXT("hand edit"));
        Agent.Act(*this,TEXT("pause"));
        Next(5);break;
    case 5:
        if(!T || T->State==EState::Conflict)return Fail(TEXT("resume"));
        if(!T->Final())return;
        if(Design().Num()!=8 || !Design()[QABlock].Same(QABaseline[QABlock]))return Fail(TEXT("manual preservation"));
        if (Spawn.Z<179. || Spawn.Z>181.)return Fail(TEXT("start not raised"));
        Next(6);break;
    case 6:
        if(Timer<.6)return;
        Capture(TEXT("21-assistant"));
        Agent.Act(*this,TEXT("revert"));
        Agent.Act(*this,TEXT("confirm"));
        if(Design().Num()!=1 || !Design().Contains(QABlock))return Fail(TEXT("partial revert"));
        DropDraft();
        if(Design().Num())return Fail(TEXT("draft leaked to editor"));
        Preset(0);
        if(EffectiveRun().bJump)return Fail(TEXT("respect profile"));
        Agent.Act(*this,TEXT("stop"));
        Preset(3);
        Next(10);break;
    case 10:
    {
        if (Timer<.45) return;
        BeginDraft();SetPage(ELLPage::Assistant);
        auto Start=Box(FVector(180.,-130.,Ground),400.,400.,180.);
        Start.Pose.SetRotation(FRotator(0,33,0).Quaternion());
        Start.Pose.SetScale3D({1.25,1.1,1.});
        QABlock=Start.Shape.Id;
        QABaseline.Reset();QABaseline.Add(QABlock,Start);
        if (!Change(QABaseline,QABlock)) return Fail(TEXT("rotated starting deck"));
        Agent.Input=TEXT("从这里出发，建一个左侧绕回起点的回环，三段跳台，每段高差 25 cm，间隔 1.2 米");
        Agent.Request(*this);Next(11);break;
    }
    case 11:
    {
        if (!T || T->State!=EState::Preview || T->Steps.Num()!=9 || !T->Steps[0].Before.Contains(QABlock))
            return Fail(TEXT("anchor dependency"));
        QABaseline[QABlock].Pose.AddToTranslation({135.,60.,0.});
        if (!Change(QABaseline,QABlock))return Fail(TEXT("relocate start"));
        Agent.Act(*this,TEXT("allow"));
        if(T->State!=EState::Conflict || Design().Num()!=1)return Fail(TEXT("stale route applied"));
        Agent.Request(*this);
        Next(12);break;
    }
    case 12:
        if(!T || T->State!=EState::Preview || T->Steps.Num()!=9)return Fail(TEXT("replanned loop"));
        FrameBounds(T->Scope);
        Agent.Act(*this,TEXT("allow"));Next(13);break;
    case 13:
    {
        if(!T || T->State==EState::Conflict)return Fail(TEXT("loop commit"));
        if(!T->Final())return;
        const auto S=Design();
        if (S.Num()!=10 || !S[QABlock].Same(QABaseline[QABlock]))return Fail(TEXT("loop changed start"));
        const auto& Start=S[QABlock].Pose;
        const FTransform LoopFrame(Start.GetRotation(),Start.GetLocation());
        auto Trace=[this,&LoopFrame](double X,double Y)
        {
            FHitResult Hit;
            const FVector At=LoopFrame.TransformPosition({X,Y,0.});
            if (!Current()->LineTraceSingleByChannel(Hit,At+FVector(0,0,525),At-FVector(0,0,10),ECC_Pawn) ||
                !Hit.GetActor() || !Hit.GetActor()->IsA<ALLBlock>()) return -1.;
            return Hit.ImpactPoint.Z-At.Z;
        };
        // 起点宽 440、长 500，回程在局部 Y=-1000；去程三段均须留出净空。
        for (int I=1;I<=3;++I)
        {
            const double X=50.+I*520.;
            if (FMath::Abs(Trace(X,0.)-180.-25.*I)>.5 || Trace(X-260.,0.)>=0.)return Fail(TEXT("forward gaps"));
        }
        for(int I=0;I<=100;++I)
        {
            const double T0=I*.01;
            const double Top=Trace(1610.*T0,-1000.);
            if (Top<179. || Top>257. || FMath::Abs(Trace(0.,-1000.*T0)-180.)>1. ||
                FMath::Abs(Trace(1610.,-1000.*T0)-255.)>1.)
                return Fail(FString::Printf(TEXT("loop return floor %.2f at %d"),Top,I));
        }
        UE_LOG(LogTemp,Display,TEXT("LLQA loop 33 deg / scale 1.25 1.1 / 3x120 gaps / 303 return traces / old anchor rejected"));
        Next(14);break;
    }
    case 14:
        if(Timer<.55)return;
        Capture(TEXT("40-loop"));
        DropDraft();
        return TestExit(Design().IsEmpty() && !bQABadImage,TEXT("Chinese request / metric dimensions / animated steps / pause-edit-resume / rollback / capability-aware / loop"));
    case 8:
        if(Timer<.65)return;
        Capture(TEXT("23-agent-built"));
        DropDraft();
        TestExit(Design().IsEmpty() && !bQABadImage,TEXT("real built-in Agent / text only / 3 precise cubes / 120 cm gaps / discard clean"));
        break;
    }
}
