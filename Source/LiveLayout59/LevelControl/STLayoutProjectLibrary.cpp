#include "STLayoutProjectLibrary.h"

#include "GameFramework/Actor.h"
#include "Misc/FileHelper.h"
#include "Serialization/JsonSerializer.h"
#include "Engine/EngineTypes.h"
#include "UObject/UnrealType.h"

bool USTLayoutProjectLibrary::BindExecutorFiles(AActor* Executor, const FString& CommandPath, const FString& ReceiptPath)
{
    if (!IsValid(Executor))
    {
        return false;
    }

    const FStructProperty* Command = FindFProperty<FStructProperty>(Executor->GetClass(), TEXT("CommandFile"));
    const FStructProperty* Receipt = FindFProperty<FStructProperty>(Executor->GetClass(), TEXT("ReceiptFile"));
    if (!Command || !Receipt || Command->Struct != TBaseStructure<FFilePath>::Get() ||
        Receipt->Struct != TBaseStructure<FFilePath>::Get())
    {
        return false;
    }

    Command->ContainerPtrToValuePtr<FFilePath>(Executor)->FilePath = CommandPath;
    Receipt->ContainerPtrToValuePtr<FFilePath>(Executor)->FilePath = ReceiptPath;
    return true;
}

#include "Components/ActorComponent.h"
#include "Engine/GameViewportClient.h"
#include "Engine/World.h"
#include "Misc/Paths.h"
#include "UnrealClient.h"

namespace
{
    bool IsPlayExecutor(AActor* Actor)
    {
        return IsInGameThread() && IsValid(Actor) && Actor->GetWorld()
            && Actor->GetWorld()->WorldType == EWorldType::PIE
            && UWorld::RemovePIEPrefix(Actor->GetWorld()->GetOutermost()->GetName()) == TEXT("/Game/AI_layout/level/NewMap")
            && Actor->GetClass()->GetName() == TEXT("BP_NewMapLayoutExecutor_C");
    }

    FArrayProperty* PartsProperty(AActor* Actor, FName Name)
    {
        FArrayProperty* Prop = FindFProperty<FArrayProperty>(Actor->GetClass(), Name);
        FObjectPropertyBase* Item = Prop ? CastField<FObjectPropertyBase>(Prop->Inner) : nullptr;
        return Item && Item->PropertyClass == UActorComponent::StaticClass() ? Prop : nullptr;
    }

    void SetParts(AActor* Actor, FArrayProperty* Prop, const TArray<UActorComponent*>& Values)
    {
        FScriptArrayHelper Items(Prop, Prop->ContainerPtrToValuePtr<void>(Actor));
        Items.Resize(Values.Num());
        FObjectPropertyBase* Item = CastFieldChecked<FObjectPropertyBase>(Prop->Inner);
        for (int32 I = 0; I < Values.Num(); ++I)
        {
            Item->SetObjectPropertyValue(Items.GetRawPtr(I), Values[I]);
        }
    }
}

bool USTLayoutProjectLibrary::PlayInputFocused(AActor* Executor)
{
    if (!IsPlayExecutor(Executor)) return false;
    UGameViewportClient* Client = Executor->GetWorld()->GetGameViewport();
    return Client && Client->Viewport && Client->Viewport->HasFocus();
}

bool USTLayoutProjectLibrary::PollPlayBatch(AActor* Executor, bool bPreview)
{
    if (!IsPlayExecutor(Executor)) return false;
    UFunction* Poll = Executor->FindFunction(TEXT("PollLayout"));
    FArrayProperty* Solid = PartsProperty(Executor, TEXT("SolidBuilt"));
    if (!Poll || Poll->ParmsSize || !Solid) return false;
    const FString Base = FPaths::ConvertRelativePathToFull(FPaths::ProjectSavedDir() / TEXT("LiveLayout/NewMap"));
    FString Text;
    TSharedPtr<FJsonObject> Request;
    bool bWire = false;
    if (!FFileHelper::LoadFileToString(Text, *(Base / TEXT("play-batch.json")))
        || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Request)
        || !Request.IsValid() || !Request->TryGetBoolField(TEXT("preview"), bWire) || bWire != bPreview
        || Request->GetStringField(TEXT("screenshotCommand")).Len() > 0) return false;
    if (!BindExecutorFiles(Executor, Base / TEXT("play-batch.json"), Base / TEXT("play-proof.json"))) return false;
    // 原蓝图只清理本次批次。旧件仍注册在执行器上，主线程核对后决定提交还是回滚。
    if (!bPreview) SetParts(Executor, Solid, {});
    Executor->ProcessEvent(Poll, nullptr);
    return BindExecutorFiles(Executor, Base / TEXT("command.json"), Base / TEXT("receipt.json"));
}

bool USTLayoutProjectLibrary::BindPlayParts(AActor* Executor, const TArray<UActorComponent*>& Solids, int32 Sequence)
{
    if (!IsPlayExecutor(Executor)) return false;
    FArrayProperty* Solid = PartsProperty(Executor, TEXT("SolidBuilt"));
    FArrayProperty* Built = PartsProperty(Executor, TEXT("Built"));
    FArrayProperty* Frames = PartsProperty(Executor, TEXT("FrameBuilt"));
    FIntProperty* Last = FindFProperty<FIntProperty>(Executor->GetClass(), TEXT("LastSequence"));
    FBoolProperty* Preview = FindFProperty<FBoolProperty>(Executor->GetClass(), TEXT("Preview"));
    if (!Solid || !Built || !Frames || !Last || !Preview) return false;
    for (UActorComponent* Part : Solids)
    {
        if (!IsValid(Part) || Part->GetOwner() != Executor) return false;
    }
    SetParts(Executor, Solid, Solids);
    SetParts(Executor, Built, Solids);
    SetParts(Executor, Frames, {});
    Last->SetPropertyValue_InContainer(Executor, Sequence);
    Preview->SetPropertyValue_InContainer(Executor, false);
    return true;
}
