#pragma once

#include "CoreMinimal.h"
#include "Animation/AnimSingleNodeInstance.h"
#include "LLRunnerAnim.generated.h"

/** 游戏线程计算的腕部目标。所有点都在网格组件空间内，不包含对关卡对象的引用。 */
struct FLLPoseInput
{
    FName Clip;
    FVector RootMotion=FVector::ZeroVector;
    FVector Edge=FVector::ZeroVector;
    FVector Forward=FVector::ForwardVector;
    FVector Right=FVector::RightVector;
    FVector Hands[2]={FVector::ZeroVector,FVector::ZeroVector};
    FVector Feet[2]={FVector::ZeroVector,FVector::ZeroVector};
    float Braced[2]={0.f,0.f};
    float BlendSeconds=.12f;
    float Support=0.f;
    bool bHigh=false;
};

/** 沿用 ALS 4 动作序列的原始求值，在骨骼空间柔化切换并按实际墙沿校正双臂。 */
UCLASS(Transient,NotBlueprintable)
class ULLRunnerAnim final : public UAnimSingleNodeInstance
{
    GENERATED_BODY()
public:
    FLLPoseInput Input;
    virtual FAnimInstanceProxy* CreateAnimInstanceProxy() override;
};
