#pragma once

#include "CoreMinimal.h"

/** 两个世界共用的工作区布局。只保留值与稳定 ID，切换 PIE 不缓存关卡对象或拖动中的控件。 */
struct FLLWorkspace
{
    enum class EDock : uint8 { Scene, Tools, Drafts };
    enum class EPopup : uint8 { None, File, Keys, Snap };
    EDock Left=EDock::Tools;
    EPopup Popup=EPopup::None;
    bool bEdges=true,bRunTab=false,bHideLeft=false,bHideRight=false,bSolo=false,bLatestRight=false;
    bool bLockedOnly=false;
    float LeftSize=0,RightSize=0,Width=1440,Height=900;
    FRotator Orbit=FRotator(-36,32,0);
    FString Query;
    double LastRead=0.;
    int32 Total=0,Protected=0,Index=0;
    static constexpr int PageSize=12;
    struct FEntry {FGuid Id; FString Label,Art; bool bLocked;};
    TArray<FEntry> Matches;
    bool Narrow() const {return Width<941;}
    bool Visible(bool Right) const
    {
        if(bSolo || (Right?bHideRight:bHideLeft))return false;
        if(!Narrow() || (Right?bHideLeft:bHideRight))return true;
        return Right==bLatestRight;
    }
    float Size(bool Right) const
    {
        const float Override=Right?RightSize:LeftSize;
        const float Default=Right?FMath::Clamp(Width*.196f,270.f,352.f):FMath::Clamp(Width*.172f,238.f,298.f);
        const float Floor=Right?246.f:218.f;
        return FMath::Clamp(Override>0?Override:Default,Floor,FMath::Max(Floor,Width*(Narrow()?.42f:.3f)));
    }
    float Center() const {return Width-14-(Visible(false)?Size(false)+7:0)-(Visible(true)?Size(true)+7:0);}
    void Reveal(bool Right)
    {
        bSolo=false;bLatestRight=Right;
        (Right?bHideRight:bHideLeft)=false;
    }
    void Toggle(bool Right)
    {
        if(Visible(Right))(Right?bHideRight:bHideLeft)=true;
        else Reveal(Right);
    }
    void ResetRails()
    {
        bSolo=bHideLeft=bHideRight=bLatestRight=false;
        LeftSize=RightSize=0;
    }
};
