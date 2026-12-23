#include "LLLighting.h"
#include "EngineUtils.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/PostProcessComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SkyLightComponent.h"

void FLLLighting::Clear(UWorld* Only)
{
    for (int I=Lights.Num()-1;I>=0;--I)
    {
        auto* Component=Lights[I].Get();
        if(IsValid(Component))
        {
            if(Only && Component->GetWorld()!=Only)continue;
            if(Component->IsRegistered())Component->UnregisterComponent();
        }
        Lights.RemoveAtSwap(I);
    }
}

void FLLLighting::Apply(UWorld* World,int32 Mode)
{
    Clear();
    if(!World || Mode==2)return;
    bool HasFog=false;
    for (TActorIterator<AActor> It(World);It;++It)
    {
        if(It->IsHidden())continue;
        if (Mode==0)
        {
            if(const auto* Sun=It->FindComponentByClass<UDirectionalLightComponent>(); Sun && Sun->IsVisible() && Sun->Intensity>0.)return;
            if(const auto* Sky=It->FindComponentByClass<USkyLightComponent>(); Sky && Sky->IsVisible() && Sky->Intensity>0.)return;
        }
        HasFog|=It->FindComponentByClass<UExponentialHeightFogComponent>()!=nullptr;
    }
    auto Light=[&](FRotator R,float Lux,FLinearColor Tint,bool Cast)
    {
        auto* C=NewObject<UDirectionalLightComponent>(GetTransientPackage(),NAME_None,RF_Transient);
        C->SetMobility(EComponentMobility::Movable);
        C->SetWorldRotation(R);
        C->SetIntensity(Lux);
        C->SetLightColor(Tint);
        C->SetCastShadows(Cast);
        C->SetForwardShadingPriority(Cast?1:0);
        C->RegisterComponentWithWorld(World);
        Lights.Emplace(C);
    };
    Light(FRotator(-49.,52.,0.),5.6f,FLinearColor(1.f,.97f,.93f),true);
    // 背光与桥底也要看得清门洞轮廓。预览补光不投射额外阴影，不写入地图。
    Light(FRotator(-24.,-121.,0.),1.95f,FLinearColor(.8f,.9f,1.f),false);
    Light(FRotator(-26.,64.,0.),1.38f,FLinearColor(.82f,.9f,1.f),false);
    Light(FRotator(37.,-36.,0.),.78f,FLinearColor(.84f,.88f,1.f),false);
    Light(FRotator(28.,148.,0.),.75f,FLinearColor(.86f,.9f,1.f),false);
    if(Mode==0)
    {
        // 空世界的默认自适应曝光从全黑开始。固定预览曝光，关闭时随灯光同时注销。
        auto* Volume=NewObject<UPostProcessComponent>(GetTransientPackage(),NAME_None,RF_Transient);
        Volume->bUnbound=true;
        Volume->Priority=1.f;
        auto& S=Volume->Settings;
        S.bOverride_AutoExposureMethod=true;
        S.AutoExposureMethod=AEM_Manual;
        S.bOverride_AutoExposureApplyPhysicalCameraExposure=true;
        S.AutoExposureApplyPhysicalCameraExposure=false;
        S.bOverride_AutoExposureBias=true;
        S.AutoExposureBias=-.9f;
        S.bOverride_BloomIntensity=true;
        S.BloomIntensity=.03f;
        Volume->RegisterComponentWithWorld(World);
        Lights.Emplace(Volume);
    }
    if(!HasFog && Mode==0)
    {
        auto* Fog=NewObject<UExponentialHeightFogComponent>(GetTransientPackage(),NAME_None,RF_Transient);
        Fog->SetMobility(EComponentMobility::Movable);
        Fog->SetFogDensity(.12f);
        Fog->SetStartDistance(5000.f);
        Fog->SetFogHeightFalloff(.01f);
        Fog->SetFogInscatteringColor(FLinearColor(.16f,.20f,.26f));
        Fog->RegisterComponentWithWorld(World);
        Lights.Emplace(Fog);
    }
}
