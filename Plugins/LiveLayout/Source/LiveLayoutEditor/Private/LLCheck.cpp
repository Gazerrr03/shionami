#include "LLSession.h"
#include "Editor.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/World.h"
#include "Framework/Application/SlateApplication.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/Controller.h"
#include "GameFramework/PlayerController.h"
#include "InputKeyEventArgs.h"
#include "LevelEditor.h"
#include "SLevelViewport.h"
#include "ImageUtils.h"
#include "Misc/FileHelper.h"
#include "Misc/PackageName.h"
#include "Misc/Paths.h"
#include "UnrealClient.h"
#include "Widgets/SWindow.h"

/** 在隔离验收副本中截取实际视口与覆盖界面。窗口不可见时尝试直接读视口。 */
void FLLSession::Capture(const FString& File)
{
    if (!bQA) return;
    TArray<FColor> Pixels;
    FIntVector Size(0, 0, 0);
    auto Overlay = bField ? FieldPanel : bPlaying && PlayPanel.IsValid() ? PlayPanel : Panel;
    if (!Overlay && Suite==TEXT("ReturnUE"))
        Overlay=FModuleManager::LoadModuleChecked<FLevelEditorModule>("LevelEditor").GetFirstActiveLevelViewport();
    bool bCaptured = false;
    if (Overlay && FSlateApplication::IsInitialized())
    {
        auto& App = FSlateApplication::Get();
        if (auto Window = App.FindWidgetWindow(Overlay.ToSharedRef()))
            bCaptured = App.TakeScreenshot(Window.ToSharedRef(), Pixels, Size);
    }
    if (!bCaptured)
    {
        Pixels.Reset();
        if (auto V = View.Pin(); V && V->GetActiveViewport())
        {
            auto* VP = V->GetActiveViewport();
            const FIntPoint D = VP->GetSizeXY();
            Size = FIntVector(D.X, D.Y, 0);
            bCaptured = VP->ReadPixels(Pixels);
        }
    }
    bool bWritten = false;
    if (bCaptured && Size.X > 100 && Size.Y > 100 && Pixels.Num() >= Size.X * Size.Y)
    {
        if(Suite==TEXT("Harness"))
        {
            // 检查视口中央，不让能读到 HUD 掩盖全黑或曝光溢出的三维画面。
            int64 Sum=0,Count=0,Good=0;
            int Low=255,High=0;
            for(int Y=Size.Y/4;Y<Size.Y*3/4;Y+=3)for(int X=Size.X/4;X<Size.X*3/4;X+=3)
            {
                const int L=Pixels[Y*Size.X+X].G;
                Sum+=L;++Count;
                if (L>10 && L<245)++Good;
                Low=FMath::Min(Low,L);High=FMath::Max(High,L);
            }
            UE_LOG(LogTemp,Display,TEXT("LLQA viewport image=%s luminance=%lld usable=%lld%% range=%d..%d"),*File,Sum/Count,Good*100/Count,Low,High);
            bQABadImage|=Good*100/Count<40 || High-Low<30;
        }
        auto Write=[File,Size,Raw=MoveTemp(Pixels)]() mutable
        {
            for(auto& Color:Raw)Color.A=255;
            TArray64<uint8> PNG;
            FImageUtils::PNGCompressImageArray(Size.X,Size.Y,TArrayView64<const FColor>(Raw.GetData(),Size.X*Size.Y),PNG);
            const FString Path=FPaths::ProjectLogDir()/(TEXT("LLQA-")+File+TEXT(".png"));
            const bool bSaved=PNG.Num()>0 && FFileHelper::SaveArrayToFile(PNG,*Path);
            UE_LOG(LogTemp,Display,TEXT("LLQA image=%s size=%dx%d saved=%d"),*File,Size.X,Size.Y,bSaved);
            return bSaved;
        };
        // 截取的仍是当前 Slate 帧，不能把几百毫秒的 PNG 压缩算成按键前的跑动。
        if(bPlaying && !bField && (Suite==TEXT("CourseTools") || Suite==TEXT("Course") || Suite==TEXT("Branches")))
        {
            if(PendingQAShots.Num()>=8)
            {
                bQABadImage=true;
                UE_LOG(LogTemp,Error,TEXT("LLQA screenshot queue full %s"),*File);
                return;
            }
            UE_LOG(LogTemp,Display,TEXT("LLQA image queued %s %dx%d"),*File,Size.X,Size.Y);
            PendingQAShots.Add(MoveTemp(Write));
            return;
        }
        bWritten=Write();
    }
    bQABadImage |= !bWritten;
    if(!bWritten)UE_LOG(LogTemp,Error,TEXT("LLQA capture failed %s"),*File);
}

