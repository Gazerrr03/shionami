using UnrealBuildTool;

public class LiveLayoutToolsets : ModuleRules
{
    public LiveLayoutToolsets(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PrivateDependencyModuleNames.AddRange(new[] {
            "Core", "CoreUObject", "Engine", "UnrealEd", "Json", "ToolsetRegistry",
            "LiveLayoutRuntime", "LiveLayoutEditor"
        });
    }
}
