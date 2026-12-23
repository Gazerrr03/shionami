#pragma once
#include "LLCommands.h"

/** 原生地形一次选择一个组件，笔刷只写可见、未锁定的顶层。试跑期间替代仅在 PIE 生效。 */
class FLLLandscape
{
public:
    TOptional<FLLItem> Selected;
    FString LayerLabel;
    /** 由视口命中建立一份含合成高度与顶层指纹的快照。 */
    bool Select(UWorld* World,const FHitResult& Hit,FString& Error);
    bool Refresh(UWorld* World,FString& Error);
    bool Contains(const FHitResult& Hit) const;
    FString Summary() const;
    void Reset() {Selected.Reset(); LayerLabel.Empty();}
    void Outline(UWorld* World) const;
    /** 仅在试跑副本按同一 Landscape 与组件坐标替换原始碰撞。 */
    bool Install(UWorld* PIE,FString& Error) const;
    /** 保证只能更改组件内部的格点高度。 */
    static bool Compatible(const FLLItem& Before,const FLLItem& After);
    /** 重新验证来源与图层，在原生编辑器事务内写入改动，再读回图层高度。 */
    static bool Write(UWorld* World,const FLLItem& Before,const FLLItem& After,FString& Error);
    static FString Describe(const FLLItem& Before,const FLLItem& After);
};
