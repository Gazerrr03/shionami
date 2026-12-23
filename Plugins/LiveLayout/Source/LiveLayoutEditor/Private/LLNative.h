#pragma once
#include "LLRecords.h"
#include "UObject/StrongObjectPtr.h"
#include "Engine/StaticMeshActor.h"
#include "Components/DynamicMeshComponent.h"
#include "Materials/MaterialInterface.h"

class FLLSession;

/** 原生化清单行。预览期间只保存弱引用和参数，提交时重新检查对象。 */
struct FLLExportItem
{
    FLLItem Source;
    TWeakObjectPtr<ALLBlock> Actor;
    TWeakObjectPtr<AStaticMeshActor> Existing;
    TWeakObjectPtr<UMaterialInterface> Original;
    TWeakObjectPtr<UMaterialInterface> Result;
    TWeakObjectPtr<AActor> Parent;
    FName Socket,Folder;
    FString Asset,Label,MaterialPath,AssetStamp,Collision;
    bool bCreated=false;
    FString RecoveredFile;
    FString Issue;
    bool bAlready=false;
    bool bReuse=false;
};

/** 原生资产在 Content 下创建，回退清单在 Saved 中。显式地图事务与磁盘资产保存分开。 */
class FLLNative
{
public:
    FString Directory=TEXT("/Game/LevelDesign/Whitebox");
    TSoftObjectPtr<UMaterialInterface> Material;
    TSet<FGuid> Selection;
    TArray<FLLExportItem> Items;
    FString Ticket,Session,Message;
    bool bFromTool=false,bApproved=false;
    double Until=0.;
    int32 Page=0;
    bool bCompare=false;
    bool bDone=false;
    TArray<TStrongObjectPtr<UDynamicMeshComponent>> Comparison;
    void Clear();
    void CancelCompare();
    void Compare(FLLSession& Owner);
    void SelectAll(FLLSession& Owner);
    void Toggle(FGuid Id);
    void Move(int32 Delta);
    FString Description() const;
    bool Prepare(FLLSession& Owner,const TSet<FGuid>& Ids,bool bTool=false);
    bool Publish(FLLSession& Owner,FString Preview);
    bool Restore(FLLSession& Owner);
    static FGuid SourceId(const AActor* Actor);
    static AStaticMeshActor* Find(UWorld* W,FGuid Id);
    static bool CheckDependencies(UObject* Asset,FString& Reason);
    TSharedRef<FJsonObject> Result() const;

private:
    bool Fail(FString Reason);
    bool Confirm(FLLSession& Owner,const FLLExportItem& Row,FString& Error) const;
    FString Archive(FLLSession& Owner,FGuid Id,const FString& Revision=FString()) const;
    FString AssetReceipt(FLLSession& Owner,const FLLExportItem& Row) const;
    bool WriteBatch(FLLSession& Owner,const FString& Outcome,const FString& Detail) const;
    static FString CollisionSignature(const UPrimitiveComponent* C);
};
