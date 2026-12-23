using UnrealBuildTool;

public class LiveLayoutEditor : ModuleRules
{
    public LiveLayoutEditor(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        // 不同工具有各自的文件级辅助函数。保持单独编译，避免干净检出后合并编译单元引起名称冲突。
        bUseUnity = false;
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "InputCore", "GeometryCore", "GeometryFramework", "LiveLayoutRuntime", "UnrealEd", "ToolMenus", "LevelEditor", "EditorFramework", "Slate", "SlateCore", "Projects", "ImageWrapper","Json","JsonUtilities","AssetRegistry","MeshDescription","StaticMeshDescription","MeshConversion","AssetTools","HTTP","ApplicationCore","Landscape","Foliage","EngineSettings","PropertyEditor","PhysicsCore","RenderCore" });
        PrivateDependencyModuleNames.Add("RHI");
        // 通过已加载的本进程 MCP 接口调用。未启用 MCP 的宿主仍然能单独使用白盒。
        PrivateIncludePathModuleNames.Add("ModelContextProtocol");
        PrivateDependencyModuleNames.Add("HTTPServer");
    }
}
