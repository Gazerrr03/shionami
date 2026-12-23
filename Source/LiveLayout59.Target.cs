using UnrealBuildTool;
public class LiveLayout59Target : TargetRules
{
    public LiveLayout59Target(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("LiveLayout59");
    }
}
