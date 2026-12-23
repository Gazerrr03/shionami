#include "LLNative.h"
#include "LLSession.h"
#include "LLWorkflow.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "Components/StaticMeshComponent.h"
#include "DynamicMesh/DynamicMesh3.h"
#include "DynamicMeshToMeshDescription.h"
#include "Editor.h"
#include "Engine/Level.h"
#include "Engine/World.h"
#include "Engine/StaticMesh.h"
#include "Engine/CollisionProfile.h"
#include "LevelUtils.h"
#include "MeshDescription.h"
#include "Misc/PackageName.h"
#include "PhysicsEngine/BodySetup.h"
#include "PhysicsEngine/BodyInstance.h"
#include "ScopedTransaction.h"
#include "StaticMeshAttributes.h"
#include "StaticMeshCompiler.h"
#include "StaticMeshResources.h"
#include "UObject/SavePackage.h"
#include "UObject/ReferencerFinder.h"
#include "HAL/FileManager.h"

namespace LLNative
{
    FString Stamp(const FString& Package);
    bool Occupied(const FString& Asset);

    /** 只移出本批新建、原样未改且无磁盘或内存引用的网格。不能证明时保留文件。 */
    static bool Recover(FLLExportItem& Row,UStaticMesh* Mesh,const FString& Directory)
    {
        if(!Row.bCreated || Row.bReuse || Row.bAlready || !IsValid(Mesh) || Mesh->IsRooted() ||
            !Row.Asset.StartsWith(TEXT("/Game/")) || Mesh->GetOutermost()->GetName()!=Row.Asset ||
            Mesh->GetOutermost()->IsDirty() || Row.AssetStamp.IsEmpty() || IsGarbageCollecting())return false;
        auto& Registry=FModuleManager::LoadModuleChecked<FAssetRegistryModule>(TEXT("AssetRegistry")).Get();
        if(Registry.IsLoadingAssets())return false;
        TArray<FName> From;
        Registry.GetReferencers(Mesh->GetOutermost()->GetFName(),From,UE::AssetRegistry::EDependencyCategory::Package);
        if(!From.IsEmpty())return false;
        const TArray<UObject*> Objects{Mesh};
        for(auto* Object:FReferencerFinder::GetAllReferencers(Objects,nullptr,EReferencerFinderFlags::SkipInnerReferences))
            if(Object && Object!=Mesh && Object!=Mesh->GetOutermost() && !Object->IsIn(Mesh))return false;
        FString Source;
        if(!FPackageName::DoesPackageExist(Row.Asset,&Source) || !Source.EndsWith(TEXT(".uasset")) ||
            !FPaths::IsUnderDirectory(FPaths::ConvertRelativePathToFull(Source),FPaths::ConvertRelativePathToFull(FPaths::ProjectContentDir())))return false;
        auto& Files=IFileManager::Get();
        for(const auto* Extra:{TEXT("uexp"),TEXT("ubulk"),TEXT("uptnl"),TEXT("upayload")})
            if(Files.FileExists(*FPaths::ChangeExtension(Source,Extra)))return false;
        const auto Dest=Directory/FPaths::GetCleanFilename(Source);
        if(Files.IsReadOnly(*Source) || Files.FileExists(*Dest) || !Files.MakeDirectory(*Directory,true) ||
            Stamp(Row.Asset)!=Row.AssetStamp || !Files.Move(*Dest,*Source,false,false,false,true))return false;
        Row.RecoveredFile=FPaths::GetCleanFilename(Dest);
        FAssetRegistryModule::AssetDeleted(Mesh);
        Mesh->ClearFlags(RF_Public|RF_Standalone);
        Mesh->Rename(nullptr,GetTransientPackage(),REN_DontCreateRedirectors|REN_DoNotDirty|REN_NonTransactional);
        return true;
    }

