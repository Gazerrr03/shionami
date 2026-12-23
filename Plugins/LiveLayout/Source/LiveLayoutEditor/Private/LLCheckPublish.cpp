#include "LLSession.h"
#include "LLNative.h"
#include "Editor.h"
#include "Engine/StaticMesh.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "FileHelpers.h"
#include "PhysicsEngine/BodySetup.h"
#include "ScopedTransaction.h"
#include "Misc/FileHelper.h"
#include "Misc/PackageName.h"

/** 只在临时副本的既有关卡执行原生化和保存，不创建地图。 */
void FLLSession::CheckPublish()
{
    if(!bQA || !FApp::IsUnattended() || !FPaths::ConvertRelativePathToFull(FPaths::ProjectDir()).Contains(TEXT("/Saved/Temp/LLStudioQA/")) ||
        !Level.IsValid() || Level->GetOutermost()->GetName()!=TEXT("/Game/AI_layout/level/NewMap"))return;
    if (Timer<.7 || QAFrames<5)return;
    auto* W=Level.Get();
    auto Next=[this](int To){Stage=To;Timer=0;QAFrames=0;};
    auto Fail=[this](FString Why){TestExit(false,FString::Printf(TEXT("step=%d %s / %s"),Stage,*Why,*Native.Message));};
    auto Count=[&]()
    {
        int32 N=0;
        for(TActorIterator<AStaticMeshActor> It(W);It;++It)if(FLLNative::SourceId(*It).IsValid())++N;
        return N;
    };
    auto Collision=[&](bool bNative)
    {
        FHitResult Hit;
        const double Z=Ground+110.;
        if(W->LineTraceSingleByChannel(Hit,{-150,0,Z},{150,0,Z},ECC_Pawn))return false;
        if(!W->LineTraceSingleByChannel(Hit,{-150,160,Z},{150,160,Z},ECC_Pawn))return false;
        if(bNative? Hit.GetActor()!=FLLNative::Find(W,QABlock): Hit.GetActor()!=FLLCommands::Find(W,QABlock))return false;
        if(!W->LineTraceSingleByChannel(Hit,{620,0,Z+300},{620,0,Z-110},ECC_Pawn) || FMath::Abs(Hit.ImpactPoint.Z-Ground-90.)>.2 ||
            Hit.Normal.Z<.8)return false;
        return true;
    };
    switch(Stage)
    {
    case 0:
    {
        auto Door=Box({0,0,Ground},40,600,360,false,true);
        auto Ramp=Box({620,0,Ground},450,630,180,true);
        auto Platform=Box({-555,0,Ground},420,380,130);
        Platform.Pose.SetRotation(FRotator(0,32,0).Quaternion());
        Platform.Pose.SetScale3D({1.2,1.1,1.});
        QABlock=Door.Shape.Id;
        for(auto& Item:{Door,Ramp,Platform})QABaseline.Add(Item.Shape.Id,Item);
        if(!Change(QABaseline,QABlock) || !Collision(false))return Fail(TEXT("source fixture"));
        auto* Parent=FLLCommands::Find(W,Door.Shape.Id);
        auto* Child=FLLCommands::Find(W,Ramp.Shape.Id);
        Parent->SetFolderPath(TEXT("QA"));
        Parent->Mesh()->SetCollisionResponseToChannel(ECC_Camera,ECR_Ignore);
        Child->AttachToActor(Parent,FAttachmentTransformRules::KeepWorldTransform);
        QABaseline=Design();
        Native.Directory=TEXT("/Game/LevelDesign/QA_")+QABlock.ToString().Left(10);
        SetPage(ELLPage::Finish);
        Native.SelectAll(*this);
        if(!Native.Prepare(*this,Native.Selection))return Fail(TEXT("preview"));
        // 在本轮临时恢复目录制造一次清单写入失败，确认新文件安全回收且同名可重试。
        const auto Blocked=Native.Ticket;
        const auto FirstMesh=Native.Items[0].Asset;
        const auto Root=FLLRecords::Directory(W)/TEXT("Native");
        IFileManager::Get().MakeDirectory(*(Root/TEXT("Versions")),true);
        if(!FFileHelper::SaveStringToFile(TEXT("block"),*(Root/TEXT("Versions")/Blocked)))return Fail(TEXT("block manifest fixture"));
        if(Native.Publish(*this,Blocked) || Count() || !FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("failure rollback"));
        auto Failed=FLLRecords::Read(Root/TEXT("Batches")/(Blocked+TEXT(".json")));
        if(!Failed || Failed->GetStringField(TEXT("outcome"))!=TEXT("aborted") || FPackageName::DoesPackageExist(FirstMesh) ||
            !FPaths::FileExists(Root/TEXT("Recovered")/Blocked/(FPackageName::GetShortName(FirstMesh)+TEXT(".uasset"))))
            return Fail(TEXT("failure recovery archive"));
        if(!Native.Prepare(*this,Native.Selection))return Fail(TEXT("retry same destination"));
        Native.Compare(*this);
        if(Native.Comparison.Num()!=3 || Native.Comparison[0]->IsQueryCollisionEnabled() || !Collision(false))
            return Fail(TEXT("comparison"));
        Next(1);break;
    }
    case 1:
        Capture(TEXT("24-compare"));
        if(!Native.Publish(*this,Native.Ticket))return Fail(TEXT("publish"));
        Next(2);break;
    case 2:
        if(!Design().IsEmpty() || Count()!=3 || !Collision(true))return Fail(TEXT("native collision / count"));
        for(auto& It:QABaseline)
        {
            auto* A=FLLNative::Find(W,It.Key);
            if(!A || !A->GetActorTransform().Equals(It.Value.Pose,.001))return Fail(TEXT("native pose"));
            if(It.Value.Shape.bRamp && A->GetAttachParentActor()!=FLLNative::Find(W,QABlock))return Fail(TEXT("hierarchy"));
            UStaticMesh* M=A->GetStaticMeshComponent()->GetStaticMesh();
            if(!M || !M->GetBodySetup() || M->GetBodySetup()->CollisionTraceFlag!=CTF_UseComplexAsSimple || M->GetStaticMaterials().Num()!=1 ||
                !M->GetMeshDescription(0))return Fail(TEXT("native mesh"));
        }
        Capture(TEXT("25-native"));
        Edit(TEXT("undo"));Next(3);break;
    case 3:
        if(!FLLCommands::Changes(QABaseline,Design()).IsEmpty() || Count() || !Collision(false))return Fail(TEXT("undo replacement"));
        Edit(TEXT("redo"));Next(4);break;
    case 4:
        if(!Design().IsEmpty() || Count()!=3 || !Collision(true))return Fail(TEXT("redo replacement"));
        if(!Native.Prepare(*this,Native.Selection) || !Native.Publish(*this,Native.Ticket) || Count()!=3)return Fail(TEXT("idempotent republish"));
        if(FLLNative::Find(W,QABlock)->GetStaticMeshComponent()->GetCollisionResponseToChannel(ECC_Camera)!=ECR_Ignore)
            return Fail(TEXT("channel lost"));
        if(!Native.Restore(*this) || !FLLCommands::Changes(QABaseline,Design()).IsEmpty() || Count())return Fail(TEXT("restore source controls"));
        if(FLLCommands::Find(W,QABlock)->Mesh()->GetCollisionResponseToChannel(ECC_Camera)!=ECR_Ignore)
            return Fail(TEXT("channel restore"));
        Next(5);break;
    case 5:
    {
        if(!Native.Prepare(*this,Native.Selection))return Fail(TEXT("reuse preview"));
        for(auto& It:Native.Items)if(!It.bReuse)return Fail(TEXT("not reusing saved mesh ")+It.Asset);
        if(!Native.Publish(*this,Native.Ticket))return Fail(TEXT("reuse"));
        auto OldTicket=Native.Ticket;
        auto Receipt=FLLRecords::Read(FLLRecords::Directory(W)/TEXT("Native/Batches")/(OldTicket+TEXT(".json")));
        if(!Receipt || Receipt->GetStringField(TEXT("outcome"))!=TEXT("converted"))return Fail(TEXT("missing batch"));
        if(!Native.Restore(*this))return Fail(TEXT("restore reused assets"));
        auto Modified=Design();Modified[QABlock].Shape.Height+=35;
        if(!Change(Modified,QABlock))return Fail(TEXT("edit version 2"));
        if(!Native.Prepare(*this,Native.Selection) || !Native.Publish(*this,Native.Ticket))
            return Fail(TEXT("publish version 2"));
        Edit(TEXT("undo"));Next(6);break;
    }
    case 6:
        Edit(TEXT("undo"));Next(7);break;
    case 7:
        Edit(TEXT("undo"));Next(8);break;
    case 8:
    {
        if(!Native.Prepare(*this,Native.Selection) || Count()!=3 || !Collision(true))return Fail(TEXT("old revision"));
        for(auto& Row:Native.Items)
            if(!QABaseline.Contains(Row.Source.Shape.Id) || !Row.Source.Same(QABaseline[Row.Source.Shape.Id]))
                return Fail(TEXT("old parameters"));
        auto* Actor=FLLNative::Find(W,QABlock);
        if(!Actor)return Fail(TEXT("lost door"));
        auto* C=Actor->GetStaticMeshComponent();
        C->SetCollisionResponseToChannel(ECC_Camera,ECR_Block);
        if(Native.Restore(*this) || Native.Prepare(*this,Native.Selection) || Count()!=3 || C->GetCollisionResponseToChannel(ECC_Camera)!=ECR_Block)
            return Fail(TEXT("unprotected collision hand edit"));
        C->SetCollisionResponseToChannel(ECC_Camera,ECR_Ignore);
        if(!Native.Prepare(*this,Native.Selection))return Fail(TEXT("collision restore preview"));
        auto* M=LoadObject<UMaterialInterface>(nullptr,TEXT("/Engine/EngineMaterials/WorldGridMaterial.WorldGridMaterial"));
        if(!M)return Fail(TEXT("material fixture"));
        C->Modify(); C->SetMaterial(0,M);
        if(Native.Prepare(*this,Native.Selection) || C->GetMaterial(0)!=M || Count()!=3 || !Native.Message.Contains(TEXT("已保留")))
            return Fail(TEXT("unprotected native hand edit"));
        if(!FEditorFileUtils::SaveMap(W,FPaths::ConvertRelativePathToFull(FPaths::ProjectContentDir()/TEXT("AI_layout/level/NewMap.umap"))))
            return Fail(TEXT("save temporary copy"));
        return TestExit(!bQABadImage,TEXT("original door hole + ramp / no-collision comparison / native mesh / attachment / undo-redo / source restore / reuse / safe rollback / batch receipt / previous revision / channel + material retained"));
    }
    }
}
