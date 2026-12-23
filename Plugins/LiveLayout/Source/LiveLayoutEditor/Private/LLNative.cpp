#include "LLNative.h"
#include "LLSession.h"
#include "LLWorkflow.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "Engine/StaticMesh.h"
#include "PhysicsEngine/BodyInstance.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/World.h"
#include "Engine/Level.h"
#include "EngineUtils.h"
#include "Editor.h"
#include "LevelUtils.h"
#include "Misc/PackageName.h"
#include "Misc/FileHelper.h"
#include "Misc/Crc.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "HAL/FileManager.h"

using namespace LLFlow;

namespace
{
    bool NativeWorldLL(FLLSession& S)
    {
        return S.IsOpen() && !S.IsDraft() && !S.bPlaying && S.CanEditNow() && S.Level.IsValid() && S.Layer.IsValid() &&
            S.Level.Get()==GEditor->GetEditorWorldContext().World() && S.Layer.Get()==S.Level->GetCurrentLevel() &&
            !S.Flow.Running() && !S.bConfirmTool && !S.bPressed;
    }

    bool IsLockedLL(const AActor* A)
    {
        if(!A || A->IsLockLocation() || FLevelUtils::IsLevelLocked(A->GetLevel()))return true;
        FString File;
        return FPackageName::DoesPackageExist(A->GetPackage()->GetName(),&File) && IFileManager::Get().IsReadOnly(*File);
    }

    bool ValidOutputLL(const FString& Path)
    {
        return Path.StartsWith(TEXT("/Game/")) && Path.Len()<140 && !Path.Contains(TEXT("..")) &&
            FPackageName::IsValidLongPackageName(Path/TEXT("SM_Check")) && !Path.Contains(TEXT("//"));
    }
}

namespace LLNative
{
    bool Occupied(const FString& Asset)
    {
        if(FPackageName::DoesPackageExist(Asset))return true;
        auto* Package=FindPackage(nullptr,*Asset);
        return Package && (Package->IsDirty() || !UPackage::IsEmptyPackage(Package));
    }

    FString Stamp(const FString& Package)
    {
        FString File;
        if(!FPackageName::DoesPackageExist(Package,&File))return FString();
        TArray<uint8> Buffer;
        if (IFileManager::Get().FileSize(*File)>128*1024*1024 || !FFileHelper::LoadFileToArray(Buffer,*File))return FString();
        return FString::Printf(TEXT("%d-%08x"),Buffer.Num(),FCrc::MemCrc32(Buffer.GetData(),Buffer.Num()));
    }
}

FGuid FLLNative::SourceId(const AActor* Actor)
{
    FGuid Key;
    if(Actor && Actor->IsA<AStaticMeshActor>())
        for(auto Tag:Actor->Tags)
        {
            FString Value=Tag.ToString();
            if(Value.RemoveFromStart(TEXT("LLSource_")) && FGuid::Parse(Value,Key))return Key;
        }
    return FGuid();
}
AStaticMeshActor* FLLNative::Find(UWorld* W,FGuid Id)
{
    if(W && Id.IsValid())
        for(TActorIterator<AStaticMeshActor> It(W);It;++It)if(SourceId(*It)==Id)return *It;
    return nullptr;
}

bool FLLNative::CheckDependencies(UObject* Asset,FString& Reason)
{
    if(!Asset || Asset->GetOutermost()==GetTransientPackage() || !Asset->IsAsset())
    {Reason=TEXT("材质或网格不是可独立保存的资产");return false;}
    auto& Registry=FModuleManager::LoadModuleChecked<FAssetRegistryModule>(TEXT("AssetRegistry")).Get();
    TArray<FName> Pending{Asset->GetOutermost()->GetFName()};
    TSet<FName> Checked;
    while(!Pending.IsEmpty())
    {
        auto Name=Pending.Pop(EAllowShrinking::No);
        if(Checked.Contains(Name))continue;
        Checked.Add(Name);
        if(Checked.Num()>8192){Reason=TEXT("依赖范围过大，需人工复查");return false;}
        const FString Path=Name.ToString();
        if(Path.StartsWith(TEXT("/LiveLayout/")) || Path==TEXT("/Script/LiveLayoutRuntime") ||
            Path==TEXT("/Script/LiveLayoutEditor") || Path==TEXT("/Script/LiveLayoutToolsets"))
        {Reason=TEXT("资产仍依赖插件  ")+Path;return false;}
        if(Path.StartsWith(TEXT("/Script/")) || Path.StartsWith(TEXT("/Engine/")))continue;
        if(!FPackageName::DoesPackageExist(Path))
        {Reason=TEXT("缺少依赖包或尚未保存  ")+Path;return false;}
        if(auto* Package=FindPackage(nullptr,*Path);Package && Package->IsDirty())
        {Reason=TEXT("依赖存在未保存的修改  ")+Path;return false;}
        TArray<FName> Children;Registry.GetDependencies(Name,Children,UE::AssetRegistry::EDependencyCategory::Package);
        Pending.Append(Children);
    }
    return true;
}

