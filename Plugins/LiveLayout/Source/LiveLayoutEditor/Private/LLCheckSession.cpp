#include "LLSession.h"

#include "Editor.h"
#include "EngineUtils.h"
#include "Engine/World.h"
#include "Components/DynamicMeshComponent.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "FileHelpers.h"
#include "GameFramework/CharacterMovementComponent.h"

/** 使用隔离副本已有地图验证两次真正的关闭与重开。禁止从宿主直接调用保存。 */
void FLLSession::CheckSessions()
{
    auto* W=Level.Get();
    if(!bQA || !W || !FApp::IsUnattended() || !FPaths::ConvertRelativePathToFull(FPaths::ProjectDir()).Contains(TEXT("/Saved/Temp/LLStudioQA/")))return;
    auto Fail=[this](FString S){ TestExit(false,S+TEXT(" / ")+Notice); };
    auto Save=[&]()
    {
        return !GEditor->PlayWorld && W->GetOutermost()->GetName()==TEXT("/Game/AI_layout/level/NewMap") &&
            FEditorFileUtils::SaveMap(W,FPaths::ConvertRelativePathToFull(FPaths::ProjectContentDir()/TEXT("AI_layout/level/NewMap.umap")));
    };
    FString Error;
    const FString Expect=FLLRecords::Directory(W)/TEXT("expected.json");
    const auto ReadExpected=[&](FLLState& State)
    {
        auto Data=FLLRecords::Read(Expect);
        if (!Data) return false;
        for (const auto& Pair:Data->Values)
        {
            FLLItem Item;
            if (!FLLRecords::Decode(Pair.Value->AsObject(),Item) || !Data->HasField(Item.Shape.Id.ToString()))return false;
            State.Add(Item.Shape.Id,Item);
        }
        return true;
    };
    const auto WriteExpected=[&](const FLLState& S)
    {
        auto Data=MakeShared<FJsonObject>();
        for (const auto& It:S) Data->SetObjectField(It.Key.ToString(),FLLRecords::Encode(It.Value));
        return FLLRecords::Write(Expect,Data);
    };
    if (Stage==0)
    {
        if(Timer<1. || QAFrames<10)return;
        if(Suite==TEXT("Session"))
        {
            auto Initial=Box(FVector(220,0,Ground),640,450,220);
            Initial.Pose.SetRotation(FRotator(0,32,0).Quaternion());
            auto Slope=Box(FVector(900,600,Ground),430,530,145,true);
            auto Shape=Box(FVector(200,-790,Ground),500,520,162);
            Shape.Shape.Points={{-250,-260},{250,-260},{250,100},{80,100},{80,260},{-250,260}};
            auto Room=Box(FVector(900,-310,Ground),440,70,360);
            auto Cutter=Box(Room.Pose.GetLocation()+FVector(0,0,-6),145,130,266);
            if(!FLLModel::Combine(Room,Cutter,ELLSolid::Remove,Error))return Fail(Error);
            QABlock=Initial.Shape.Id;
            for(auto Piece:{Initial,Slope,Shape,Room}) QABaseline.Add(Piece.Shape.Id,Piece);
            if(!Change(QABaseline,QABlock))return Fail(TEXT("qa baseline change"));
            if(!Save())return Fail(TEXT("qa save map"));
            if(!WriteExpected(QABaseline))return Fail(TEXT("qa save expected"));
            StartPlay();Stage=1;Timer=0.;
            return;
        }
        if(!ReadExpected(QABaseline))return Fail(TEXT("read expected"));
        const auto Scene=FLLCommands::Snapshot(W);
        if(!FLLCommands::Changes(QABaseline,Scene).IsEmpty())return Fail(TEXT("actual map mismatch after reopen"));
        if (TActorIterator<ALLPlayCharacter>(W))return Fail(TEXT("player leaked into editor"));
        bool Ramp=false,Polygon=false,Hole=false,Split=false;
        for(auto& It:Scene)
        {
            const auto& Item=It.Value;
            auto* A=FLLCommands::Find(W,It.Key);
            if(!A || !A->Mesh()->GetMesh()->IsClosed() || !A->Mesh()->IsQueryCollisionEnabled())return Fail(TEXT("lost collision data"));
            const FVector Top=Item.Pose.TransformPosition(FVector(0,0,500));
            FHitResult Hit;
            if(Item.Shape.bRamp)
            {
                Ramp=W->LineTraceSingleByChannel(Hit,Top,Top-FVector(0,0,550),ECC_Pawn) &&
                    Hit.GetActor()==A && FMath::Abs(Hit.ImpactPoint.Z-Item.Pose.GetLocation().Z-Item.Shape.Height*.5)<.1 &&
                    Hit.ImpactNormal.Z>.8 && Hit.ImpactNormal.Y<-.1;
            }
            if(Item.Shape.Points.Num()==6) Polygon=W->LineTraceSingleByChannel(Hit,Top,Top-FVector(0,0,550),ECC_Pawn) &&
                Hit.GetActor()==A && FMath::Abs(Hit.ImpactPoint.Z-Item.Pose.GetLocation().Z-Item.Shape.Height)<.1;
            if(Item.Shape.Modifiers.Num())
            {
                const auto Center=Item.Pose.GetLocation()+FVector(0,0,120);
                Hole=!W->LineTraceSingleByChannel(Hit,Center-FVector(0,80,0),Center+FVector(0,80,0),ECC_Pawn);
            }
            if(FMath::IsNearlyEqual(Item.Shape.Height,190.) && FMath::Abs(Item.Pose.Rotator().Yaw-32.)<.001)Split=true;
        }
        if(!Ramp||!Polygon||!Hole) return Fail(FString::Printf(TEXT("reloaded geometry ramp=%d polygon=%d hole=%d"),Ramp,Polygon,Hole));
        if(Suite==TEXT("Readback"))
        {
            if(bPending || Scene.Num()!=5 || !Split) return Fail(TEXT("split or outstanding journal mismatch"));
            if(!bSpawnMarked || !StartAnchor.Support.IsValid() || StartAnchor.Support->Shape.Points.Num()!=6 ||
                FMath::Abs(SpawnLook.Yaw-42.)>.01 || FMath::Abs(Spawn.Z-Ground-187.)>.01)
                return Fail(TEXT("persistent start or anchor"));
            TestExit(true,TEXT("saved GUIDs, transforms, slope normals, holes, collision and retained start with no residual pawn or pending edits"));
            return;
        }
        if (!bPending || !Journal.bRestored || FLLCommands::Changes(Base,Live).Num()!=3) return Fail(TEXT("missing recovered trial"));
        FGuid Id;
        for (auto& Row:Scene) if(Row.Value.Shape.Points.Num()==6) Id=Row.Key;
        auto* A=FLLCommands::Find(W,Id);
        if(!A)return Fail(TEXT("lost moved target"));
        A->AddActorWorldOffset(FVector(30,0,0));
        const FVector Kept=A->GetActorLocation();
        Accept(true);
        if(!bPending || FLLCommands::Snapshot(W).Num()!=4) return Fail(TEXT("unsafe conflict acceptance"));
        TArray<FGuid> Ids=FLLCommands::Changes(Base,Live);Ids.Sort();Journal.Row=Ids.Find(Id);
        Review(false,true,true);
        if(!bPending || !Kept.Equals(A->GetActorLocation()) || !FMath::IsNearlyEqual(A->Shape.Height,187.))return Fail(TEXT("independent merge"));
        if(Journal.Group(Base,Live).Num()!=2) return Fail(TEXT("split group"));
        Stage=3;Timer=0.;return;
    }
    if(Stage==1)
    {
        if(!Walker.IsValid() || !Walker->GetCharacterMovement()->IsMovingOnGround())return;
        auto S=Live;
        auto Piece=S[QABlock];
        FLLShape Left,Right;
        const FVector A=Piece.Pose.TransformPosition(FVector(0,-450,220)),B=Piece.Pose.TransformPosition(FVector(0,450,220));
        if(!ALLBlock::Split(Piece.Shape,FVector2D(Piece.Pose.InverseTransformPosition(A)),
            FVector2D(Piece.Pose.InverseTransformPosition(B)),Left,Right)) return Fail(TEXT("rotated split"));
        S[QABlock].Shape=Left;
        S.Add(Right.Id,{Right,Piece.Pose});
        if(!Change(S,Right.Id))return Fail(TEXT("PIE split"));
        Grid=5.;
        for(int I=0;I<6;++I)Edit(TEXT("down"));
        if (Live[Right.Id].Shape.Height!=190.) return Fail(TEXT("PIE lower by 30"));
        for (auto& Row:S) if(Row.Value.Shape.Points.Num()==6) Chosen=Row.Key;
        Grid=25.;
        Edit(TEXT("up"));
        GEditor->RequestEndPlayMap(); Stage=2;Timer=0.;return;
    }
    if(Stage==2)
    {
        if(GEditor->PlayWorld || bPlaying || Timer<.5)return;
        if (!bPending || !FPaths::FileExists(Journal.File))return Fail(TEXT("durable journal"));
        TestExit(true,TEXT("rotated PIE split, lower 30cm, stopped before review with recovery file"));
        return;
    }
    if(Stage==3 && Timer>.6)
    {
        Capture(TEXT("restore"));
        const auto Old=FLLCommands::Snapshot(W);
        Review(false,true,false);
        const auto Resolved=FLLCommands::Snapshot(W);
        if(bPending||Resolved.Num()!=5|| !GEditor->UndoTransaction() || FLLCommands::Changes(Old,FLLCommands::Snapshot(W)).Num()
            || !GEditor->RedoTransaction() || FLLCommands::Changes(Resolved,FLLCommands::Snapshot(W)).Num())return Fail(TEXT("undo redo group"));
        for (const auto& It:Resolved) if(It.Value.Shape.Points.Num()==6)
        {
            Spawn=It.Value.Pose.TransformPosition(FVector(0,0,It.Value.Shape.Height));
            SpawnLook=FRotator(-12.,42.,0.);bSpawnMarked=true;
            AnchorStart(FLLCommands::Find(W,It.Key));
        }
        if(!WriteExpected(Resolved)||!Save()||!SaveStart())return Fail(TEXT("save reviewed"));
        TestExit(true,TEXT("real reopen, recovery, conflict rejection, merge, split group, undo redo, disk save"));
    }
}
