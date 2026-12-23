using UnrealBuildTool;
public class LiveLayout59EditorTarget : TargetRules
{
    public LiveLayout59EditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("LiveLayout59");
    }
}