/** 将碰撞通道和重叠开关纳入预览快照，防止忽略 UE 细节面板中的手改。 */
FString FLLNative::CollisionSignature(const UPrimitiveComponent* C)
{
    if(!C || !C->GetOwner())return FString();
    FString S=FString::Printf(TEXT("%s/%d/%d/%d/%d/"),*C->GetCollisionProfileName().ToString(),
        int32(C->GetCollisionObjectType()),int32(C->BodyInstance.GetCollisionEnabled(false)),
        int32(C->GetGenerateOverlapEvents()),int32(C->GetOwner()->GetActorEnableCollision()));
    // ECC_MAX 包含过时的非序列化标记，只遍历响应容器实际存储的通道。
    for(uint8 Value:C->GetCollisionResponseToChannels().EnumArray)S.AppendChar(TCHAR('0'+Value));
    return S;
}

/** 原生 Actor 自带批次标签，撤销回旧版本仍可精确找到当时的参数、位置与碰撞。 */
FString FLLNative::Archive(FLLSession& Owner,FGuid Id,const FString& Revision) const
{
    auto Base=FLLRecords::Directory(Owner.Level.Get())/TEXT("Native");
    if(!Revision.IsEmpty())Base=Base/TEXT("Versions")/Revision;
    return Base/(Id.ToString()+TEXT(".json"));
}

FString FLLNative::AssetReceipt(FLLSession& Owner,const FLLExportItem& Row) const
{
    return FLLRecords::Directory(Owner.Level.Get())/TEXT("Native/Meshes")/
        (Row.Source.Shape.Id.ToString()+FString::Printf(TEXT("-%08x.json"),FCrc::StrCrc32(*Row.Asset)));
}

/** 写入可独立核验的磁盘清单。中途退出时也能分清新资产、复用资产和未执行项。 */
bool FLLNative::WriteBatch(FLLSession& Owner,const FString& Outcome,const FString& Detail) const
{
    if(Ticket.IsEmpty())return false;
    auto Batch=Result();
    Batch->SetStringField(TEXT("outcome"),Outcome);
    Batch->SetStringField(TEXT("notice"),Detail);
    Batch->SetStringField(TEXT("when"),FDateTime::UtcNow().ToIso8601());
    return FLLRecords::Write(FLLRecords::Directory(Owner.Level.Get())/TEXT("Native/Batches")/(Ticket+TEXT(".json")),Batch);
}

void FLLNative::Clear()
{
    CancelCompare();
    Ticket.Empty();Session.Empty();Items.Reset();Page=0;
    Message.Empty();bFromTool=bApproved=bDone=false;
}

void FLLNative::CancelCompare()
{
    for(auto& C:Comparison)
        if(C.IsValid())C->DestroyComponent();
    Comparison.Empty();bCompare=false;
}

void FLLNative::SelectAll(FLLSession& Owner)
{
    if(!NativeWorldLL(Owner))return;
    Clear();Selection.Empty();
    for(auto& It:Owner.Design())
        if(auto* A=FLLCommands::Find(Owner.Level.Get(),It.Key);A && A->GetLevel()==Owner.Layer.Get())Selection.Add(It.Key);
}

void FLLNative::Toggle(FGuid Id)
{
    Clear();
    if(Selection.Contains(Id))Selection.Remove(Id);
    else if(Id.IsValid())Selection.Add(Id);
}

void FLLNative::Move(int32 Delta)
{
    if(Items.Num())Page=(Page+Delta+Items.Num())%Items.Num();
}

bool FLLNative::Fail(FString Reason)
{
    Message=MoveTemp(Reason);bApproved=false;
    return false;
}

