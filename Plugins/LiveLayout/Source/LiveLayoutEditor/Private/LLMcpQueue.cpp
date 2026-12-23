#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "DrawDebugHelpers.h"

using namespace LLFlow;

/** 只允许携带原生放置意图。暂存中即使被塞入别的指令也不能变成地图操作。 */
static bool LLPlacementIntent(const FData& Edit)
{
    const auto Tool=String(Edit,TEXT("tool"));
    FVector P;
    return String(Edit,TEXT("op"))==TEXT("ue") && (Tool==TEXT("AddToSceneFromClass") || Tool==TEXT("AddToSceneFromAsset")) &&
        Vector(Edit,TEXT("positionCm"),P) && !String(Edit,TEXT("label")).IsEmpty();
}

void FLLMcpQueue::Save(const FData& File) const
{
    TArray<TSharedPtr<FJsonValue>> Items;
    for(auto& Item:Draft)if(LLPlacementIntent(Item))Items.Add(MakeShared<FJsonValueObject>(Item));
    if(Items.Num())File->SetArrayField(TEXT("mcpPlacements"),Items);
}

void FLLMcpQueue::Load(const FData& File)
{
    Draft.Reset();
    const TArray<TSharedPtr<FJsonValue>>* Items=nullptr;
    if(!File->TryGetArrayField(TEXT("mcpPlacements"),Items) || Items->Num()>12)return;
    for(auto& Item:*Items)
    {
        const TSharedPtr<FJsonObject>* Object=nullptr;
        if(Item && Item->TryGetObject(Object) && *Object && LLPlacementIntent(Object->ToSharedRef()))Draft.Add(Object->ToSharedRef());
    }
}

void FLLMcpQueue::Promote(FLLSession& Owner,TArray<FData> Items,FVector Offset)
{
    if(Items.IsEmpty())return;
    Host=Owner.Level;Level=Owner.Layer;
    for(const auto& Item:Items)
    {
        if(!LLPlacementIntent(Item))continue;
        auto Copy=Data();
        Copy->Values=Item->Values;
        FVector Point;
        if(!Vector(Item,TEXT("positionCm"),Point))continue;
        Copy->SetObjectField(TEXT("positionCm"),Vec(Point+Offset));
        Pending.Add(Copy);
    }
}

void FLLMcpQueue::EndTrial(FLLSession& Owner,bool bKeep)
{
    if(!bKeep)bDiscardTrial=true;
    if(Owner.bPending)return;
    if(!bDiscardTrial)Promote(Owner,MoveTemp(Trial),FVector::ZeroVector);
    else if(!Trial.IsEmpty())Owner.Report(TEXT("已舍弃试跑的 UE MCP 待办，原关卡未写入原生件"));
    Trial.Reset();bDiscardTrial=false;
}

/** 等引擎真正切回目标世界后，重新获取上下文、目录和审批。 */
void FLLMcpQueue::Tick(FLLSession& Owner)
{
    if(Pending.IsEmpty() || Owner.bPending || Owner.bPlaying || !GEditor || GEditor->PlayWorld)return;
    if(Host!=Owner.Level || Level!=Owner.Layer || !Host.IsValid() || !Level.IsValid())
    {Pending.Reset();Owner.Report(TEXT("关卡已切换，已停止 UE MCP 待办"));return;}
    auto& A=Owner.Agent;
    if(A.Waiting() || Owner.Flow.Running() || Owner.bPressed || Owner.bPositioning || Owner.bConfirmTool || !Owner.Points.IsEmpty())return;
    auto C=Owner.Flow.Context(0,EOrigin::Assistant);
    if(!Flag(C,TEXT("ok")))return;
    TArray<TSharedPtr<FJsonValue>> Items;
    for(const auto& Item:Pending)Items.Add(MakeShared<FJsonValueObject>(Item));
    Pending.Reset();
    auto Plan=Data();Plan->SetArrayField(TEXT("edits"),Items);
    A.ViewedTicket.Reset();A.Began=FPlatformTime::Seconds();
    Owner.Codex.Question=TEXT("确认待放置的 UE 原生物件");
    Owner.Codex.Show(Owner);
    A.Preview(Owner,C,Plan,Owner.IsDraft()?TEXT("UE MCP · 从试跑带回草案，确认后随草案落位"):
        TEXT("UE MCP · 已按当前关卡位置重新计算。请核对位置后确认原生放置。"));
    if(!A.Viewed(Owner))Owner.Report(A.Answer);
}

/** 琥珀色十字是待放置位置，不创建代理 Actor，不改变跑图碰撞。 */
void FLLMcpQueue::Draw(FLLSession& Owner) const
{
    auto* World=Owner.bPositioning?Owner.Level.Get():Owner.Current();
    if(!World || (Owner.bPositioning && !Owner.bPositionChosen))return;
    const FVector Offset=Owner.bPositioning?Owner.DraftTarget:FVector::ZeroVector;
    auto Mark=[&](FVector P,FColor Color)
    {
        DrawDebugSphere(World,P+Offset,25.f,10,Color,false,-1.f,0,1.4f);
        for(FVector Axis:{FVector::UpVector,FVector::RightVector,FVector::ForwardVector})
            DrawDebugLine(World,P+Offset-Axis*50.,P+Offset+Axis*50.,Color,false,-1.f,0,1.5f);
    };
    for(const auto* Items:{&Draft,&Trial})
        for(auto& Item:*Items)
        {
            FVector Point;
            if(Vector(Item,TEXT("positionCm"),Point))Mark(Point,FColor(240,170,45));
        }
}
