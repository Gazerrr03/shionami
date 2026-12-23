#pragma once

#include "CoreMinimal.h"
#include "HAL/PlatformProcess.h"

class FJsonObject;
class UStaticMeshComponent;

/** 将蓝图回执中的实际网格绑定到稳定构件 ID，并把手工移动保存成独立的平面编辑记录。 */
class FSTLayoutPlacement
{
public:
    void SetDirectory(FString InDirectory) { Directory = MoveTemp(InDirectory); }
    void Refresh(const TArray<UStaticMeshComponent*>& Meshes);
    FString FindId(const UStaticMeshComponent* Mesh) const;
    bool GetPosition(const FString& Id, FVector2D& Position) const;
    TSharedPtr<const FJsonObject> GetDefinition(const FString& Id, FVector2D& Size, double& Yaw) const;
    bool Move(const FString& Id, const FVector2D& Position, FText& Message);

private:
    struct FPiece
    {
        TWeakObjectPtr<UStaticMeshComponent> Mesh;
        FVector ReceiptLocation;
    };

    struct FGroup
    {
        FVector2D Source;
        FVector2D Current;
        TArray<FPiece> Pieces;
        TSharedPtr<FJsonObject> Definition;
        FVector2D Size = FVector2D(100, 100);
        double Yaw = 0;
        int32 SourceIndex = 0;
    };

    FString Directory;
    TMap<const UStaticMeshComponent*, FString> Ids;
    TMap<FString, FGroup> Groups;
    TArray<TWeakObjectPtr<UStaticMeshComponent>> BoundMeshes;
    TSharedPtr<FJsonObject> Moves;
    FDateTime SceneStamp;
    FDateTime CommandStamp;
    FDateTime ReceiptStamp;
    FDateTime MovesStamp;
};

/** 把一个 Layout 操作交给参数编译器，UE 继续运行并异步等待蓝图回执。 */
class FSTLayoutEditClient
{
public:
    ~FSTLayoutEditClient();
    void SetDirectory(FString InDirectory) { Directory = MoveTemp(InDirectory); }
    bool IsPending() const { return Process.IsValid(); }
    bool Start(const TSharedRef<FJsonObject>& Request, FText& Message);
    bool Poll(FText& Message, bool& bSucceeded, FString& Id);

private:
    FString Directory;
    FString RequestPath;
    FString ResponsePath;
    FProcHandle Process;
};
