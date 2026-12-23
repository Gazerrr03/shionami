#pragma once

#include "LLCommands.h"
#include "Dom/JsonObject.h"

/** 示例只在隔离草案中生效。地名与分段位置通过稳定 ID 关联，绝不持有 PIE 对象。 */
struct FLLCourse
{
    struct FStop
    {
        FString Name,Hint;
        FGuid Support;
        FVector Local=FVector::ZeroVector;
        double Heading=0.;
    };
    struct FPoint
    {
        FVector Target;
        FString Action;
        double Edge=0.;
        int32 Sector=0;
        FString Area;
    };
    struct FRoute
    {
        FString Name;
        TArray<FPoint> Points;
        bool bThrough=false;
        FVector Origin=FVector::ZeroVector;
        FString Stop;
    };
    TArray<FRoute> Routes;
    bool bGuide=true,bCatalog=false,bRouteList=false;
    /** 当帧通过了试跑角色与落点的起跳提示检查。 */
    bool bJumpNow=false;
    /** 记住上次全图取景时的画幅和两栏宽度。 */
    bool bOverview=false;
    FIntPoint OverviewPixels=FIntPoint::ZeroValue;
    FVector4 OverviewWindow=FVector4(0.,0.,0.,0.);
    int32 RouteIndex=INDEX_NONE,GuidePoint=INDEX_NONE;
    const FRoute* SelectedRoute() const {return Routes.IsValidIndex(RouteIndex)?&Routes[RouteIndex]:nullptr;}
    bool UseRoute(const FString& Name);
    void MatchStart(FVector Feet);
    void AdvanceHint(FVector Feet);
    FString RouteLabel,Direction;
    FVector Last=FVector::ZeroVector;
    double Time=0.,Meters=0.,LastTime=-1.;
    void ResetGuide();
    void Track(class ALLPlayCharacter* Walker);
    bool LoadPaths(const TSharedPtr<FJsonObject>& Source);

    TMap<FGuid,FString> Names;
    TArray<FStop> Stops;
    int32 Index=0;

    static TSharedPtr<FJsonObject> Read();
    bool Decode(const TSharedPtr<FJsonObject>& Source,FLLState& Out);
    const FStop* Active() const {return Stops.IsValidIndex(Index)?&Stops[Index]:nullptr;}
};

/** 仅 -LLStudioQA 使用。记录实测输入和经过的位置，不保存会改变角色或现场的路径对象。 */
struct FLLCourseQA
{
    TArray<FLLCourse::FRoute> Routes;
    TArray<TSharedPtr<FJsonValue>> Visits,Trace;
    int32 Run=0,Point=0,AirFrames=0,HangFrames=0,Jumps=0,Climbs=0,Drops=0;
    double Elapsed=0.,Length=0.,LastSample=-1.,Best=1.e8,Idle=0.,Headroom=0.;
    FVector Last=FVector::ZeroVector;
    double PreviousTime=0.,StartWall=0.,MoveTime=0.,Peak=0.;
    bool bPressed=false,bRecorded=false;
    FGuid Edited;
};
