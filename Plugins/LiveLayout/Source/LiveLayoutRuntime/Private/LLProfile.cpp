#include "LLProfile.h"
#include "Misc/Crc.h"

FLLProfile FLLProfile::Preset(int32 Index)
{
    FLLProfile P;
    P.bSprint=P.bJump=Index==1 || Index==3;
    P.bClimb=Index>=2;
    if (Index==0) P.bRun=P.bRoll=P.bCrouch=false;
    if (Index==2) P.bAirCatch=P.bHang=P.bShimmy=P.bInner=P.bOuter=P.bMantle=false;
    return P;
}

FString FLLProfile::Title(int32 Index)
{
    switch (Index)
    {
    case 0: return TEXT("步行观察");
    case 1: return TEXT("跑跳");
    case 2: return TEXT("只翻越");
    case 3: return TEXT("完整攀爬");
    default: return TEXT("自定义");
    }
}

int32 FLLProfile::PresetIndex() const
{
    for (int32 I=0;I<4;++I)
    {
        auto P=Preset(I);
        if (StaticStruct()->CompareScriptStruct(this,&P,0)) return I;
    }
    return -1;
}

bool& FLLProfile::Flag(int32 Index)
{
    static constexpr bool FLLProfile::*Flags[]={&FLLProfile::bSprint,&FLLProfile::bJump,&FLLProfile::bClimb,
        &FLLProfile::bWalk,&FLLProfile::bRun,&FLLProfile::bCrouch,&FLLProfile::bRoll,&FLLProfile::bWall,
        &FLLProfile::bAirCatch,&FLLProfile::bHang,&FLLProfile::bShimmy,&FLLProfile::bInner,&FLLProfile::bOuter,&FLLProfile::bMantle};
    check(Index>=0 && Index<UE_ARRAY_COUNT(Flags));
    return this->*Flags[Index];
}

namespace
{
    float BoundLL(float Number,float Min,float Max,float Fallback)
    {
        return FMath::IsFinite(Number)?FMath::Clamp(Number,Min,Max):Fallback;
    }
}

void FLLProfile::Sanitize()
{
    WalkSpeed=BoundLL(WalkSpeed,40,260,150);
    RunSpeed=BoundLL(RunSpeed,WalkSpeed,900,375);
    SprintSpeed=BoundLL(SprintSpeed,RunSpeed,1500,600);
    JumpSpeed=BoundLL(JumpSpeed,150,1200,530);
    GravityScale=BoundLL(GravityScale,.3f,3.f,1.35f);
    Reach=BoundLL(Reach,80,250,206);
    ShimmySpeed=BoundLL(ShimmySpeed,40,250,132);
}

FLLProfile FLLProfile::Effective() const
{
    FLLProfile P=*this;
    P.Sanitize();
    P.bSprint &= P.bRun;
    P.bAirCatch &= P.bClimb && P.bHang;
    P.bWall &= P.bClimb;
    P.bHang &= P.bClimb && (P.bWall || P.bAirCatch);
    P.bShimmy &= P.bHang;
    P.bInner &= P.bShimmy;
    P.bOuter &= P.bShimmy;
    P.bMantle &= P.bHang;
    return P;
}

FString FLLProfile::Version() const
{
    auto P=Effective();
    FString Def;
    StaticStruct()->ExportText(Def,&P,nullptr,nullptr,PPF_None,nullptr);
    return FString::Printf(TEXT("p2-%08X"),FCrc::StrCrc32(*Def));
}

void FLLCamera::Sanitize()
{
    Distance=BoundLL(Distance,90,750,305);
    Fov=BoundLL(Fov,55,110,85);
}
