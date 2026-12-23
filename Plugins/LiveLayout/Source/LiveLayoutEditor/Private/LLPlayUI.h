#pragma once

#include "Engine/GameViewportClient.h"
#include "Slate/SGameLayerManager.h"
#include "Widgets/Layout/SDPIScaler.h"

/** PIE 的游戏层使用项目的 DPI 曲线。仅抵消它施加给本工作台的额外缩放，不改变宿主的 UMG 与世界坐标。 */
inline TSharedRef<SWidget> LLPlayUI(UGameViewportClient* Viewport,TWeakPtr<SLLCanvas> Editor,TSharedRef<SWidget> Body)
{
    const TWeakPtr<IGameLayerManager> Layers=Viewport->GetGameLayerManager();
    return SNew(SDPIScaler).DPIScale_Lambda([Layers,Editor]
    {
        auto Host=Layers.Pin();
        auto Surface=Editor.Pin();
        if(!Host || !Surface)return 1.f;
        const float GameScale=Host->GetViewportWidgetHostGeometry().GetAccumulatedLayoutTransform().GetScale();
        const float SlateScale=Surface->GetCachedGeometry().GetAccumulatedLayoutTransform().GetScale();
        return GameScale>0.f && SlateScale>0.f ? SlateScale/GameScale : 1.f;
    })[Body];
}
