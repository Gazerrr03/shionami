#include "LLSession.h"
#include "Editor.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Engine/World.h"

/** 同一局依次换内角、同高接缝、断口、窄顶、压顶和空中抓边夹具。 */
void FLLSession::CheckAdvanced()
{
    auto* P=Walker.Get();
    const FVector At=P?P->GetActorLocation():FVector::ZeroVector;
    auto Next=[&](int To)
    {
        UE_LOG(LogTemp,Display,TEXT("LLQA advanced %d -> %d %s %s"),Stage,To,*At.ToString(),P?*P->TraversalHint():TEXT("editor"));
        Stage=To; Timer=0; QAFrames=0;
    };
    auto Fail=[&](const FString& Why)
    {
        if(GEditor->PlayWorld)GEditor->RequestEndPlayMap();
        TestExit(false,FString::Printf(TEXT("step=%d reason=%s at=%s notice=%s"),Stage,*Why,*At.ToString(),*Notice));
    };
    auto Fixture=[&](int Which)
    {
        FLLState S;
        auto Add=[&](FLLItem Item,bool Main=false)
        {
            if(Main)Item.Shape.Id=QABlock;
            S.Add(Item.Shape.Id,Item);
        };
        const double Depth=Which==2?45.:300.;
        Add(Box({Depth*.5,0,Ground},Depth,Which==1?200.:500.,Which==4?245.:180.),true);
        if(Which==0)Add(Box({-125,325,Ground},250,250,180));
        if(Which==1)
        {
            Add(Box({150,190,Ground},300,180,180));
            Add(Box({150,434,Ground},300,200,180));
        }
        if(Which==3)Add(Box({150,0,Ground+305},300,500,30));
        return Change(MoveTemp(S),QABlock);
    };
    if(Stage==0)
    {
        if(Timer<1.)return;
        QABlock=FGuid::NewGuid();
        if(!Fixture(0))return Fail(TEXT("inner fixture"));
        Spawn=FVector(-365,0,Ground);
        Preset(3); StartPlay();Next(5);return;
    }
    if(Stage==5)
    {
        if(!P || !P->GetController() || !P->GetCharacterMovement()->IsMovingOnGround())return;
        QARunner=P; QAStart=At;Next(1);return;
    }
    if(Stage==20)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if(bPending)Accept(false);
        return TestExit(!bQABadImage,TEXT("inside turn / cut protection / continuous seam / gap stops / narrow and overhead rejection / release / aerial grip"));
    }
    if(!P || QARunner.Get()!=P)return Fail(TEXT("pawn replaced"));
    auto AdvanceToWall=[&](int To)
    {
        P->Drive(1,0,false,false);
        if(P->IsHanging())Next(To);
        else if(Timer>3.)Fail(TEXT("no grip"));
    };
    auto ResetFixture=[&](int Index,int To)
    {
        if(P->IsTraversalBusy() || Timer<.55)return;
        if (FVector::Dist2D(At,Spawn)>2.) {RestartRun();return;}
        // 传送后的落地基座由下一次角色移动更新，必须等真正脱离旧支撑再替换。
        if (At.Z>QAStart.Z+2.) return;
        if(!Fixture(Index))return Fail(TEXT("change obstacle"));
        Next(To);
    };
    switch(Stage)
    {
    case 1: AdvanceToWall(2);break;
    case 2:
    {
        const auto Old=Live[QABlock];
        FLLShape A,B;
        FString Why;
        if(!Old.Shape.Slice(FVector::ZeroVector,FVector::RightVector,A,B,Why))return Fail(Why);
        auto Cut=Live;
        Cut.Remove(QABlock);Cut.Add(A.Id,{A,Old.Pose});Cut.Add(B.Id,{B,Old.Pose});
        if(Change(MoveTemp(Cut),A.Id) || !Live[QABlock].Same(Old) || !P->IsHanging())return Fail(TEXT("cut same grip"));
        SetMode(11);
        Next(3);break;
    }
    case 3:
        P->Drive(0,1,false,false);
        if(!P->IsHanging())return Fail(TEXT("inner not disabled"));
        if(Timer<2.)return;
        if(At.Y<144. || At.Y>167.)return Fail(TEXT("inside stop"));
        SetMode(11); Next(4);break;
    case 4:
        P->Drive(0,1,false,false);
        if(P->GetTraversalState()==TEXT("Turning"))QACorner=1;
        if(Timer>3.)return Fail(TEXT("no inner turn"));
        if(!P->IsHanging() || At.X>-128.)return;
        if(QACorner!=1 || FMath::Abs(At.Y-160.)>4.)return Fail(TEXT("bad inside path"));
        Capture(TEXT("17-inner"));
        P->Drive(0,0,true,false);
        Next(6);break;
    case 6:
        if(P->IsTraversalBusy())return;
        if(FVector::Dist2D(At,Spawn)>2. && At.Z<QAStart.Z+170.)return Fail(TEXT("inner mantle"));
        ResetFixture(1,7);break;
    case 7: AdvanceToWall(8);break;
    case 8:
        P->Drive(0,1,false,false);
        if(!P->IsHanging())return Fail(TEXT("discontinuous wall turn"));
        if(Timer<2.9)return;
        if(At.Y<265. || At.Y>281.)return Fail(TEXT("continuous seam / gap"));
        Capture(TEXT("18-break"));
        P->Drive(0,0,false,true); Next(9);break;
    case 9: ResetFixture(2,10);break;
    case 10:AdvanceToWall(11);break;
    case 11:
        P->Drive(0,0,true,false);
        if(!P->IsHanging() || !P->TraversalHint().Contains(TEXT("太窄")))return Fail(TEXT("narrow accepted"));
        if(Timer<.3)return;
        P->Drive(-1,0,false,false);Next(12);break;
    case 12:ResetFixture(3,13);break;
    case 13:AdvanceToWall(14);break;
    case 14:
        P->Drive(0,0,true,false);
        if(!P->IsHanging() || !P->TraversalHint().Contains(TEXT("受阻")))return Fail(TEXT("low roof accepted"));
        if(Timer<.4)return;
        Capture(TEXT("19-low"));
        P->Drive(0,0,false,true); Next(15);break;
    case 15:ResetFixture(4,16);break;
    case 16:
        if(At.X<-232.) {P->Drive(1,0,false,false);return;}
        P->Drive(1,0,true,false);Next(17);break;
    case 17:AdvanceToWall(18);break;
    case 18:
        P->Drive(0,0,true,false);
        if(!P->IsMantling())return Fail(TEXT("air mantle"));
        SetMode(2);Next(19);break;
    case 19:
        if(P->IsTraversalBusy() || P->IsConfigPending())return;
        if(At.Z<QAStart.Z+238. || P->ActiveProfile().bClimb)return Fail(TEXT("mantle changed in flight"));
        GEditor->RequestEndPlayMap();Next(20);break;
    }
}