/** 每个场景单独判断。不同测试有重名步骤，直接驱动角色时不能又读一次键盘。 */
bool FLLSession::UsesQAController() const
{
    if (Suite==TEXT("PlayChat") || Suite==TEXT("PlayVision") || Suite==TEXT("PlayQuick"))return true;
    if (Suite==TEXT("CoursePause") || Suite==TEXT("CourseReturn"))return true;
    if (Suite==TEXT("Studio")) return Stage>=32 && Stage<=35; // 重跑后 W、瞄准、E 与 Z
    if (Suite==TEXT("CourseTools"))
        return (Stage>=32 && Stage<=35) || Stage==37 || (Stage>=41 && Stage<=50) || (Stage>=52 && Stage<=67);
    return false;
}

/** 只通过实际编辑命令、角色输入和引擎帧推进验收，不强改角色坐标或模拟回执。 */
void FLLSession::CheckQA(float Delta)
{
    if (!bQA || !GEditor || Stage < 0) return;
    const double Now = FPlatformTime::Seconds();
    if (QAClock <= 0.) QAClock = Now;
    Timer += FMath::Clamp(Delta, 0.f, .2f);
    ++QAFrames;
    auto* P = Walker.Get();
    auto* W = Level.Get();
    const auto Advance = [this, P](int32 Next)
    {
        UE_LOG(LogTemp, Display, TEXT("LLQA stage=%d -> %d time=%.2f state=%s at=%s"), Stage, Next,
            Timer, P ? *P->GetTraversalState() : TEXT("editor"), P ? *P->GetActorLocation().ToString() : TEXT("-"));
        Stage = Next;
        Timer = 0.f;
        QAFrames = 0;
    };
    const auto Fail = [this, P](const TCHAR* Why)
    {
        UE_LOG(LogTemp, Error, TEXT("LLQA FAIL stage=%d reason=%s notice=%s state=%s at=%s"), Stage, Why,
            *Notice, P ? *P->GetTraversalState() : TEXT("editor"), P ? *P->GetActorLocation().ToString() : TEXT("-"));
        Capture(TEXT("failure"));
        if (GEditor->PlayWorld) GEditor->RequestEndPlayMap();
        Stage = 99;
        Timer = 0.f;
    };
    if (Stage == 99)
    {
        if (!GEditor->PlayWorld || Timer > 4.f)
        {
            Stage = -1;
            FPlatformMisc::RequestExit(false);
        }
        return;
    }
    if (Suite==TEXT("ReturnUE"))
    {
        if (Timer>15.f || Now-QAClock>90.) return Fail(TEXT("return to UE timeout"));
        CheckInteraction();
        return;
    }
    if (!W || W->GetOutermost()->GetName() != TEXT("/Game/AI_layout/level/NewMap"))
        return Fail(TEXT("wrong QA world"));
    if(Suite==TEXT("PlayChat") || Suite==TEXT("PlayVision") || Suite==TEXT("PlayQuick"))
    {
        if(Now-QAClock>175.)return Fail(TEXT("play chat timeout"));
        CheckPlayChat();return;
    }
    if(Suite==TEXT("CodexRoute") || Suite==TEXT("CodexAuto"))
    {
        if(Now-QAClock>175.)return Fail(TEXT("codex timeout"));
        CheckCodexRoute();return;
    }
    if(Suite==TEXT("Agent") || Suite==TEXT("Assistant"))
    {
        if(Now-QAClock>175.)return Fail(TEXT("assistant timeout"));
        CheckAssistant();return;
    }
    if(Suite==TEXT("MCP"))
    {
        if(Now-QAClock>100.)return Fail(TEXT("MCP timeout"));
        CheckMCP();return;
    }
    if (Suite==TEXT("Course") || Suite==TEXT("Branches") || Suite==TEXT("CourseTools"))
    {
        if(Now-QAClock>2200. || Timer>(Stage==5?95.f:60.f))return Fail(TEXT("course timeout"));
        if(Stage<5 || (Stage>=10 && Stage<=18 && Suite==TEXT("CourseTools")))CheckInteraction();
        else if(Suite==TEXT("CourseTools"))CheckCourseTools();
        else CheckCourse();
        return;
    }
    if (Now - QAClock > 240. || Timer > (Stage == 5 ? 45.f : 18.f))
        return Fail(TEXT("timeout"));
    if (Suite==TEXT("Studio") && Stage >= 6 && Stage <= 17 && (!P || !P->GetController() || P->GetWorld() != GEditor->PlayWorld))
        return Fail(TEXT("lost player or world"));

    auto Send = [&](const FKey& Key, bool bDown)
    {
        auto* PC = P ? Cast<APlayerController>(P->GetController()) : nullptr;
        if (PC && View.IsValid()) PC->InputKey(FInputKeyEventArgs(View.Pin()->GetActiveViewport(),FInputDeviceId::CreateFromInternalId(0),
            Key,bDown?IE_Pressed:IE_Released,bDown?1.f:0.f,false,FPlatformTime::Cycles64()));
    };
    if (Suite==TEXT("Session") || Suite==TEXT("Reopen") || Suite==TEXT("Readback"))
    {
        CheckSessions();return;
    }
    if (Suite==TEXT("Profile") || Suite==TEXT("Prefs")) { CheckProfile();return; }
    if (Suite==TEXT("Advanced")) { CheckAdvanced();return; }
    if (Suite==TEXT("Publish")) { CheckPublish();return; }
    if (Suite==TEXT("Tasks")) { CheckTasks();return; }
    if (Suite==TEXT("Terrain")) { CheckTerrain();return; }
    if (Suite==TEXT("Journey")) { CheckJourney();return; }
    if (Suite==TEXT("Performance")) { CheckPerformance();return; }
    if (Suite==TEXT("Route")) { CheckRoute();return; }
    if (Suite==TEXT("Interaction") || Suite==TEXT("Workspace")) {CheckInteraction();return;}
    if (Suite==TEXT("CoursePause") || Suite==TEXT("CourseResume") || Suite==TEXT("CourseReturn")) {CheckCourseRecovery();return;}
    if (Suite==TEXT("DraftRun") || Suite==TEXT("DraftRecover")) {CheckDraftRun();return;}
    if (Suite==TEXT("Draft")) { CheckDraft();return; }
    if (Suite==TEXT("Stash") || Suite==TEXT("Restore")) { CheckStash();return; }
    if (Suite==TEXT("Model"))
    {
        if (Timer>1.f && QAFrames>=6) CheckModel();
        return;
    }
    switch (Stage)
    {
    case 0:
    {
        if (Timer < 2. || QAFrames < 8) return;
        if (GEditor->PlayWorld || !FLLCommands::Snapshot(W).IsEmpty()) return Fail(TEXT("expected clean QA map"));
        Capture(TEXT("01-editor"));
        // 走与 Slate 鼠标事件相同的屏幕投射、吸附及拖动逻辑。
        Tool(ELLTool::Box);
        Pointer(FVector2D(.42,.45),0);
        Pointer(FVector2D(.56,.52),1);
        Pointer(FVector2D(.56,.52),2);
        if (!Selected() || FLLCommands::Snapshot(W).Num() != 1) return Fail(TEXT("viewport drag"));
        Tool(ELLTool::Pick);
        const FVector Before = Selected()->GetActorLocation();
        Pointer(FVector2D(.49,.46),0);
        Pointer(FVector2D(.58,.51),1);
        Pointer(FVector2D(.58,.51),2);
        if (!Selected() || Selected()->GetActorLocation().Equals(Before,1.)) return Fail(TEXT("viewport move"));
        Edit(TEXT("undo"));
        Edit(TEXT("undo"));
        if (!FLLCommands::Snapshot(W).IsEmpty()) return Fail(TEXT("undo drag"));
        Tool(ELLTool::Path);
        Anchor = FVector(0,0,Ground);
        Points = {{0,0},{400,0},{400,180},{240,180},{240,400},{0,400}};
        BuildOutline();
        if (!Selected() || Selected()->Shape.Points.Num()!=6) return Fail(TEXT("concave extrusion"));
        Edit(TEXT("undo"));
        Edit(TEXT("redo"));
        if (!Selected() || Selected()->Shape.Points.Num()!=6) return Fail(TEXT("redo outline"));
        Edit(TEXT("undo"));
        UE_LOG(LogTemp,Display,TEXT("LLQA viewport drag, move, concave outline, redo PASS"));
        const FLLItem Piece = Box(FVector(0, 0, Ground), 460., 300., 148.);
        FLLState Single;
        Single.Add(Piece.Shape.Id, Piece);
        if (!Change(Single, Piece.Shape.Id)) return Fail(TEXT("create"));
        QAEdited = Single;
        Advance(1);
        break;
    }
    case 1:
    {
        if (Timer < .25) return;
        if (FLLCommands::Changes(QAEdited, FLLCommands::Snapshot(W)).Num() || !QAEdited.Contains(Chosen))
            return Fail(TEXT("created shape"));
        FLLItem Left = QAEdited[Chosen], Right = Left;
        if (!ALLBlock::Split(QAEdited[Chosen].Shape, FVector2D(0, -400), FVector2D(0, 400), Left.Shape, Right.Shape)
            || Left.Shape.Id != Chosen || Left.Shape.Id == Right.Shape.Id) return Fail(TEXT("split identity"));
        FLLState Both;
        Both.Add(Left.Shape.Id, Left);
        Both.Add(Right.Shape.Id, Right);
        if (!Change(Both, Right.Shape.Id) || FLLCommands::Changes(Both, FLLCommands::Snapshot(W)).Num())
            return Fail(TEXT("split commit"));
        Advance(2);
        break;
    }
    case 2:
        if (Timer < .4) return;
        Capture(TEXT("02-cut"));
        if (!GEditor->UndoTransaction() || FLLCommands::Changes(QAEdited, FLLCommands::Snapshot(W)).Num())
            return Fail(TEXT("undo split"));
        Advance(3);
        break;
    case 3:
        if (Timer < .25) return;
        if (!GEditor->UndoTransaction() || !FLLCommands::Snapshot(W).IsEmpty()) return Fail(TEXT("undo create"));
        Chosen.Invalidate();
        Sample();
        QABlock = Chosen;
        QABaseline = FLLCommands::Snapshot(W);
        if (!QABaseline.Contains(QABlock) || !FMath::IsNearlyEqual(QABaseline[QABlock].Shape.Height, 180.))
            return Fail(TEXT("sample platform"));
        Home();
        Advance(4);
        break;
    case 4:
        if (Timer < 1. || QAFrames < 5) return;
        Capture(TEXT("03-sample"));
        StartPlay();
        Advance(5);
        break;
    case 5:
        if (!P || !P->GetController() || !P->GetCharacterMovement()->IsMovingOnGround()) return;
        if (FLLCommands::Changes(QABaseline, FLLCommands::Snapshot(P->GetWorld())).Num())
            return Fail(TEXT("PIE did not preserve design identities"));
        if (!P->HasALS() && (FPackageName::DoesPackageExist(TEXT("/LiveLayout/ALS4/CharacterAssets/MannequinSkeleton/Meshes/AnimMan")) ||
            FPackageName::DoesPackageExist(TEXT("/Game/AdvancedLocomotionV4/CharacterAssets/MannequinSkeleton/Meshes/AnimMan"))))
            return Fail(TEXT("ALS incomplete"));
        UE_LOG(LogTemp, Display, TEXT("LLQA HasALS=%d"), P->HasALS());
        QAStart = P->GetActorLocation();
        QAPeak = QAStart.Z;
        P->GetController()->SetControlRotation(FRotator(-10, 0, 0));
        if (RunConfig.bSprint) SetMode(0);
        if (RunConfig.bJump) SetMode(1);
        if (RunConfig.bClimb) SetMode(2);
        if (RunConfig.bSprint || RunConfig.bJump || RunConfig.bClimb) return Fail(TEXT("disable abilities"));
        P->Drive(0, 0, true, false);
        Advance(6);
        break;
    case 6:
        if (P->IsTraversalBusy() || P->GetActorLocation().Z > QAStart.Z + 8.) return Fail(TEXT("jump while disabled"));
        if (Timer < 1.1 || QAFrames < 5) return;
        Capture(TEXT("04-play"));
        SetMode(0);
        SetMode(1);
        if (!RunConfig.bSprint || !RunConfig.bJump || RunConfig.bClimb) return Fail(TEXT("restore sprint and jump"));
        if (P->HasALS()) P->ToggleCamera();
        Advance(7);
        break;
    case 7:
        if (Timer < .6 || QAFrames < 4) return;
        if (!P->IsFirstPerson()) return Fail(TEXT("first person"));
        Capture(TEXT("05-eyes"));
        if (P->HasALS()) P->ToggleCamera();
        Advance(8);
        break;
    case 8:
        if (Timer < .5) return;
        if (P->HasALS() && P->IsFirstPerson()) return Fail(TEXT("third person"));
        P->Drive(.35f, 0, true, false);
        Advance(9);
        break;
    case 9:
        QAPeak = FMath::Max(QAPeak, P->GetActorLocation().Z);
        P->Drive(.35f, 0, false, false);
        if (QAPeak < QAStart.Z + 45. || !P->GetCharacterMovement()->IsMovingOnGround()) return;
        UE_LOG(LogTemp, Display, TEXT("LLQA jump=%.1f cm"), QAPeak - QAStart.Z);
        Advance(10);
        break;
    case 10:
        P->Drive(1, 0, false, false);
        if (P->GetActorLocation().X < -192.) return;
        Advance(11);
        break;
    case 11:
        P->Drive(1, 0, false, false);
        if (P->IsTraversalBusy()) return Fail(TEXT("climb while disabled"));
        if (Timer < .3) return;
        SetMode(2);
        if (!RunConfig.bClimb) return Fail(TEXT("restore climb"));
        Advance(12);
        break;
    case 12:
        P->Drive(1, 0, false, false);
        if (!P->IsHanging()) return;
        QASide = P->GetActorLocation().Y;
        Advance(13);
        break;
    case 13:
        if (!P->IsHanging()) return Fail(TEXT("grip lost"));
        if (Timer < .45) return;
        if (P->HasALS())
        {
            const FVector L=P->GetMesh()->GetSocketLocation(TEXT("hand_l"));
            const FVector R=P->GetMesh()->GetSocketLocation(TEXT("hand_r"));
            const FVector A(-149,QASide-22.,Ground+184.),B(-149,QASide+22.,Ground+184.);
            const double Miss=FMath::Max(FVector::Dist(L,A),FVector::Dist(R,B));
            UE_LOG(LogTemp,Display,TEXT("LLQA grip left=%s right=%s error=%.2f cm"),*L.ToString(),*R.ToString(),Miss);
            if (Miss>3.) return Fail(TEXT("ALS wrists do not rest on the lip"));
            const auto Ankle=P->GetMesh()->GetSocketLocation(TEXT("foot_r"));
            const auto Knee=P->GetMesh()->GetSocketLocation(TEXT("calf_r"));
            UE_LOG(LogTemp,Display,TEXT("LLQA ALS ankle=%s knee=%s"),*Ankle.ToString(),*Knee.ToString());
            if (Ankle.Z<Ground+40. || Knee.X>-153. || Ankle.X>-166.) return Fail(TEXT("feet not braced against wall"));
        }
        Capture(TEXT("06-grip"));
        Chosen = QABlock;
        Edit(TEXT("up"));
        if (FLLCommands::Changes(QABaseline, FLLCommands::Snapshot(P->GetWorld())).Num())
            return Fail(TEXT("grip was editable"));
        Advance(14);
        break;
    case 14:
    {
        // 从西侧沿 +Y 移动，转过西北外角后同一右移输入必须改沿 +X。
        P->Drive(0, 1, false, false);
        const FVector At = P->GetActorLocation();
        if (P->GetTraversalState() == TEXT("Turning"))
        {
            if (QACorner == 0 || At.Y < 272.) return Fail(TEXT("turn started before the corner"));
            if (QACorner == 1)
            {
                UE_LOG(LogTemp, Display, TEXT("LLQA outer corner started at=%s"), *At.ToString());
                QACorner = 2;
            }
            if (QACorner == 2 && At.Y > 298.)
            {
                Capture(TEXT("06b-turn"));
                QACorner = 3;
            }
            return;
        }
        if (!P->IsHanging()) return Fail(TEXT("shimmy lost grip"));
        if (P->HasALS() && QACorner<2 && At.Y-QASide>45. && At.Y<205.)
        {
            const FVector L=P->GetMesh()->GetSocketLocation(TEXT("hand_l"));
            const FVector R=P->GetMesh()->GetSocketLocation(TEXT("hand_r"));
            QAMinHands=FMath::Min(QAMinHands,R.Y-L.Y);
            QAMaxHands=FMath::Max(QAMaxHands,R.Y-L.Y);
            QAWristLift=FMath::Max(QAWristLift,FMath::Abs(L.Z-R.Z));
            if (FMath::Abs(FMath::Min(L.Z,R.Z)-Ground-184.)>4.) return Fail(TEXT("lost both hand contacts"));
        }
        if (QACorner == 0 && At.Y >= QASide + 70.)
        {
            QACorner = 1;
            UE_LOG(LogTemp, Display, TEXT("LLQA shimmy=%.1f cm"), At.Y - QASide);
        }
        if (QACorner < 2 || At.X < -62.) return;
        const double Yaw = P->GetController()->GetControlRotation().Yaw;
        if (FMath::Abs(At.Y - 315.) > 3. || FMath::Abs(FRotator::NormalizeAxis(Yaw + 90.)) > 3.)
            return Fail(TEXT("turn did not reach the new side"));
        UE_LOG(LogTemp, Display, TEXT("LLQA outer corner completed yaw=%.1f at=%s"), Yaw, *At.ToString());
        if (P->HasALS())
        {
            const FVector L=P->GetMesh()->GetSocketLocation(TEXT("hand_l"));
            const FVector R=P->GetMesh()->GetSocketLocation(TEXT("hand_r"));
            UE_LOG(LogTemp,Display,TEXT("LLQA shimmy span=%.1f..%.1f lift=%.1f corner L=%s R=%s"),
                QAMinHands,QAMaxHands,QAWristLift,*L.ToString(),*R.ToString());
            if (QAMaxHands-QAMinHands<22. || QAWristLift<3. || FMath::Max(FMath::Abs(L.Y-274.),FMath::Abs(R.Y-274.))>5.)
                return Fail(TEXT("hands did not alternate or failed to follow the turned wall"));
        }
        Capture(TEXT("06c-new-side"));
        P->Drive(0, 0, true, false);
        if (!P->IsMantling()) return Fail(TEXT("mantle refused"));
        Advance(15);
        break;
    }
    case 15:
        if (P->IsTraversalBusy()) return;
        if (P->GetActorLocation().Z < QAStart.Z + 168. || FMath::Abs(P->GetActorLocation().Y - 230.) > 4.)
            return Fail(TEXT("mantle landing"));
        P->GetController()->SetControlRotation(FRotator(-15, 0, 0));
        Advance(16);
        break;
    case 16:
        if (Timer < .55) return;
        Capture(TEXT("07-platform"));
        Chosen = QABlock;
        Edit(TEXT("up"));
        if (FLLCommands::Changes(QABaseline, FLLCommands::Snapshot(P->GetWorld())).Num())
            return Fail(TEXT("floor was editable"));
        Advance(17);
        break;
    case 17:
        if (P->GetActorLocation().X > -480.)
        {
            P->Drive(-1, 0, false, false);
            return;
        }
        P->Drive(0, 0, false, false);
        if (P->IsTraversalBusy() || P->GetVelocity().Size() > 10.) return;
        Chosen = QABlock;
        Edit(TEXT("up"));
        QAEdited = FLLCommands::Snapshot(P->GetWorld());
        if (!QAEdited.Contains(QABlock) || FLLCommands::Changes(QABaseline, QAEdited).Num() != 1 ||
            QAEdited[QABlock].Shape.Height <= QABaseline[QABlock].Shape.Height ||
            FLLCommands::Changes(QABaseline, FLLCommands::Snapshot(W)).Num())
            return Fail(TEXT("live height or PIE isolation"));
        Advance(18);
        break;
    case 18:
        if (Timer < .6) return;
        Capture(TEXT("08-live"));
        FieldEdit();
        if (!bField) return Fail(TEXT("switch to build"));
        QAStart = P->GetActorLocation();
        Advance(30);
        break;
    case 30:
        if (Timer < .6) return;
        Tool(ELLTool::Box);
        Pointer(FVector2D(.56,.32),0);
        Pointer(FVector2D(.61,.4),1);
        Pointer(FVector2D(.61,.4),2);
        if (FLLCommands::Snapshot(P->GetWorld()).Num() != QAEdited.Num()+1) return Fail(TEXT("field build"));
        Advance(31);
        break;
    case 31:
        if (Timer < .5) return;
        Capture(TEXT("08b-field"));
        Edit(TEXT("undo"));
        if (!FLLCommands::Changes(QAEdited, FLLCommands::Snapshot(P->GetWorld())).IsEmpty()) return Fail(TEXT("field undo"));
        FieldEdit();
        if (bField || !QAStart.Equals(P->GetActorLocation(),5.)) return Fail(TEXT("resume position"));
        RestartRun();
        if (FVector::Dist2D(P->GetActorLocation(), Spawn) > 5.) return Fail(TEXT("restart"));
        UE_LOG(LogTemp,Display,TEXT("LLQA field editing, undo, same pawn, restart PASS"));
        Send(EKeys::W,true);
        Advance(32);
        break;
    case 32:
        if (Timer < .45) return;
        Send(EKeys::W,false);
        if (P->GetActorLocation().X < Spawn.X + 40.) return Fail(TEXT("W input"));
        Advance(33);
        break;
    case 33:
        if (Timer < .4) return;
        if (Chosen!=QABlock) return Fail(TEXT("aim trace"));
        Send(EKeys::E,true);
        Advance(34);
        break;
    case 34:
        if (Timer < .25) return;
        Send(EKeys::E,false);
        if (Live[QABlock].Shape.Height!=QAEdited[QABlock].Shape.Height+Grid) return Fail(TEXT("E live edit"));
        Send(EKeys::Z,true);
        Advance(35);
        break;
    case 35:
        if (Timer < .25) return;
        Send(EKeys::Z,false);
        if (!FLLCommands::Changes(QAEdited,Live).IsEmpty()) return Fail(TEXT("Z live undo"));
        UE_LOG(LogTemp,Display,TEXT("LLQA player controller W, aim, E, Z PASS"));
        GEditor->RequestEndPlayMap();
        Advance(19);
        break;
    case 19:
        if (GEditor->PlayWorld || bPlaying || Timer < .5) return;
        if (!bPending) return Fail(TEXT("missing pending change"));
        Capture(TEXT("09-review"));
        Accept(true);
        Advance(20);
        break;
    case 20:
        if (Timer < .5) return;
        if (bPending || FLLCommands::Changes(QAEdited, FLLCommands::Snapshot(W)).Num())
            return Fail(TEXT("editor writeback"));
        Capture(TEXT("10-applied"));
        if (!GEditor->UndoTransaction()) return Fail(TEXT("undo writeback refused"));
        Advance(21);
        break;
    case 21:
        if (Timer < .4) return;
        if (FLLCommands::Changes(QABaseline, FLLCommands::Snapshot(W)).Num()) return Fail(TEXT("undo writeback mismatch"));
        if (bQABadImage) return Fail(TEXT("missing screenshot"));
        UE_LOG(LogTemp, Display, TEXT("LLQA PASS blocks=%d jump=%.1f height=%.1f->%.1f elapsed=%.1f"),
            QABaseline.Num(), QAPeak - QAStart.Z, QABaseline[QABlock].Shape.Height, QAEdited[QABlock].Shape.Height, Now - QAClock);
        Stage = -1;
        FPlatformMisc::RequestExit(false);
        break;
    default:
        Fail(TEXT("invalid stage"));
        break;
    }
}