    /** 将白盒自身的三角面、逐角点法线和 UV 提交到可在 UE 中继续编辑的源模型。 */
    static UStaticMesh* Build(FLLExportItem& Row,FString& Why)
    {
        auto Fail=[&](const TCHAR* Reason)->UStaticMesh* {Why=Reason;return nullptr;};
        if(Row.bReuse)
        {
            if(Stamp(Row.Asset)!=Row.AssetStamp)return Fail(TEXT("磁盘上的原生资源已变化"));
            auto* Asset=LoadObject<UStaticMesh>(nullptr,*(Row.Asset+TEXT(".")+FPackageName::GetShortName(Row.Asset)));
            if(!Asset || Asset->GetOutermost()->IsDirty() || !Asset->GetBodySetup() ||
                Asset->GetBodySetup()->CollisionTraceFlag!=CTF_UseComplexAsSimple || Asset->GetMaterial(0)!=Row.Result.Get())
                return Fail(TEXT("原生资产存在手改，停止复用"));
            return Asset;
        }
        if(Occupied(Row.Asset))
            return Fail(TEXT("目标已存在，未覆盖"));
        UE::Geometry::FDynamicMesh3 Geometry;
        if(!Row.Source.Shape.Build(Geometry,Why))return nullptr;
        FMeshDescription Description;
        FStaticMeshAttributes Attributes(Description);Attributes.Register();
        FDynamicMeshToMeshDescription Converter;
        Converter.Convert(&Geometry,Description);
        if(Description.Triangles().Num()!=Geometry.TriangleCount() || Description.PolygonGroups().Num()!=1)
            return Fail(TEXT("材质分组或三角面不一致"));
        const FName Slot(TEXT("Whitebox"));
        for(auto Group:Description.PolygonGroups().GetElementIDs())Attributes.GetPolygonGroupMaterialSlotNames()[Group]=Slot;
        auto* Package=CreatePackage(*Row.Asset);
        if(!Package)return Fail(TEXT("不能创建目标包"));
        auto* Mesh=NewObject<UStaticMesh>(Package,*FPackageName::GetShortName(Row.Asset),RF_Public|RF_Standalone|RF_Transactional);
        Mesh->InitResources();
        Mesh->SetLightingGuid();
        Mesh->GetStaticMaterials().Add(FStaticMaterial(Row.Result.Get(),Slot,Slot));
        Mesh->SetNumSourceModels(1);
        auto& Settings=Mesh->GetSourceModel(0).BuildSettings;
        Settings.bRecomputeNormals=false;
        Settings.bRecomputeTangents=true;
        Settings.bGenerateLightmapUVs=true;
        Settings.bUseFullPrecisionUVs=true;
        Settings.bRemoveDegenerates=false;
        Mesh->SetLightMapCoordinateIndex(1);
        Mesh->CreateBodySetup();
        auto* Body=Mesh->GetBodySetup();
        Body->CollisionTraceFlag=CTF_UseComplexAsSimple;
        Body->bDoubleSidedGeometry=true;
        FMeshSectionInfo Section;
        Section.MaterialIndex=0;Section.bEnableCollision=true;
        Mesh->GetSectionInfoMap().Set(0,0,Section);Mesh->GetOriginalSectionInfoMap().Set(0,0,Section);
        Mesh->CreateMeshDescription(0,MoveTemp(Description));Mesh->CommitMeshDescription(0);
        Mesh->Build(true);
        FStaticMeshCompilingManager::Get().FinishCompilation({Mesh});
        if(!Mesh->GetRenderData() || Mesh->GetRenderData()->LODResources.IsEmpty() ||
            Mesh->GetRenderData()->LODResources[0].GetNumTriangles()!=Geometry.TriangleCount())
        {
            Mesh->ClearFlags(RF_Public|RF_Standalone); Package->SetDirtyFlag(false);
            return Fail(TEXT("网格编译未保留原三角面"));
        }
        Body->InvalidatePhysicsData();Body->CreatePhysicsMeshes();
        return Mesh;
    }

    /** 全批网格在内存中编译通过之后才开始写盘。不覆盖已有包。 */
    static bool Store(FLLExportItem& Row,UStaticMesh* Mesh,FString& Why)
    {
        const auto File=FPackageName::LongPackageNameToFilename(Row.Asset,FPackageName::GetAssetPackageExtension());
        FSavePackageArgs Args;
        Args.TopLevelFlags=RF_Public|RF_Standalone;
        Args.SaveFlags=SAVE_NoError;
        if(IFileManager::Get().FileExists(*File) || !UPackage::SavePackage(Mesh->GetOutermost(),Mesh,*File,Args))
        {Why=TEXT("资产路径冲突或不可写，场景不变");return false;}
        Row.bCreated=true;
        FAssetRegistryModule::AssetCreated(Mesh);
        Row.AssetStamp=Stamp(Row.Asset);
        if(Row.AssetStamp.IsEmpty()){Why=TEXT("资产校验未通过，原白盒未替换");return false;}
        return true;
    }

