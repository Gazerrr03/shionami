using UnrealBuildTool;

public class LiveLayout59 : ModuleRules
{
    public LiveLayout59(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PrivateIncludePaths.Add(ModuleDirectory);
        PrivateDependencyModuleNames.AddRange(new[] {
            "Core", "CoreUObject", "Engine", "InputCore", "Json", "Slate", "SlateCore",
            "GeometryCore", "GeometryFramework"
        });
        if (Target.bBuildEditor)
        {
            // LandscapeEdit.h 的公开头需要 Foliage，地形桥本身不创建植被。
            PrivateDependencyModuleNames.AddRange(new[] { "Landscape", "UnrealEd", "Foliage" });
        }
    }
}
