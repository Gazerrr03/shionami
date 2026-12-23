#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "Engine/SkeletalMesh.h"
#include "Components/SkeletalMeshComponent.h"
#include "EditorViewportClient.h"
#include "LevelEditor.h"
#include "SLevelViewport.h"
#include "GameFramework/InputSettings.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/WorldSettings.h"
#include "GameMapsSettings.h"
#include "FileHelpers.h"
#include "HAL/IConsoleManager.h"
#include "PlayInEditorDataTypes.h"

/** 仅在三个空白隔离宿主运行。普通 PIE 前后各一次，中间打开插件、试跑、采纳或舍弃、关闭各两轮。 */
void FLLSession::CheckHarness(float Delta)
{
    if(Stage<0)return;
    static FString ModeBefore,PawnBefore,ControllerBefore,DefaultMode;
    static TArray<FInputActionKeyMapping> Actions;
    static TArray<FInputAxisKeyMapping> Axes;
    static TWeakObjectPtr<UClass> LevelMode;
    static TWeakObjectPtr<UWorld> Host;
    static bool Immersive=false,Toolbar=false,Realtime=false,GameView=false;
    static FVector Viewpoint;
    static FRotator Look;
    static int Pass=0;
    static bool WithAssets=false;
    auto V=FModuleManager::LoadModuleChecked<FLevelEditorModule>("LevelEditor").GetFirstActiveLevelViewport();
    auto* W=GEditor->GetEditorWorldContext().World();
    const auto* Input=GetDefault<UInputSettings>();
    auto Fail=[&](FString Reason){ TestExit(false,FString::Printf(TEXT("stage=%d %s %s"),Stage,*Reason,*Notice)); };
    auto Step=[&](int Next)
    {
        UE_LOG(LogTemp,Display,TEXT("LLQA harness step %d -> %d pass=%d"),Stage,Next,Pass);
        Stage=Next;Timer=0.;
    };
    Timer+=FMath::Clamp(Delta,0.f,.25f);
    if(Timer>36.)return Fail(TEXT("timeout"));
    if (!W || !V || !V->GetActiveViewport() || V->GetActiveViewport()->GetSizeXY().X<128 || Timer<.35f)return;
    auto& Client=V->GetAssetViewportClient();
    if(Stage==0)
    {
        if(Timer<1.f || W->GetOutermost()->GetName()!=TEXT("/Engine/Maps/Entry"))return;
        if (IsOpen() || bPlaying || !FLLCommands::Snapshot(W).IsEmpty())return Fail(TEXT("unexpected activation"));
        if(FPaths::FileExists(FPaths::ProjectContentDir()/TEXT("AdvancedLocomotionV4/CharacterAssets/MannequinSkeleton/Meshes/AnimMan.uasset")))
            return Fail(TEXT("host ALS contamination"));
        WithAssets=!FParse::Param(FCommandLine::Get(),TEXT("LLNoAssets"));
        Host=UEditorLoadingAndSavingUtils::NewBlankMap(false);
        return Step(1);
    }
    if (W!=Host.Get() || !W->GetOutermost()->GetName().StartsWith(TEXT("/Temp/")))return Fail(TEXT("unexpected map"));
    auto CheckDefaults=[&]()
    {
        return Input->GetActionMappings()==Actions && Input->GetAxisMappings()==Axes &&
            UGameMapsSettings::GetGlobalDefaultGameMode()==DefaultMode && W->GetWorldSettings()->DefaultGameMode.Get()==LevelMode.Get();
    };
    auto Plain=[&]()
    {
        FRequestPlaySessionParams Params;
        Params.DestinationSlateViewport=V;
        Params.StartLocation=FVector(0,0,400);
        Params.StartRotation=FRotator::ZeroRotator;
        Params.bAllowOnlineSubsystem=false;
        GEditor->RequestPlaySession(Params);
    };
    if(Stage==1)
    {
        DefaultMode=UGameMapsSettings::GetGlobalDefaultGameMode();
        LevelMode=W->GetWorldSettings()->DefaultGameMode.Get();
        Actions=Input->GetActionMappings();
        Axes=Input->GetAxisMappings();
        if(FString(FApp::GetProjectName())!=TEXT("Whitebox") &&
            !Actions.ContainsByPredicate([](const FInputActionKeyMapping& A){return A.ActionName==TEXT("HostControl");}))
            return Fail(TEXT("host input fixture not found"));
        Plain();
        return Step(2);
    }
    if(Stage==2 || Stage==10)
    {
        UWorld* PIE=GEditor->PlayWorld;
        if(!PIE || !PIE->HasBegunPlay())return;
        auto* PC=PIE->GetFirstPlayerController();
        auto* GM=PIE->GetAuthGameMode();
        if (!PC || !GM || !PC->GetPawn())return;
        if (Walker.IsValid() || Cast<ALLPlayCharacter>(PC->GetPawn()) || bPlaying || IsOpen() || !CheckDefaults())
            return Fail(TEXT("plain play contaminated"));
        const auto Game=GM->GetClass()->GetPathName(), Pawn=PC->GetPawn()->GetClass()->GetPathName(), Controller=PC->GetClass()->GetPathName();
        UE_LOG(LogTemp,Display,TEXT("LLQA ordinary play GM=%s Pawn=%s PC=%s"),*Game,*Pawn,*Controller);
        if(Stage==2)
        {
            ModeBefore=Game;PawnBefore=Pawn;ControllerBefore=Controller;
            if(FString(FApp::GetProjectName())==TEXT("LLCppQA") && !Game.StartsWith(TEXT("/Script/LLCppQA.")))
                return Fail(TEXT("custom game mode was not active"));
        }
        else if(Game!=ModeBefore || Pawn!=PawnBefore || Controller!=ControllerBefore)return Fail(TEXT("ordinary play changed"));
        GEditor->RequestEndPlayMap();
        return Step(Stage==2?3:11);
    }
    if(Stage==3)
    {
        if (GEditor->PlayWorld || GEditor->IsPlaySessionRequestQueued() || V->IsPlayInEditorViewportActive())return;
        if (!CheckDefaults() || IsOpen())return Fail(TEXT("initial defaults"));
        Immersive=V->IsImmersive();Toolbar=V->IsViewportToolbarVisible();
        Realtime=Client.IsRealtime();GameView=Client.IsInGameView();Viewpoint=Client.GetViewLocation();Look=Client.GetViewRotation();
        if(!IConsoleManager::Get().ProcessUserConsoleInput(TEXT("LiveLayout.Open"),*GLog,W))return Fail(TEXT("open command"));
        return Step(4);
    }
    if(Stage==4)
    {
        if(!IsOpen())return;
        if (bPending || !EditorLight.Active() || !CheckDefaults() || !V->IsImmersive())return Fail(TEXT("open"));
        if(Pass==0)
        {
            auto Floor=Box(FVector(0,0,-30),3000,1900,30);
            auto Target=Box(FVector(580,0,0),350,350,130);
            QABlock=Target.Shape.Id;
            FLLState New;
            New.Add(Floor.Shape.Id,Floor);
            New.Add(Target.Shape.Id,Target);
            if(!Change(New,QABlock))return Fail(TEXT("create"));
        }
        auto* A=FLLCommands::Find(W,QABlock);
        if(!A || A->Shape.Height!=(Pass==0?130.:155.))return Fail(TEXT("retained session"));
        Spawn=FVector(-200,0,0);
        Preset(3);
        StartPlay();
        if(!bPlaying)return Fail(TEXT("start"));
        return Step(5);
    }
    if(Stage==5)
    {
        if (!Walker.IsValid())return;
        auto* Model=Walker->GetMesh()->GetSkeletalMeshAsset();
        if(!PlayLight.Active() || Walker->HasALS()!=WithAssets || (WithAssets && (!Model || !Model->GetPathName().StartsWith(TEXT("/LiveLayout/ALS4/")))))
            return Fail(TEXT("unexpected character"));
        QARunner=Walker;
        if(!Walker->HasBody())return Fail(TEXT("no third person runner"));
        const bool FirstBefore=Walker->IsFirstPerson();
        Walker->ToggleCamera();
        if(Walker->IsFirstPerson()==FirstBefore)return Fail(TEXT("camera toggle"));
        Walker->ToggleCamera();
        QAStart=Walker->GetActorLocation();
        Capture(Pass?TEXT("28-portable-b"):TEXT("27-portable-a"));
        return Step(6);
    }
    if (Stage==6)
    {
        if(!Walker.IsValid() || QARunner!=Walker)return Fail(TEXT("lost player"));
        Walker->Drive(1,0,false,false);
        if(Walker->GetActorLocation().X-QAStart.X<110.)return;
        Walker->Drive(0,0,false,false);
        FieldEdit();
        if(!bField)return Fail(TEXT("field view"));
        Chosen=QABlock;
        auto State=Design();
        if(!State.Contains(Chosen))return Fail(TEXT("lost target"));
        State[Chosen].Shape.Height+=25.;
        if(!Change(State,Chosen))return Fail(TEXT("edit"));
        FieldEdit();
        if (bField || QARunner!=Walker)return Fail(TEXT("possess"));
        GEditor->RequestEndPlayMap();
        return Step(7);
    }
    if (Stage==7)
    {
        if(GEditor->PlayWorld || bPlaying || V->IsPlayInEditorViewportActive())return;
        if(!bPending)return Fail(TEXT("no review"));
        Accept(Pass==0);
        auto* A=FLLCommands::Find(W,QABlock);
        if(bPending || !A || A->Shape.Height!=155.)return Fail(TEXT("edit not resolved"));
        Close();
        return Step(8);
    }
    if(Stage==8)
    {
        if (EditorLight.Active() || PlayLight.Active() || IsOpen() || !CheckDefaults() || Walker.IsValid() || FLLCommands::Snapshot(W).Num()!=2 ||
            V->IsImmersive()!=Immersive || V->IsViewportToolbarVisible()!=Toolbar || Client.IsRealtime()!=Realtime ||
            Client.IsInGameView()!=GameView || !Client.GetViewLocation().Equals(Viewpoint,.1) || !Client.GetViewRotation().Equals(Look,.05))
            return Fail(TEXT("host camera, input or editor state not restored"));
        ++Pass;
        if(Pass<2)return Step(3);
        Plain();
        return Step(10);
    }
    if(Stage==11 && !GEditor->PlayWorld)
    {
        if(!CheckDefaults())return Fail(TEXT("settings"));
        if(bQABadImage)return Fail(TEXT("viewport contrast or capture"));
        TestExit(true,FString::Printf(TEXT("project=%s cycles=%d pluginALS=%d ordinary=%s %s; viewport, input, map OK"),
            FApp::GetProjectName(),Pass,int(WithAssets),*ModeBefore,*PawnBefore));
    }
}