bool FLLNative::Prepare(FLLSession& Owner,const TSet<FGuid>& Ids,bool bTool)
{
    Clear();
    if(!NativeWorldLL(Owner))return Fail(TEXT("请在宿主关卡结束试跑、绘制与未决任务"));
    if(!ValidOutputLL(Directory))return Fail(TEXT("请指定 /Game/ 下的有效目录"));
    if(Ids.IsEmpty() || Ids.Num()>512)return Fail(TEXT("请选择 1 至 512 个当前关卡对象"));
    if(!Material.IsNull() && !Material.LoadSynchronous())return Fail(TEXT("指定材质不可用"));
    FString Problem;
    auto* World=Owner.Level.Get();
    TArray<FGuid> Keys=Ids.Array(); Keys.Sort();
    TSet<FGuid> Duplicates,Seen;
    for(TActorIterator<AStaticMeshActor> It(World);It;++It)
    {
        const auto Key=SourceId(*It);
        if(!Ids.Contains(Key))continue;
        if(Seen.Contains(Key))Duplicates.Add(Key);
        Seen.Add(Key);
    }
    for(auto Id:Keys)
    {
        auto* Block=FLLCommands::Find(World,Id);
        auto* Existing=Find(World,Id);
        auto& Row=Items.AddDefaulted_GetRef();
        Row.Actor=Block;Row.Existing=Existing;Row.Source.Shape.Id=Id;
        auto Check=[&]()->bool
        {
            if((Block && Existing) || Duplicates.Contains(Id)){Row.Issue=TEXT("存在同源重件，请先确认场景对象");return false;}
            AActor* A=Block?static_cast<AActor*>(Block):static_cast<AActor*>(Existing);
            if(!A || A->GetLevel()!=Owner.Layer.Get() || IsLockedLL(A) || (Block && Block->Shape.bProtected))
            {Row.Issue=TEXT("对象未加载、已锁定或不在当前层");return false;}
            Row.Parent=A->GetAttachParentActor();Row.Socket=A->GetAttachParentSocketName();
            Row.Folder=A->GetFolderPath();Row.Label=A->GetActorLabel();
            if(Existing)
            {
                Row.bAlready=true;
                auto* C=Existing->GetStaticMeshComponent();
                FString Revision;
                for(auto Tag:Existing->Tags)
                {
                    FString Token=Tag.ToString();
                    FGuid Code;
                    if(Token.RemoveFromStart(TEXT("LLRevision_")) && FGuid::Parse(Token,Code))Revision=Code.ToString();
                }
                auto Manifest=FLLRecords::Read(Archive(Owner,Id,Revision));
                if(!Manifest || !FLLRecords::Decode(Manifest,Row.Source) || Row.Source.Shape.Id!=Id || !C || !C->GetStaticMesh())
                {Row.Issue=TEXT("没有可核验的原生来源清单");return false;}
                Row.Asset=String(Manifest.ToSharedRef(),TEXT("asset"));
                Row.MaterialPath=String(Manifest.ToSharedRef(),TEXT("material"));
                Row.AssetStamp=String(Manifest.ToSharedRef(),TEXT("stamp"));
                Row.Collision=CollisionSignature(C);
                const FString SavedCollision=String(Manifest.ToSharedRef(),TEXT("collisionState"));
                if(C->GetStaticMesh()->GetOutermost()->GetName()!=Row.Asset || C->GetStaticMesh()->GetOutermost()->IsDirty() ||
                    Row.AssetStamp.IsEmpty() || LLNative::Stamp(Row.Asset)!=Row.AssetStamp ||
                    !Row.Source.Pose.Equals(A->GetActorTransform(),.0001) || !C->GetMaterial(0) ||
                    C->GetMaterial(0)->GetPathName()!=Row.MaterialPath ||
                    (SavedCollision.IsEmpty()?!C->IsQueryCollisionEnabled():SavedCollision!=Row.Collision))
                {
                    if(SavedCollision!=Row.Collision)
                    {
                        UE_LOG(LogTemp,Display,TEXT("LiveLayout protected collision %s / %s"),*SavedCollision,*Row.Collision);
                        Row.Issue=TEXT("原生碰撞设置已变化，已保留");
                    }
                    else Row.Issue=TEXT("原生材质、网格或变换已被修改，已保留");
                    return false;
                }
                if(!CheckDependencies(C->GetMaterial(0),Row.Issue) || !CheckDependencies(C->GetStaticMesh(),Row.Issue))return false;
                Row.Original=C->GetMaterial(0);Row.Result=C->GetMaterial(0);
                if(!Material.IsNull() && Material.Get()!=Row.Result.Get())
                {Row.Issue=TEXT("目标已经原生化，换材质请使用 UE 或还原参数");return false;}
                return true;
            }
            Row.Source={Block->Shape,Block->GetActorTransform()};
            if(!ALLBlock::Validate(Block->Shape,Row.Issue))return false;
            Row.Collision=CollisionSignature(Block->Mesh());
            Row.Original=Block->Mesh()->GetMaterial(0);
            Row.Result=Material.IsNull()?Row.Original.Get():Material.Get();
            if(!CheckDependencies(Row.Result.Get(),Row.Issue))return false;
            Row.MaterialPath=Row.Result->GetPathName();
            // 摆放位姿由 Actor 保存，微小的父子变换舍入不能生成新的网格资产。
            const FLLItem MeshKey{Row.Source.Shape,FTransform::Identity};
            Row.Asset=Directory/(TEXT("SM_LL_")+Id.ToString()+TEXT("_")+FLLRecords::Fingerprint(MeshKey));
            if(LLNative::Occupied(Row.Asset))
            {
                auto Manifest=FLLRecords::Read(AssetReceipt(Owner,Row));
                if(!Manifest)Manifest=FLLRecords::Read(Archive(Owner,Id));
                FLLItem FromDisk;
                if(!Manifest || !FLLRecords::Decode(Manifest,FromDisk) || !(FromDisk.Shape==Row.Source.Shape) ||
                    String(Manifest.ToSharedRef(),TEXT("asset"))!=Row.Asset ||
                    String(Manifest.ToSharedRef(),TEXT("material"))!=Row.MaterialPath ||
                    (Row.AssetStamp=LLNative::Stamp(Row.Asset)).IsEmpty() ||
                    String(Manifest.ToSharedRef(),TEXT("stamp"))!=Row.AssetStamp)
                {Row.Issue=TEXT("同名资产已存在或手改过，请更换目录");return false;}
                Row.bReuse=true;
            }
            return true;
        };
        if(!Check() && Problem.IsEmpty())Problem=Row.Issue;
    }
    if(!Problem.IsEmpty())return Fail(Problem);
    Session=Owner.Flow.SessionId();
    Ticket=FGuid::NewGuid().ToString();bFromTool=bTool;
    Until=FPlatformTime::Seconds()+300.;
    Message=TEXT("清单已就绪。确认后创建资产，关卡请另行保存");
    return true;
}

