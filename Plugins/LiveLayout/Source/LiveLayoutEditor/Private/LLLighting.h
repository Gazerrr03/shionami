#pragma once
#include "CoreMinimal.h"
#include "Components/SceneComponent.h"

/** 未布光的空关卡也能直接放白盒。灯光组件仅属于临时包，关闭时解除注册。 */
class FLLLighting
{
public:
    void Apply(UWorld* World,int32 Mode);
    void Clear(UWorld* Only=nullptr);
    bool Active() const {return !Lights.IsEmpty();}
private:
    TArray<TStrongObjectPtr<USceneComponent>> Lights;
};
