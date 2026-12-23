using UnrealBuildTool;
public class WhiteboxTarget : TargetRules
{
    public WhiteboxTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("Whitebox");
    }
}