bool FLLNative::Confirm(FLLSession& Owner,const FLLExportItem& Row,FString& Error) const
{
    if(!NativeWorldLL(Owner) || Session!=Owner.Flow.SessionId() || FPlatformTime::Seconds()>Until ||
        Ticket.IsEmpty() || (bFromTool && !bApproved)){Error=TEXT("预览过期或尚未授权");return false;}
    if(!CheckDependencies(Row.Result.Get(),Error))return false;
    if(Row.bAlready)
    {
        auto* Existing=Row.Existing.Get();
        if(!Existing || Find(Owner.Level.Get(),Row.Source.Shape.Id)!=Existing || IsLockedLL(Existing) ||
            !Row.Source.Pose.Equals(Existing->GetActorTransform(),.0001) || Existing->GetLevel()!=Owner.Layer.Get() ||
            Existing->GetFolderPath()!=Row.Folder || Existing->GetActorLabel()!=Row.Label ||
            Existing->GetAttachParentActor()!=Row.Parent.Get() || Existing->GetAttachParentSocketName()!=Row.Socket ||
            CollisionSignature(Existing->GetStaticMeshComponent())!=Row.Collision ||
            Existing->GetStaticMeshComponent()->GetMaterial(0)!=Row.Result.Get() ||
            !Existing->GetStaticMeshComponent()->GetStaticMesh() ||
            Existing->GetStaticMeshComponent()->GetStaticMesh()->GetPackage()->GetName()!=Row.Asset ||
            Existing->GetStaticMeshComponent()->GetStaticMesh()->GetPackage()->IsDirty() ||
            Row.AssetStamp!=LLNative::Stamp(Row.Asset))
        {Error=TEXT("原生件在预览后已修改，请重新核对");return false;}
        return true;
    }
    auto* A=Row.Actor.Get();
    if(!A || A!=FLLCommands::Find(Owner.Level.Get(),Row.Source.Shape.Id) || IsLockedLL(A) || A->GetLevel()!=Owner.Layer.Get() ||
        !Row.Source.Same({A->Shape,A->GetActorTransform()}) || A->GetFolderPath()!=Row.Folder || Row.Label!=A->GetActorLabel() ||
        A->GetAttachParentActor()!=Row.Parent.Get() || A->GetAttachParentSocketName()!=Row.Socket ||
        CollisionSignature(A->Mesh())!=Row.Collision || A->Mesh()->GetMaterial(0)!=Row.Original.Get() || Find(Owner.Level.Get(),Row.Source.Shape.Id) || !Row.Result.IsValid())
    {Error=TEXT("预览后对象已变化，未替换");return false;}
    return true;
}

