using UnrealBuildTool;

public class LiveLayoutRuntime : ModuleRules
{
    public LiveLayoutRuntime(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "InputCore", "GeometryCore", "GeometryFramework", "PhysicsCore","GeometryAlgorithms", "AnimationCore" });
    }
}
