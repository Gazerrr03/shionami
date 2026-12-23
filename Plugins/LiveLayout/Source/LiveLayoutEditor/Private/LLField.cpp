#include "LLSession.h"
#include "LLPlayUI.h"
#include "Camera/CameraActor.h"
#include "Camera/CameraComponent.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Engine/GameViewportClient.h"
#include "EngineUtils.h"
#include "Editor.h"
#include "Misc/ConfigCacheIni.h"
#include "Framework/Application/SlateApplication.h"

// 只有主动发起的试跑副本应用宿主的排除项。原关卡与普通播放保持不变。
void FLLSession::PreparePlayWorld(const FActorsInitializedParams& Args)
{
    UWorld* W = Args.World;
    if (!bPlaying || !W || W->WorldType != EWorldType::PIE || !Level.IsValid() ||
        UWorld::RemovePIEPrefix(W->GetOutermost()->GetName()) != Level->GetOutermost()->GetName()) return;
    FString SkipClass;
    if (!GConfig->GetString(TEXT("LiveLayout"), TEXT("SkipPlayActor"), SkipClass, GEditorIni) || SkipClass.IsEmpty()) return;
    for (TActorIterator<AActor> It(W); It; ++It)
        if (It->GetClass()->GetPathName() == SkipClass)
        {
            UE_LOG(LogTemp,Display,TEXT("LiveLayout PIE excluded %s"), *It->GetName());
            W->DestroyActor(*It,false,false);
        }
}

void FLLSession::Preset(int Index)
{
    RunConfig=FLLProfile::Preset(Index);
    ApplySettings();
    Report(FString::Printf(TEXT("已选择%s%s"),*FLLProfile::Title(Index),
        Walker.IsValid() && Walker->IsConfigPending()?TEXT("，落稳后生效"):TEXT("")));
}

void FLLSession::RestartRun()
{
    if (!Walker.IsValid() || !Walker->GetController() || !Current()) return;
    if (!Walker->CanRestartRun()) { Report(TEXT("请先松开边缘或完成当前动作")); return; }
    FollowStart(Current());
    FHitResult Floor;
    const FCollisionQueryParams Params(SCENE_QUERY_STAT(LLRestart),true,Walker.Get());
    if (!Current()->LineTraceSingleByChannel(Floor,Spawn+FVector(0,0,35),Spawn-FVector(0,0,350),ECC_Visibility,Params)
        || Floor.ImpactNormal.Z < .65 || Current()->OverlapBlockingTestByChannel(Floor.ImpactPoint+FVector(0,0,94),
            FQuat::Identity,ECC_Pawn,FCollisionShape::MakeCapsule(34,88),Params))
    { Report(TEXT("起点已被占用，请在现场编辑中重新选点")); return; }
    RunReport.Interrupt(TEXT("restart"));
    Course.ResetGuide();
    Walker->RestartAt(Floor.ImpactPoint+FVector(0,0,94),FRotator(0,SpawnLook.Yaw,0));
    Walker->GetController()->SetControlRotation(SpawnLook);
    if (bField) SavedLook=SpawnLook;
    Report(TEXT("回到起点，现场修改已保留"));
    // 重跑后马上就能抵达第一道断口，不能让上一条回执挡住新动作的提示。
    NoticeTime=FPlatformTime::Seconds()+.95;
}

// 把视角交给临时摄像机。角色原地保留，恢复后沿用同一局、同一控制器。
void FLLSession::FieldEdit()
{
    if (!Walker.IsValid() || !Current() || !Current()->GetGameViewport()) return;
    auto* PC = Cast<APlayerController>(Walker->GetController());
    if (!PC) return;
    auto* VP = Current()->GetGameViewport();
    Codex.bOpen=false;Codex.Picker=FLLCodex::EPicker::None;
    if (!bField)
    {
        if (Walker->IsTraversalBusy()) { Report(TEXT("请落地后切换现场编辑")); return; }
        FActorSpawnParameters Params;
        Params.ObjectFlags = RF_Transient;
        const FRotator Rot(-35,PC->GetControlRotation().Yaw+25,0);
        const FVector Point = Walker->GetActorLocation()+FRotator(0,PC->GetControlRotation().Yaw,0).Vector()*480.;
        FieldCamera = Current()->SpawnActor<ACameraActor>(Point-Rot.Vector()*1500.,Rot,Params);
        if (!FieldCamera.IsValid()) return;
        FieldCamera->GetCameraComponent()->bConstrainAspectRatio = false;
        SavedFocus = Focus; SavedDistance = Distance; SavedLook = PC->GetControlRotation();
        Focus = Point; Distance = 1500.;
        RunReport.Interrupt(TEXT("field"));
        Walker->SetWalkingInput(false);
        if(Page==ELLPage::Finish)Page=ELLPage::Build;
        bField = true;
        PC->SetViewTarget(FieldCamera.Get());
        PlayPanel->SetVisibility(EVisibility::Collapsed);
        FieldPanel = LLPlayUI(VP,EditSurface,Layout());
        VP->AddViewportWidgetContent(FieldPanel.ToSharedRef(),201);
        PC->bShowMouseCursor = true;
        PC->SetInputMode(FInputModeUIOnly().SetWidgetToFocus(FieldSurface.Pin()).SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock));
        NoticeTime = 0.;
    }
    else
    {
        if(bPressed || bConfirmTool){Report(TEXT("请先完成当前操作或按 Esc 取消"));return;}
        if (!Points.IsEmpty()) { Report(TEXT("请先完成轮廓，或按 Esc 取消")); return; }
        Tool(ELLTool::Pick);
        Desk.Popup=FLLWorkspace::EPopup::None;Desk.LastRead=0;
        bField = false;
        Focus = SavedFocus; Distance = SavedDistance;
        VP->RemoveViewportWidgetContent(FieldPanel.ToSharedRef());
        FieldPanel.Reset();
        PC->SetViewTarget(Walker.Get());
        PC->SetControlRotation(SavedLook);
        PC->bShowMouseCursor = false;
        PC->SetInputMode(FInputModeGameOnly());
        if (FieldCamera.IsValid()) Current()->DestroyActor(FieldCamera.Get());
        FieldCamera.Reset();
        PlayPanel->SetVisibility(EVisibility::HitTestInvisible);
        Walker->SetWalkingInput(true);
        Keys.Add(EKeys::Tab);
        Keys.Add(EKeys::F6);
        Report(TEXT("继续试跑"));
    }
}