    /** 保留原配置、逐通道覆盖与重叠开关，关闭碰撞的白盒也可原样往返。 */
    static void CopyCollision(UPrimitiveComponent* To,const UPrimitiveComponent* From)
    {
        To->GetOwner()->SetActorEnableCollision(From->GetOwner()->GetActorEnableCollision());
        const auto Profile=From->GetCollisionProfileName();
        // 静态网格必须显式离开默认碰撞模式，否则重做、重开后会重新加载网格的 BlockAll。
        To->SetCollisionProfileName(Profile);
        if(To->GetCollisionObjectType()!=From->GetCollisionObjectType() || Profile==UCollisionProfile::CustomCollisionProfileName)
            To->SetCollisionObjectType(From->GetCollisionObjectType());
        To->SetCollisionResponseToChannels(From->GetCollisionResponseToChannels());
        To->SetGenerateOverlapEvents(From->GetGenerateOverlapEvents());
        To->SetCollisionEnabled(From->BodyInstance.GetCollisionEnabled(false));
    }

    /** 在删除源件前将层级移到对应的原生 Actor。所有连接均保持世界变换。 */
    static bool Attach(const TMap<AActor*,AActor*>& Replacements)
    {
        struct FLink { AActor* Child; AActor* Parent; FName Socket; };
        TArray<FLink> Links;
        for(auto& Pair:Replacements)
        {
            auto* Old=Pair.Key;
            if(auto* Parent=Old->GetAttachParentActor())
                Links.Add({Pair.Value,Replacements.Contains(Parent)?Replacements[Parent]:Parent,Old->GetAttachParentSocketName()});
            TArray<AActor*> Children;Old->GetAttachedActors(Children);
            for(auto* Child:Children)if(!Replacements.Contains(Child))
                Links.Add({Child,Pair.Value,Child->GetAttachParentSocketName()});
        }
        for(auto& L:Links)
            if(!IsValid(L.Child) || !IsValid(L.Parent) || L.Child->IsLockLocation() || FLevelUtils::IsLevelLocked(L.Child))return false;
        TArray<FLink> Undo;
        for(auto& L:Links)
        {
            L.Child->Modify();L.Child->GetRootComponent()->Modify();
            Undo.Add({L.Child,L.Child->GetAttachParentActor(),L.Child->GetAttachParentSocketName()});
            if(!L.Child->AttachToActor(L.Parent,FAttachmentTransformRules::KeepWorldTransform,L.Socket))
            {
                for(auto& Back:Undo)
                {
                    if(Back.Parent)Back.Child->AttachToActor(Back.Parent,FAttachmentTransformRules::KeepWorldTransform,Back.Socket);
                    else Back.Child->DetachFromActor(FDetachmentTransformRules::KeepWorldTransform);
                }
                return false;
            }
        }
        return true;
    }
}

