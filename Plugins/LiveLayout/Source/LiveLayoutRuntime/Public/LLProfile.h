#pragma once

#include "CoreMinimal.h"
#include "UObject/Interface.h"
#include "LLProfile.generated.h"

/** 试跑能力原始偏好。禁用父项时保留子项选择，执行和预检只读取 Effective()。 */
USTRUCT()
struct LIVELAYOUTRUNTIME_API FLLProfile
{
    GENERATED_BODY()

    UPROPERTY() bool bSprint=true;
    UPROPERTY() bool bJump=true;
    UPROPERTY() bool bClimb=true;
    UPROPERTY() bool bWalk=true;
    UPROPERTY() bool bRun=true;
    UPROPERTY() bool bCrouch=true;
    UPROPERTY() bool bRoll=true;
    UPROPERTY() bool bWall=true;
    UPROPERTY() bool bAirCatch=true;
    UPROPERTY() bool bHang=true;
    UPROPERTY() bool bShimmy=true;
    UPROPERTY() bool bInner=true;
    UPROPERTY() bool bOuter=true;
    UPROPERTY() bool bMantle=true;

    /** 参数统一使用厘米和秒。 */
    UPROPERTY() float WalkSpeed=150;
    UPROPERTY() float RunSpeed=375;
    UPROPERTY() float SprintSpeed=600;
    UPROPERTY() float JumpSpeed=530;
    UPROPERTY() float GravityScale=1.35f;
    UPROPERTY() float Reach=206;
    UPROPERTY() float ShimmySpeed=132;

    static FLLProfile Preset(int32 Index);
    static FString Title(int32 Index);
    int32 PresetIndex() const;
    void Sanitize();
    FLLProfile Effective() const;
    bool& Flag(int32 Index);
    /** 只在能力和运动参数变化时改变，相机和运行中的位移不参与。 */
    FString Version() const;
};

/** 独立的个人观察偏好。 */
USTRUCT()
struct LIVELAYOUTRUNTIME_API FLLCamera
{
    GENERATED_BODY()
    UPROPERTY() bool bFirst=false;
    UPROPERTY() bool bLeft=false;
    UPROPERTY() float Distance=305;
    UPROPERTY() float Fov=85;
    void Sanitize();
};

/** 宿主可从白盒角色继承并适配外观和动作。输入和能力仍由同一控制器仲裁。 */
UINTERFACE(MinimalAPI, meta=(CannotImplementInterfaceInBlueprint))
class ULLRunner : public UInterface
{
    GENERATED_BODY()
};

class LIVELAYOUTRUNTIME_API ILLRunner
{
    GENERATED_BODY()
public:
    virtual void ConfigureRun(FLLProfile Profile)=0;
    virtual void ConfigureCamera(FLLCamera Preferences)=0;
    virtual const FLLProfile& ActiveProfile() const=0;
    virtual bool IsConfigPending() const=0;
    virtual FString RunnerLabel() const=0;
};
