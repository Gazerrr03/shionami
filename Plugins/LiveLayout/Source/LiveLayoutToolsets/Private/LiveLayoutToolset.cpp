#include "LiveLayoutToolset.h"
#include "LLAutomation.h"
#include "Modules/ModuleManager.h"
#include "ToolsetRegistry/UToolsetRegistry.h"

namespace
{
    TSharedRef<FJsonObject> VectorLL(FVector V)
    {
        auto O=MakeShared<FJsonObject>();
        O->SetNumberField(TEXT("x"),V.X);O->SetNumberField(TEXT("y"),V.Y);O->SetNumberField(TEXT("z"),V.Z);
        return O;
    }
    FString CallLL(FString Method,const FString& Json)
    {
        auto O=MakeShared<FJsonObject>();
        O->SetStringField(TEXT("requestJson"),Json);
        return FLLAutomation::Invoke(Method,O);
    }
}

FString ULiveLayoutToolset::GetContext(int32 Offset)
{
    auto Args=MakeShared<FJsonObject>(); Args->SetNumberField(TEXT("offset"),Offset);
    return FLLAutomation::Invoke(TEXT("GetContext"),Args);
}

FString ULiveLayoutToolset::PreviewHeight(const FString& ContextId,const FString& Id,double HeightCm)
{
    auto Args=MakeShared<FJsonObject>();
    Args->SetStringField(TEXT("contextId"),ContextId);Args->SetStringField(TEXT("id"),Id);
    Args->SetNumberField(TEXT("heightCm"),HeightCm);
    return FLLAutomation::Invoke(TEXT("PreviewHeight"),Args);
}

FString ULiveLayoutToolset::PreviewBox(const FString& ContextId,FVector BaseCenterCm,FVector SizeCm)
{
    auto Args=MakeShared<FJsonObject>();
    Args->SetStringField(TEXT("contextId"),ContextId);Args->SetObjectField(TEXT("baseCenterCm"),VectorLL(BaseCenterCm));
    Args->SetObjectField(TEXT("sizeCm"),VectorLL(SizeCm));
    return FLLAutomation::Invoke(TEXT("PreviewBox"),Args);
}

FString ULiveLayoutToolset::CommitPreview(const FString& PreviewId)
{
    auto Args=MakeShared<FJsonObject>();Args->SetStringField(TEXT("previewId"),PreviewId);
    return FLLAutomation::Invoke(TEXT("CommitPreview"),Args);
}

FString ULiveLayoutToolset::PreviewEdit(const FString& RequestJson)
{
    return CallLL(TEXT("PreviewEdit"),RequestJson);
}

FString ULiveLayoutToolset::CommitEdit(const FString& RequestJson)
{
    return CallLL(TEXT("CommitEdit"),RequestJson);
}

FString ULiveLayoutToolset::GetTask(const FString& RequestJson)
{
    return CallLL(TEXT("GetTask"),RequestJson);
}

FString ULiveLayoutToolset::ControlTask(const FString& RequestJson)
{
    return CallLL(TEXT("ControlTask"),RequestJson);
}

FString ULiveLayoutToolset::RevertTask(const FString& RequestJson)
{
    return CallLL(TEXT("RevertTask"),RequestJson);
}

FString ULiveLayoutToolset::GetTraversalProfile(const FString& RequestJson)
{
    return CallLL(TEXT("GetTraversalProfile"),RequestJson);
}

FString ULiveLayoutToolset::CheckTraversal(const FString& RequestJson)
{
    return CallLL(TEXT("CheckTraversal"),RequestJson);
}

FString ULiveLayoutToolset::BeginPlaytest(const FString& RequestJson)
{
    return CallLL(TEXT("BeginPlaytest"),RequestJson);
}

FString ULiveLayoutToolset::EndPlaytest(const FString& RequestJson)
{
    return CallLL(TEXT("EndPlaytest"),RequestJson);
}

FString ULiveLayoutToolset::GetPlaytestFeedback(const FString& RequestJson)
{
    return CallLL(TEXT("GetPlaytestFeedback"),RequestJson);
}

FString ULiveLayoutToolset::ReviewPlayEdits(const FString& RequestJson)
{
    return CallLL(TEXT("ReviewPlayEdits"),RequestJson);
}

FString ULiveLayoutToolset::PreviewFinish(const FString& RequestJson)
{
    return CallLL(TEXT("PreviewFinish"),RequestJson);
}
FString ULiveLayoutToolset::PublishNative(const FString& RequestJson)
{
    return CallLL(TEXT("PublishNative"),RequestJson);
}

/** 只注册本地工具，不配置或启动外部传输服务。 */
class FLiveLayoutToolsetsModule final : public IModuleInterface
{
    bool bRegistered=false;
public:
    virtual void StartupModule() override
    {
        if(!IsRunningCommandlet() && !UToolsetRegistry::IsToolsetClassRegistered(ULiveLayoutToolset::StaticClass()))
        {
            UToolsetRegistry::RegisterToolsetClass(ULiveLayoutToolset::StaticClass());
            bRegistered=true;
        }
    }
    virtual void ShutdownModule() override
    {
        if (bRegistered && UObjectInitialized() && UToolsetRegistry::IsAvailable())
            UToolsetRegistry::UnregisterToolsetClass(ULiveLayoutToolset::StaticClass());
    }
};

IMPLEMENT_MODULE(FLiveLayoutToolsetsModule, LiveLayoutToolsets)
