// 独立 UE 离屏回归中的输入源。只拷贝到测试副本，正式游戏与编辑器不引入。
#if WITH_EDITOR
#include "CoreMinimal.h"
#include "InputKeyEventArgs.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "HAL/IConsoleManager.h"
static FAutoConsoleCommandWithWorldAndArgs GLiftFixture(
    TEXT("LL.TestLiftKey"),TEXT("仅在隔离副本向本地控制器提交一条模拟输入"),
    FConsoleCommandWithWorldAndArgsDelegate::CreateLambda([](const TArray<FString>& Args,UWorld* World)
    {
        if (!World || World->WorldType!=EWorldType::PIE || !FParse::Param(FCommandLine::Get(),TEXT("RainTraversalTest"))
            || !FParse::Param(FCommandLine::Get(),TEXT("RenderOffscreen"))
            || !FPaths::ProjectDir().Contains(TEXT("LL59_ExportQA_20261213")) || Args.Num()!=2) return;
        auto* PC=World->GetFirstPlayerController();
        if (!PC || !PC->IsLocalController()) return;
        for (const auto& Key : {EKeys::F6,EKeys::E,EKeys::W,EKeys::S,EKeys::Up,EKeys::Down,EKeys::MouseX})
        {
            if (Key.GetFName()!=FName(*Args[0])) continue;
            const float Amount=FCString::Atof(*Args[1]);
            const EInputEvent Type=Key==EKeys::MouseX ? IE_Axis : (Amount ? IE_Pressed : IE_Released);
            PC->InputKey(FInputKeyEventArgs::CreateSimulated(Key,Type,Amount,1));
        }
    }));
#endif