bool FLLNative::Publish(FLLSession& Owner,FString Preview)
{
    if(bDone || Items.IsEmpty() || Preview!=Ticket || Ticket.IsEmpty())return Fail(TEXT("请重新核对发布清单"));
    CancelCompare();
    FString Error;
    for(auto& Row:Items)if(!Confirm(Owner,Row,Error))return Fail(Error);
    TMap<FGuid,TStrongObjectPtr<UStaticMesh>> Meshes;
    int32 NewFiles=0;
    if(!WriteBatch(Owner,TEXT("preparing"),TEXT("尚未替换关卡对象")))return Fail(TEXT("批次目录不可写"));
    auto Aborted=[&]()->bool
    {
        int32 Saved=0,Recovered=0;
        const auto Rescue=FLLRecords::Directory(Owner.Level.Get())/TEXT("Native/Recovered")/Ticket;
        for(auto& Row:Items)
        {
            if(Row.bCreated)
            {
                auto* Held=Meshes.Find(Row.Source.Shape.Id);
                auto* Mesh=Held?Held->Get():nullptr;
                if(Held)Held->Reset();
                if(LLNative::Recover(Row,Mesh,Rescue))++Recovered;else ++Saved;
                continue;
            }
            if(Row.bReuse || Row.bAlready)continue;
            if(auto* Held=Meshes.Find(Row.Source.Shape.Id))
            {
                auto* Mesh=Held->Get();
                Mesh->ClearFlags(RF_Public|RF_Standalone);Mesh->GetOutermost()->SetDirtyFlag(false);
                Mesh->Rename(nullptr,GetTransientPackage(),REN_DontCreateRedirectors|REN_DoNotDirty|REN_NonTransactional);
            }
        }
        const bool bLogged=WriteBatch(Owner,TEXT("aborted"),Error);
        Ticket.Empty();
        return Fail(Error+FString::Printf(TEXT("。关卡未替换，隔离 %d 个新资产，原位保留 %d 个。%s"),Recovered,Saved,
            bLogged?TEXT("详见发布批次记录"):TEXT("批次记录未能更新，请核对目标目录")));
    };
    for(auto& Row:Items)
    {
        if(Row.bAlready)continue;
        auto* Mesh=LLNative::Build(Row,Error);
        if(!Mesh)return Aborted();
        Meshes.Emplace(Row.Source.Shape.Id,TStrongObjectPtr<UStaticMesh>(Mesh));
    }
    for(auto& Row:Items)if(!Confirm(Owner,Row,Error))return Aborted();
    for(auto& Row:Items)
    {
        if(Row.bAlready)continue;
        auto* Mesh=Meshes[Row.Source.Shape.Id].Get();
        if(!Row.bReuse)
        {
            if(!LLNative::Store(Row,Mesh,Error))return Aborted();
            ++NewFiles;
        }
        auto Record=FLLRecords::Encode(Row.Source);
        Record->SetStringField(TEXT("collisionState"),Row.Collision);
        Record->SetStringField(TEXT("batch"),Ticket);
        Record->SetStringField(TEXT("asset"),Row.Asset);
        Record->SetStringField(TEXT("stamp"),Row.AssetStamp);
        Record->SetStringField(TEXT("label"),Row.Label);
        Record->SetStringField(TEXT("material"),Row.MaterialPath);
        Record->SetStringField(TEXT("original"),Row.Original.IsValid()?Row.Original->GetPathName():FString());
        Record->SetStringField(TEXT("when"),FDateTime::UtcNow().ToIso8601());
        if((!Row.bReuse && !FLLRecords::Write(AssetReceipt(Owner,Row),Record)) ||
            !FLLRecords::Write(Archive(Owner,Row.Source.Shape.Id,Ticket),Record))
        {Error=TEXT("来源清单不可写");return Aborted();}
        if(!CheckDependencies(Mesh,Error))return Aborted();
    }
    if(Meshes.IsEmpty())
    {
        bDone=true;Message=TEXT("已发布，未新增或覆盖任何资产");
        if(!WriteBatch(Owner,TEXT("unchanged"),Message))Message+=TEXT("。未能更新批次记录");
        return true;
    }
    for(auto& Row:Items)if(!Confirm(Owner,Row,Error))return Aborted();
    if(!WriteBatch(Owner,TEXT("assets_saved"),TEXT("网格和来源已保存，关卡事务尚未完成")))
    {Error=TEXT("无法更新批次记录");return Aborted();}
    auto* W=Owner.Level.Get();
    auto* L=Owner.Layer.Get();
    TMap<AActor*,AActor*> Replacements;
    FScopedTransaction Transaction(FText::FromString(TEXT("LiveLayout · 交给 UE 深化")));
    L->Modify();
    auto Rollback=[&](const TCHAR* Why)
    {
        for(auto& Pair:Replacements)W->DestroyActor(Pair.Value);
        Transaction.Cancel();Error=Why;return Aborted();
    };
    for(auto& Row:Items)
    {
        if(Row.bAlready)continue;
        FActorSpawnParameters Params;Params.OverrideLevel=L;Params.ObjectFlags=RF_Transactional;
        Params.SpawnCollisionHandlingOverride=ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
        auto* Old=Row.Actor.Get();
        auto* New=W->SpawnActor<AStaticMeshActor>(AStaticMeshActor::StaticClass(),Row.Source.Pose,Params);
        if(!New)return Rollback(TEXT("无法创建原生对象"));
        Replacements.Add(Old,New);
        New->Modify();New->Tags=Old->Tags;
        New->Tags.AddUnique(FName(*(TEXT("LLSource_")+Row.Source.Shape.Id.ToString())));
        New->Tags.AddUnique(FName(*(TEXT("LLRevision_")+Ticket)));
        New->SetActorLabel(Row.Label);New->SetFolderPath(Row.Folder);
        auto* C=New->GetStaticMeshComponent();
        C->Modify();C->SetMobility(EComponentMobility::Movable);
        C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        if(!C->SetStaticMesh(Meshes[Row.Source.Shape.Id].Get()))return Rollback(TEXT("无法绑定原生资产"));
        New->SetActorTransform(Row.Source.Pose);
        if(!C->Bounds.GetBox().GetCenter().Equals(Old->Mesh()->Bounds.GetBox().GetCenter(),.5) ||
            !C->Bounds.GetBox().GetExtent().Equals(Old->Mesh()->Bounds.GetBox().GetExtent(),.5))
            return Rollback(TEXT("新旧网格边界不一致"));
        LLNative::CopyCollision(C,Old->Mesh());
        if(CollisionSignature(C)!=Row.Collision)
        {
            UE_LOG(LogTemp,Warning,TEXT("LiveLayout collision mismatch %s -> %s"),*Row.Collision,*CollisionSignature(C));
            return Rollback(TEXT("原生件碰撞配置无法还原"));
        }
        Row.Existing=New;
    }
    if(!LLNative::Attach(Replacements))return Rollback(TEXT("层级中存在锁定对象或无法还原的父子连接"));
    for(auto& Row:Items)
    {
        if(Row.bAlready)continue;
        auto* Old=Row.Actor.Get();
        Old->Modify();Old->Mesh()->Modify();
        W->EditorDestroyActor(Old,true);
        Row.Existing->PostEditMove(true);
        Row.Parent=Row.Existing->GetAttachParentActor();
        Row.Existing->MarkPackageDirty();
        Row.bAlready=true;
    }
    GEditor->RedrawLevelEditingViewports();
    Owner.Flow.Invalidate();
    bDone=true;
    Message=FString::Printf(TEXT("已转换 %d 件，新增 %d 份资产。关卡尚未保存，可撤销替换"),Meshes.Num(),NewFiles);
    if(!WriteBatch(Owner,TEXT("converted"),Message))Message+=TEXT("。未能更新批次记录");
    FLLRecords::Append(W,TEXT("native"),Message);
    return true;
}

