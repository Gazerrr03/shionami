using UnrealBuildTool;
public class WhiteboxEditorTarget : TargetRules
{
    public WhiteboxEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.Latest;
        IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
        ExtraModuleNames.Add("Whitebox");
    }
}
