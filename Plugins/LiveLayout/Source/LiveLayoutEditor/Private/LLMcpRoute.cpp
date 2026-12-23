#include "LLMcpRoute.h"
#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "LevelUtils.h"
#include "Engine/StaticMesh.h"
#include "Engine/StaticMeshActor.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "Components/StaticMeshComponent.h"
#include "GameFramework/WorldSettings.h"
#include "IModelContextProtocolModule.h"
#include "IModelContextProtocolTool.h"
#include "ModelContextProtocolSession.h"
#include "Serialization/JsonSerializer.h"

using namespace LLFlow;

namespace
{
    // 只允许明确建模的 UE 编辑动作。目录、原生对象路径和工具集前缀不能由模型提供。
    const TMap<FString,FString>& RoutesLL()
    {
        static const auto Routes=[]{
            TMap<FString,FString> R;
            for(auto K:{TEXT("GetCurrentLevel"),TEXT("FindActors"),TEXT("GetFolders"),TEXT("AddToSceneFromClass"),
                TEXT("AddToSceneFromAsset"),TEXT("SetActorFolder"),TEXT("SetActorHidden")})R.Add(K,TEXT("EditorToolset.LevelToolset"));
            for(auto K:{TEXT("GetActorTransform"),TEXT("GetActorBounds"),TEXT("GetTags"),TEXT("SetActorTransform"),
                TEXT("SetLabel"),TEXT("AddTag"),TEXT("RemoveTag")})R.Add(K,TEXT("EditorToolset.ActorToolset"));
            for(auto K:{TEXT("GetAssetClass"),TEXT("GetAssetTags")})R.Add(K,TEXT("EditorToolset.AssetToolset"));
            return R;
        }();
        return Routes;
    }
    IModelContextProtocolModule* ServiceLL()
    {
        // 调 UE MCP 进程内工具接口，绝不探测端口、其他工程、桌面 MCP 配置或远端服务。
        return FModuleManager::GetModulePtr<IModelContextProtocolModule>(TEXT("ModelContextProtocol"));
    }
    FString ContentLL(const TSharedPtr<FJsonObject>& Result)
    {
        if(!Result)return {};
        const TArray<TSharedPtr<FJsonValue>>* Parts=nullptr;
        FString Text;
        if(Result->TryGetArrayField(TEXT("content"),Parts))
            for(const auto& Entry:*Parts)
            {
                const TSharedPtr<FJsonObject>* Part=nullptr;
                if(Entry && Entry->TryGetObject(Part) && *Part)Text+=String(Part->ToSharedRef(),TEXT("text"));
            }
        return Text;
    }
    /** 只认 tools 字典中的完整键。errors 字段出现同名工具不能视为已授权。 */
    TSet<FString> DiscoverLL(const TArray<FString>& Names)
    {
        TSet<FString> Found;
        auto* Module=ServiceLL();
        if(!Module)return Found;
        auto Discover=Module->FindTool(TEXT("describe_tools"));
        if(!Discover || !Module->FindTool(TEXT("call_tool")))
        {
            for(const auto& Full:Names)if(Module->FindTool(Full))Found.Add(Full);
            return Found;
        }
        TArray<TSharedPtr<FJsonValue>> Tools;
        for(const auto& Full:Names)Tools.Add(MakeShared<FJsonValueString>(Full));
        auto Input=Data();Input->SetArrayField(TEXT("tool_names"),Tools);
        auto ReplyObject=Discover->Run(Input).JsonObject;
        if(!ReplyObject || Flag(ReplyObject.ToSharedRef(),TEXT("isError")))return Found;
        TSharedPtr<FJsonObject> Doc;
        const TSharedPtr<FJsonObject>* Obj=nullptr;
        if(ReplyObject->TryGetObjectField(TEXT("structuredContent"),Obj))Doc=*Obj;
        else FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(ContentLL(ReplyObject)),Doc);
        if(Doc && Doc->TryGetObjectField(TEXT("tools"),Obj) && *Obj)
            for(const auto& Full:Names)
                if((*Obj)->HasTypedField<EJson::Object>(Full))Found.Add(Full);
        return Found;
    }
}