bool FLLNative::Restore(FLLSession& Owner)
{
    if(bFromTool || Items.IsEmpty() || Ticket.IsEmpty())return Fail(TEXT("请先核对要还原的原生件"));
    FString Why;
    for(auto& Row:Items)
    {
        if(!Row.bAlready)return Fail(TEXT("还原选区中只能包含原生件"));
        if(!Confirm(Owner,Row,Why))return Fail(Why);
    }
    auto* W=Owner.Level.Get();
    FScopedTransaction Transaction(FText::FromString(TEXT("LiveLayout · 还原白盒参数")));
    Owner.Layer->Modify();
    TMap<AActor*,AActor*> Replacements;
    auto Rollback=[&]()
    {
        for(auto& Pair:Replacements)W->DestroyActor(Pair.Value);
        Transaction.Cancel();return Fail(TEXT("无法恢复来源或层级，保留原生件"));
    };
    for(auto& Row:Items)
    {
        FActorSpawnParameters Params;Params.OverrideLevel=Owner.Layer.Get();Params.ObjectFlags=RF_Transactional;
        Params.SpawnCollisionHandlingOverride=ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
        auto* Block=W->SpawnActor<ALLBlock>(ALLBlock::StaticClass(),Row.Source.Pose,Params);
        if(!Block)return Rollback();
        Replacements.Add(Row.Existing.Get(),Block);Block->Modify();
        if(!Block->ApplyShape(Row.Source.Shape))return Rollback();
        Block->SetActorLabel(Row.Existing->GetActorLabel());
        Block->SetFolderPath(Row.Existing->GetFolderPath());
        Block->Tags=Row.Existing->Tags;
        Block->Tags.Remove(FName(*(TEXT("LLSource_")+Row.Source.Shape.Id.ToString())));
        Block->Tags.RemoveAll([](FName Tag){return Tag.ToString().StartsWith(TEXT("LLRevision_"));});
        Block->Mesh()->SetMaterial(0,Row.Result.Get());
        LLNative::CopyCollision(Block->Mesh(),Row.Existing->GetStaticMeshComponent());
        if(CollisionSignature(Block->Mesh())!=Row.Collision)return Rollback();
        Block->SetActorTransform(Row.Source.Pose);
    }
    if(!LLNative::Attach(Replacements))return Rollback();
    for(auto& Pair:Replacements)
    {
        Pair.Key->Modify();W->EditorDestroyActor(Pair.Key,true);Pair.Value->MarkPackageDirty();
    }
    Owner.Flow.Invalidate();Clear();
    GEditor->RedrawLevelEditingViewports();
    Message=TEXT("已还原参数，磁盘上的原生网格已保留");return true;
}
