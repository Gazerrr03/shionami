#pragma once

#include "LLAgent.h"
#include "Styling/SlateBrush.h"

/** 同一帧的相机、玩家、准星和游戏像素。图像不含 Slate 对话框或桌面。 */
struct FLLPlayerFrame
{
    FIntPoint Size=FIntPoint::ZeroValue;
    TArray<FColor> Pixels;
    FGuid Target;
    FVector Eye=FVector::ZeroVector,Feet=FVector::ZeroVector,Hit=FVector::ZeroVector;
    FRotator Rotation=FRotator::ZeroRotator;
    float Fov=90.f;
    bool bHit=false;
    int32 Serial=0;
    double Time=0.;
    TSharedRef<FJsonObject> Describe() const;
};

/** 仅在白盒试跑的对话期间监听 PIE 视口。最多保留一帧和一个异步回读。 */
struct FLLPlayerView
{
    TWeakObjectPtr<class UGameViewportClient> Viewport;
    TWeakObjectPtr<class ALLPlayCharacter> Player;
    FDelegateHandle Handle;
    TSharedPtr<struct FLLReadback,ESPMode::ThreadSafe> Pending;
    FLLPlayerFrame Latest;
    int32 Serial=0;
    double Next=0.;
    FSlateBrush Brush;
    TStrongObjectPtr<class UTexture2D> Texture;
    void Start(ALLPlayCharacter* Pawn);
    void Stop();
    void OnDraw();
    void Upload();
};

/** 原视角下的试跑对话，和编辑器助手共享提案及复核机制，不共用对话或待确认票据。 */
struct FLLPlayChat
{
    FLLPlayerView View;
    FLLAgent Planner;
    TSharedPtr<SWidget> Overlay;
    TWeakPtr<class SEditableTextBox> Entry;
    FString Draft,Question,Feedback,TargetLabel,SentTarget;
    TArray<FString> Turns;
    int32 RequestedFrame=0;
    double RequestedAt=0.;
    bool bClose=false,bUnread=false;
    /** 试跑中可固定最近的对话，不抢占移动按键。 */
    bool bPinned=false;
    double BannerUntil=0.;
    bool Visible(FLLSession& Owner) const;
    TSharedRef<SWidget> Banner(FLLSession& Owner);
    bool Open() const {return Overlay.IsValid();}
    bool Waiting() const {return RequestedFrame!=0 || Planner.Waiting();}
    void Show(FLLSession& Owner);
    void Hide(FLLSession& Owner,bool bEnding=false);
    void Tick(FLLSession& Owner);
    void Submit(FLLSession& Owner,FString Prompt);
    void Approve(FLLSession& Owner);
    void Cancel(FLLSession& Owner);
    void Refocus();
    FString Target(FLLSession& Owner,const FGuid& Id) const;
    FString Status(FLLSession& Owner) const;
    TSharedRef<SWidget> Layout(FLLSession& Owner);
};
