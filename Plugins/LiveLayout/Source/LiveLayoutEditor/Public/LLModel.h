#pragma once
#include "LLCommands.h"

/** 地形每一笔只在松手时提交，跨块共享同一组世界坐标高度。 */
enum class ELLBrush : uint8 { Raise, Lower, Level, Smooth };

/** 白盒局部建模。仅对参数副本进行运算，不访问场景或启动事务。 */
struct LIVELAYOUTEDITOR_API FLLModel
{
    static bool Sketch(FLLShape& Target,int32 Vertex,bool Edge,FVector2D Delta,FString& Error);
    static bool Combine(FLLItem& Target,const FLLItem& Tool,ELLSolid Kind,FString& Error,TArray<FVector>* PreviewEdges=nullptr);
    /** 计算笔刷覆盖的采样矩形，Max 为开区间，适配旋转或非均匀缩放的地块。 */
    static FIntRect BrushRegion(const FLLItem& Item,const FVector& Center,double Radius,int32 Border=0);
    static bool Terrain(FLLItem& Target,int32 Cells,double Thickness,FString& Error);
    static bool Sculpt(FLLState& State,const FVector& Center,double Radius,double Amount,ELLBrush Mode,double AimZ,FString& Error,FGuid Subject=FGuid());
    static bool ValidateSeams(const FLLState& State,const TSet<FGuid>& Edited,FString& Error);
    static FTransform Surface(FVector Origin,FVector Normal);
    static bool Project(FVector Start,FVector Direction,const FTransform& Plane,double Step,FVector& World);
};