/** 以无碰撞的临时网格在选区侧面并排预览。原件的材质、可见性和碰撞保持原值。 */
void FLLNative::Compare(FLLSession& Owner)
{
    if(bCompare){CancelCompare();return;}
    if(!NativeWorldLL(Owner) || Ticket.IsEmpty() || bDone){Owner.Report(TEXT("请先预览尚未发布的选区"));return;}
    FBox Extent(ForceInit);
    for(auto& Row:Items) Extent+=Bounds(Row.Source);
    const FVector Shift(0,Extent.GetSize().Y+125.,0);
    for(auto& Row:Items)
    {
        if(!Row.Result.IsValid())continue;
        UE::Geometry::FDynamicMesh3 Shape;
        FString Error;
        if(!Row.Source.Shape.Build(Shape,Error))continue;
        auto* C=NewObject<UDynamicMeshComponent>(GetTransientPackage(),NAME_None,RF_Transient);
        C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        C->SetCanEverAffectNavigation(false);
        C->SetGenerateOverlapEvents(false);
        C->SetMesh(MoveTemp(Shape));C->SetMaterial(0,Row.Result.Get());
        auto Pose=Row.Source.Pose;Pose.AddToTranslation(Shift);C->SetWorldTransform(Pose);
        C->RegisterComponentWithWorld(Owner.Level.Get());
        Comparison.Emplace(C);
    }
    bCompare=Comparison.Num()>0;
    Owner.Focus=Extent.GetCenter()+Shift*.5;
    Owner.Distance=FMath::Max(840.,Extent.GetSize().Size()*2.);
    Owner.Navigate(FVector2D::ZeroVector,false,0.);
}

FString FLLNative::Description() const
{
    if(!Items.IsValidIndex(Page))return Message.IsEmpty()?TEXT("点选白盒。Ctrl 多选。\n现有材质默认原样保留。"):Message;
    const auto& Row=Items[Page];
    const FString Action=Row.bAlready?TEXT("已原生化"):Row.bReuse?TEXT("复用资产"):TEXT("创建网格");
    return FString::Printf(TEXT("%d / %d    %s\n%s\n%s\n材质   %s\n碰撞   逐三角面\n%s"),Page+1,Items.Num(),*Action,*Row.Label,
        *Row.Asset,*FPackageName::GetShortName(Row.MaterialPath),Row.Issue.IsEmpty()?*Message:*Row.Issue);
}

TSharedRef<FJsonObject> FLLNative::Result() const
{
    auto R=Ticket.IsEmpty()?Failure(Message):Reply(bDone?TEXT("Published"):bApproved?TEXT("Approved"):TEXT("Previewed"));
    R->SetStringField(TEXT("previewId"),Ticket);R->SetStringField(TEXT("notice"),Message);
    R->SetBoolField(TEXT("mapSaved"),false);
    TArray<TSharedPtr<FJsonValue>> Rows;
    for(const auto& Item:Items)
    {
        auto A=Data();
        A->SetStringField(TEXT("id"),Item.Source.Shape.Id.ToString());A->SetStringField(TEXT("asset"),Item.Asset);
        A->SetStringField(TEXT("material"),Item.MaterialPath);A->SetStringField(TEXT("conflict"),Item.Issue);
        A->SetBoolField(TEXT("exists"),Item.bAlready);
        A->SetStringField(TEXT("collision"),TEXT("ComplexAsSimple"));
        A->SetBoolField(TEXT("created"),Item.bCreated);
        if(!Item.RecoveredFile.IsEmpty())A->SetStringField(TEXT("recoveredFile"),Item.RecoveredFile);
        A->SetBoolField(TEXT("reused"),Item.bReuse);
        A->SetStringField(TEXT("stamp"),Item.AssetStamp);
        Rows.Add(MakeShared<FJsonValueObject>(A));
    }
    R->SetArrayField(TEXT("assets"),Rows);return R;
}
