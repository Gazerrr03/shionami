#pragma once

#include "Framework/Notifications/NotificationManager.h"
#include "Widgets/SWindow.h"
#include "LLWorkspace.h"

namespace LLUI
{
    inline constexpr float EditorChatWidth=574.f;
    inline constexpr float EditorChatEdge=EditorChatWidth+14.f;

    // 极窄窗口仅在对话展开期间收起左栏，保留用户原有的栏宽和展开设置。
    inline bool CompactChat(const FLLWorkspace& Desk)
    {
        return Desk.Visible(false) && Desk.Width-EditorChatEdge-Desk.Size(false)-8.f<385.f;
    }

    inline float ChatLeftEdge(const FLLWorkspace& Desk)
    {
        return Desk.Visible(false) && !CompactChat(Desk)?Desk.Size(false)+8.f:1.f;
    }
    /** 只在当前视口与 UE 临时通知重叠时抬高输入栏，不改变宿主的通知或焦点。 */
    inline FMargin ChatInset(const TSharedPtr<SWidget>& Viewport,bool Trial)
    {
        FMargin Inset=Trial?FMargin(18):FMargin(8,60,14,76);
        if(!Viewport)return Inset;
        const auto& Geometry=Viewport->GetCachedGeometry();
        const auto Size=Geometry.GetLocalSize();
        if(Size.X<100 || Size.Y<100)return Inset;
        TArray<TSharedRef<SWindow>> Notifications;
        FSlateNotificationManager::Get().GetWindows(Notifications);
        for(const auto& Window:Notifications)
        {
            const auto Rect=Window->GetRectInScreen();
            const auto Top=Geometry.AbsoluteToLocal(FVector2D(Rect.Left,Rect.Top));
            const auto End=Geometry.AbsoluteToLocal(FVector2D(Rect.Right,Rect.Bottom));
            if(Top.X>=Size.X-Inset.Right || End.X<=Size.X-Inset.Right-EditorChatWidth ||
                End.Y<=Size.Y-Inset.Bottom-240.f || Top.Y>=Size.Y-Inset.Bottom)continue;
            const float Clearance=float(Size.Y-Top.Y)+9.f;
            Inset.Bottom=FMath::Max(Inset.Bottom,FMath::Min(Clearance,float(Size.Y)-Inset.Top-(Trial?445.f:375.f)));
        }
        return Inset;
    }
}