/** 回调只写入独立的回执，不捕获编辑世界、任务数组或 UI 指针。 */
struct FLLMcpInvocation
{
    TSharedPtr<IModelContextProtocolTool> Tool;
    FModelContextProtocolToolRequestId Id;
    TSharedPtr<FJsonObject> Result;
    TAtomic<bool> bDone{false};
    double Started=FPlatformTime::Seconds();
};

TArray<FString> FLLMcpStep::Available()
{
    TArray<FString> Names,Result;
    for(const auto& Pair:RoutesLL())Names.Add(Pair.Value+TEXT(".")+Pair.Key);
    const auto Allowed=DiscoverLL(Names);
    for(const auto& Pair:RoutesLL())if(Allowed.Contains(Pair.Value+TEXT(".")+Pair.Key))Result.Add(Pair.Key);
    Result.Sort();
    return Result;
}

bool FLLMcpStep::Prepare(FLLSession& Owner,const FData& Edit,FString& Error)
{
    auto Fail=[&](FString Why){Error=TEXT("UE MCP · ")+Why;return false;};
    Intent=Edit;
    Tool=String(Edit,TEXT("tool"));
    Group=RoutesLL().FindRef(Tool);
    if(!Owner.Flow.bUseMcp || Group.IsEmpty())return Fail(TEXT("协同已关闭或不支持这个工具 ")+Tool);
    auto* Host=Owner.Level.Get();
    if(!Host || !GEditor || Host!=GEditor->GetEditorWorldContext().World() || !Owner.Layer.IsValid() ||
       Host->GetCurrentLevel()!=Owner.Layer.Get())return Fail(TEXT("宿主或当前图层已切换"));
    const auto Full=Group+TEXT(".")+Tool;
    if(!DiscoverLL({Full}).Contains(Full))return Fail(TEXT("当前工程未开放 ")+Full);
    bPlace=Tool==TEXT("AddToSceneFromClass") || Tool==TEXT("AddToSceneFromAsset");
    bRead=Tool.StartsWith(TEXT("Get")) || Tool==TEXT("FindActors");
    bStage=bPlace && (Owner.IsDraft() || Owner.bPlaying);
    if(!bPlace && Group!=TEXT("EditorToolset.AssetToolset") && (Owner.IsDraft() || Owner.bPlaying))
        return Fail(TEXT("宿主 Actor 操作请在原关卡执行，不会越过草案或试跑改正式地图"));
    if(!bRead && FLevelUtils::IsLevelLocked(Owner.Layer.Get()))return Fail(TEXT("目标图层锁定"));
    if(Edit->HasField(TEXT("id")) || Edit->HasField(TEXT("arguments")) || Edit->HasField(TEXT("key")))
        return Fail(TEXT("不接受白盒 ID、外部参数或别名"));
    auto SafeName=[](const FString& Name)
    {
        return !Name.TrimStartAndEnd().IsEmpty() && Name.Len()<=96 && !Name.Contains(TEXT("\n")) &&
            !Name.Contains(TEXT("\r")) && !Name.Contains(TEXT("..")) && !Name.Contains(TEXT("\\")) && !Name.Contains(TEXT(":"));
    };
    auto OneActor=[&](const FString& Name,AActor*& Out)
    {
        int32 Count=0;
        for(TActorIterator<AActor> It(Host);It;++It)
            if(It->GetActorLabel().Equals(Name,ESearchCase::IgnoreCase))
            {++Count;Out=*It;}
        return Count;
    };
    const FString Text=String(Edit,TEXT("text"));
    if(Tool==TEXT("GetCurrentLevel") || Tool==TEXT("GetFolders") || Tool==TEXT("FindActors"))
    {
        if(Tool==TEXT("FindActors"))
        {
            if(!SafeName(Text))return Fail(TEXT("请指定要查找的 Actor 名称片段"));
            auto Filter=Data();Filter->SetStringField(TEXT("name"),Text);Args->SetObjectField(TEXT("filter"),Filter);
        }
        Description=TEXT("查询 · ")+Tool+TEXT(" ")+Text;
        return true;
    }
    if(Tool==TEXT("AddToSceneFromAsset") || Group==TEXT("EditorToolset.AssetToolset"))
    {
        Asset=String(Edit,TEXT("asset"));
        if(!Asset.StartsWith(TEXT("/Game/")) || Asset.Contains(TEXT("..")) || Asset.Len()>240 ||
            !FPackageName::IsValidObjectPath(Asset))return Fail(TEXT("需要本工程 /Game/ 下的完整资产对象路径"));
        Args->SetStringField(TEXT("assetPath"),Asset);
        if(bRead){Description=TEXT("查询 · ")+Tool+TEXT(" ")+Asset;return true;}
        const auto Info=FModuleManager::LoadModuleChecked<FAssetRegistryModule>(TEXT("AssetRegistry")).Get().GetAssetByObjectPath(FSoftObjectPath(Asset));
        if(!Info.IsValid() || Info.AssetClassPath!=UStaticMesh::StaticClass()->GetClassPathName())
            return Fail(TEXT("原生放置仅支持已存在的静态网格资产"));
    }
    AActor* Actor=nullptr;
    if(bPlace)
    {
        Label=String(Edit,TEXT("label"));
        if(!SafeName(Label) || Label.StartsWith(TEXT("LL_")) || OneActor(Label,Actor))return Fail(TEXT("名称无效或已经存在 ")+Label);
        FString Kind=String(Edit,TEXT("kind"));
        if(Asset.IsEmpty())
        {
            static const TSet<FString> Classes={TEXT("PointLight"),TEXT("SpotLight"),TEXT("RectLight"),TEXT("DirectionalLight"),
                TEXT("SkyLight"),TEXT("ExponentialHeightFog"),TEXT("CameraActor"),TEXT("TargetPoint"),TEXT("PlayerStart"),
                TEXT("SphereReflectionCapture"),TEXT("BoxReflectionCapture"),TEXT("PostProcessVolume"),TEXT("TriggerBox"),TEXT("TriggerSphere")};
            if(!Classes.Contains(Kind))return Fail(TEXT("未支持的原生类型 ")+Kind);
            Args->SetStringField(TEXT("actorType"),TEXT("/Script/Engine.")+Kind);
        }
        Args->SetStringField(TEXT("name"),Label);
        Description=(bStage?(Owner.bPlaying?TEXT("待退出试跑复核 · "):TEXT("待草案落位复核 · ")):TEXT("放置 · "))+
            (Asset.IsEmpty()?Kind:Asset)+TEXT("  ")+Label;
    }
    else
    {
        Label=String(Edit,TEXT("target"));
        if(!SafeName(Label) || OneActor(Label,Actor)!=1 || !Actor || Actor->GetLevel()!=Owner.Layer.Get() ||
           Actor->IsA<ALLBlock>() || Actor->IsA<AWorldSettings>() || Actor->HasAnyFlags(RF_Transient) ||
           Actor->IsLockLocation() || Actor->IsActorBeingDestroyed() || Label.StartsWith(TEXT("LL_")) ||
           Actor->GetClass()->GetName().Contains(TEXT("LayoutExecutor")))
            return Fail(TEXT("目标不存在、不唯一、锁定或是受管对象。白盒请走快速编辑"));
        Target=Actor;
        Original=Actor->GetPathName()+TEXT("/")+Actor->GetActorLabel();
        Args->SetStringField(TEXT("actor"),Actor->GetPathName());
        Description=Tool+TEXT(" · ")+Label;
        if(bRead)return true;
        if(Tool==TEXT("SetActorTransform"))
        {
            Pose=Actor->GetActorTransform();
            Original+=Pose.ToString();
        }
        else if(Tool==TEXT("SetActorHidden"))
        {
            bool bHidden=false;
            if(!Edit->TryGetBoolField(TEXT("hidden"),bHidden))return Fail(TEXT("需要明确隐藏或显示"));
            Args->SetBoolField(TEXT("bHidden"),bHidden);
            Original+=Actor->IsTemporarilyHiddenInEditor()?TEXT("隐藏"):TEXT("显示");
            Description+=bHidden?TEXT(" → 隐藏"):TEXT(" → 显示");
            return true;
        }
        else
        {
            if(!SafeName(Text))return Fail(TEXT("标签、文件夹或名称无效"));
            if(Tool==TEXT("SetLabel"))
            {
                AActor* Other=nullptr;
                if(Text.StartsWith(TEXT("LL_")) || OneActor(Text,Other))return Fail(TEXT("新名称已被占用"));
                Args->SetStringField(TEXT("label"),Text);
            }
            else if(Tool==TEXT("SetActorFolder"))
            {
                Args->SetStringField(TEXT("folderPath"),Text);Original+=Actor->GetFolderPath().ToString();
            }
            else
            {
                Args->SetStringField(TEXT("tag"),Text);Original+=Actor->ActorHasTag(*Text)?TEXT("1"):TEXT("0");
            }
            Description+=TEXT(" → ")+Text;
            return true;
        }
    }
    FVector Location=Pose.GetLocation(),Euler=Pose.GetRotation().Euler(),Scale=Pose.GetScale3D();
    if(((bPlace || Edit->HasField(TEXT("positionCm"))) && !Vector(Edit,TEXT("positionCm"),Location)) ||
       (Edit->HasField(TEXT("rotationEulerDegrees")) && !Vector(Edit,TEXT("rotationEulerDegrees"),Euler)) ||
       (Edit->HasField(TEXT("scale")) && !Vector(Edit,TEXT("scale"),Scale)) || Scale.GetMin()<=.001 || Scale.GetMax()>1000. ||
       (!bPlace && !Edit->HasField(TEXT("positionCm")) && !Edit->HasField(TEXT("rotationEulerDegrees")) && !Edit->HasField(TEXT("scale"))))
        return Fail(TEXT("原生变换参数无效"));
    Pose=FTransform(FQuat::MakeFromEuler(Euler),Location,Scale);
    auto Rotation=Data();
    Rotation->SetNumberField(TEXT("pitch"),Euler.Y);Rotation->SetNumberField(TEXT("yaw"),Euler.Z);Rotation->SetNumberField(TEXT("roll"),Euler.X);
    auto Transform=bPlace?Data():Args;
    Transform->SetObjectField(TEXT("translation"),Vec(Location));Transform->SetObjectField(TEXT("rotation"),Rotation);
    Transform->SetObjectField(bPlace?TEXT("scale3D"):TEXT("scale"),Vec(Scale));
    if(bPlace)Args->SetObjectField(TEXT("xform"),Transform);
    else Args->SetBoolField(TEXT("bWorldSpace"),true);
    Description+=FString::Printf(TEXT("\n位置 %.1f, %.1f, %.1f cm"),Location.X,Location.Y,Location.Z);
    if(!Euler.IsNearlyZero() || !bPlace)Description+=TEXT("  旋转 ")+Euler.ToCompactString();
    if(!Scale.Equals(FVector::OneVector) || !bPlace)Description+=TEXT("  缩放 ")+Scale.ToCompactString();
    return true;
}

void FLLMcpStep::Abort()
{
    if(Call && Call->Tool && !Call->bDone.Load())Call->Tool->CancelAsync(Call->Id);
    Call.Reset();
}

bool FLLMcpStep::Advance(FLLSession& Owner,bool& bDone,FString& Error)
{
    bDone=false;
    auto Fail=[&](FString Why){Error=TEXT("UE MCP · ")+Tool+TEXT(" · ")+Why;Abort();return false;};
    if(!Owner.Flow.bUseMcp)return Fail(TEXT("协同已关闭"));
    if(!GEditor || !Owner.IsOpen() || !Owner.Level.IsValid() || Owner.Level.Get()!=GEditor->GetEditorWorldContext().World() ||
       Owner.Layer.Get()!=Owner.Level->GetCurrentLevel() || !Owner.Current())return Fail(TEXT("世界或图层已切换"));
    if(!bStarted)
    {
        FString Why;
        FLLMcpStep Checked;
        if(!Checked.Prepare(Owner,Intent,Why))return Fail(Why);
        if(Checked.bStage!=bStage || Checked.Target!=Target || Checked.Original!=Original ||
            Checked.Description!=Description)return Fail(TEXT("预览对象或参数已经改变，请重新核对"));
        bStarted=true;
        if(bStage)
        {
            auto& List=Owner.bPlaying?Owner.McpQueue.Trial:Owner.McpQueue.Draft;
            if(List.Num()>=12)return Fail(TEXT("待放置原生件已满，请先处理这一批"));
            for(const auto& Existing:List)
                if(String(Existing,TEXT("label")).Equals(Label,ESearchCase::IgnoreCase))return Fail(TEXT("已有同名待放置件"));
            List.Add(Intent);
            if(!Owner.bPlaying)Owner.bDraftDirty=true;
            Receipt=Owner.bPlaying?TEXT("待退出试跑后复核，未写入关卡"):TEXT("待草案落位后复核，未写入关卡");
            bDone=true;
            return true;
        }
        auto* Module=ServiceLL();
        if(!Module)return Fail(TEXT("当前工程没有可用的 Unreal MCP"));
        auto Handler=Module->FindTool(TEXT("call_tool"));
        auto Payload=Args;
        if(Handler)
        {
            Payload=Data();
            Payload->SetStringField(TEXT("toolset_name"),Group);
            Payload->SetStringField(TEXT("tool_name"),Tool);
            Payload->SetObjectField(TEXT("arguments"),Args);
        }
        else Handler=Module->FindTool(Group+TEXT(".")+Tool);
        if(!Handler)return Fail(TEXT("工具不可用"));
        Call=MakeShared<FLLMcpInvocation>();
        const auto State=Call;
        State->Tool=Handler;
        State->Id.InvocationId=FGuid::NewGuid();
        State->Id.SessionId=Owner.Flow.SessionId();
        State->Id.InvocationSerial=1;
        UE_LOG(LogTemp,Display,TEXT("LiveLayout route=UE-MCP tool=%s.%s"),*Group,*Tool);
        Handler->RunAsync(State->Id,Payload,[State](const FModelContextProtocolToolResult& R)
        {
            State->Result=R.JsonObject;
            State->bDone.Store(true);
        });
    }
    if(!Call)return Fail(TEXT("该步已结束，不会重复提交"));
    if(!Call->bDone.Load())
    {
        if(FPlatformTime::Seconds()-Call->Started>15.)return Fail(TEXT("回执超时，请先核对现场，不会自动重试"));
        return true;
    }
    auto ReplyObject=Call->Result;
    Call.Reset();
    if(!ReplyObject)return Fail(TEXT("未收到有效回执"));
    FString Text=ContentLL(ReplyObject);
    if(Flag(ReplyObject.ToSharedRef(),TEXT("isError")))return Fail(Text.Left(240));
    if(bRead)
    {
        const TSharedPtr<FJsonObject>* Body=nullptr;
        if(Text.IsEmpty() && ReplyObject->TryGetObjectField(TEXT("structuredContent"),Body) && *Body)
            Text=FLLRecords::EncodeText(Body->ToSharedRef());
        if(Tool==TEXT("GetActorTransform") && Target.IsValid() && !Text.IsEmpty())
        {
            const FTransform Actual=Target->GetActorTransform();
            const auto P=Actual.GetLocation(),R=Actual.GetRotation().Euler(),S=Actual.GetScale3D();
            Receipt=FString::Printf(TEXT("位置  %.1f  %.1f  %.1f cm\n旋转  %.1f  %.1f  %.1f°\n缩放  %.2f  %.2f  %.2f"),
                P.X,P.Y,P.Z,R.X,R.Y,R.Z,S.X,S.Y,S.Z);
        }
        else
        {
            TArray<FString> Words;Text.ParseIntoArrayWS(Words);
            Receipt=Words.IsEmpty()?TEXT("未找到结果"):FString::Join(Words,TEXT(" ")).Left(540);
        }
    }
    else
    {
        if(Owner.bPlaying || Owner.IsDraft() || GEditor->PlayWorld)return Fail(TEXT("写入后世界已切换，请核对现场"));
        auto* A=Target.Get();
        if(bPlace)
        {
            for(TActorIterator<AActor> It(Owner.Level.Get());It;++It)
                if(It->GetLevel()==Owner.Layer.Get() && It->GetActorLabel()==Label)
                {
                    if(A)return Fail(TEXT("重名，无法核实创建结果"));
                    A=*It;
                }
        }
        if(!A || A->GetWorld()!=Owner.Level.Get() || A->GetLevel()!=Owner.Layer.Get())return Fail(TEXT("未找到预期对象，请核对现场"));
        const auto Value=String(Intent,TEXT("text"));
        if((bPlace && A->GetClass()->GetName()!=(Asset.IsEmpty()?String(Intent,TEXT("kind")):TEXT("StaticMeshActor"))) ||
           (!Asset.IsEmpty() && (!Cast<AStaticMeshActor>(A) || GetPathNameSafe(CastChecked<AStaticMeshActor>(A)->GetStaticMeshComponent()->GetStaticMesh())!=Asset)) ||
           ((bPlace || Tool==TEXT("SetActorTransform")) && !A->GetActorTransform().Equals(Pose,.05)) ||
           (Tool==TEXT("SetLabel") && A->GetActorLabel()!=Value) ||
           (Tool==TEXT("SetActorFolder") && A->GetFolderPath().ToString()!=Value) ||
           (Tool==TEXT("SetActorHidden") && A->IsTemporarilyHiddenInEditor()!=Flag(Intent,TEXT("hidden"))) ||
           (Tool==TEXT("AddTag") && !A->ActorHasTag(*Value)) || (Tool==TEXT("RemoveTag") && A->ActorHasTag(*Value)))
            return Fail(TEXT("原生工具返回成功，但现场读回与预期不符，请核对后再操作"));
        Receipt=TEXT("已核验 · ")+A->GetActorLabel();
    }
    bDone=true;
    UE_LOG(LogTemp,Display,TEXT("LiveLayout route=UE-MCP verified=%s"),*Tool);
    return true;
}

FString FLLMcpStep::Path(const FTask& T,int32 Index)
{
    if(T.Source==EOrigin::MCP)return TEXT("UE MCP · 外部");
    if(T.Steps.IsValidIndex(Index))return T.Steps[Index].NativeTool?TEXT("UE MCP"):TEXT("快速编辑");
    int32 Count=0;
    for(const auto& Step:T.Steps)if(Step.NativeTool)++Count;
    if(!Count)return TEXT("快速编辑");
    return Count==T.Steps.Num()?TEXT("UE MCP"):TEXT("快速编辑 → UE MCP");
}

FString FLLMcpStep::Summary(const FTask& T)
{
    FString Out;
    for(int32 I=0;I<T.Steps.Num();++I)
        if(auto N=T.Steps[I].NativeTool)
        {
            Out+=FString::Printf(TEXT("\n%d · UE MCP · %s"),I+1,*N->Description);
            if(!N->Receipt.IsEmpty())Out+=TEXT("\n")+N->Receipt;
        }
    return Out;
}
