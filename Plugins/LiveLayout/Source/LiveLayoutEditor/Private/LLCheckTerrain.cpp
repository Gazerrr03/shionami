#include "LLSession.h"
#include "Editor.h"
#include "EngineUtils.h"
#include "Landscape.h"
#include "LandscapeInfo.h"
#include "LandscapeEditLayer.h"
#include "LandscapeHeightfieldCollisionComponent.h"

/** 在验收进程内临时生成两块相邻组件，不保存到地图。每一步都复测物理场而非仅查看参数。 */
void FLLSession::CheckTerrain()
{
    UWorld* W=Level.Get();
    const double Z=Ground+210.;
    FString Issue;
    auto Fail=[&](const FString& Why){TestExit(false,Why+TEXT(" ")+Issue+TEXT(" ")+Notice);};
    auto Next=[&](int K){UE_LOG(LogTemp,Display,TEXT("LLQA terrain step %d -> %d"),Stage,K);Stage=K;Timer=0.;};
    auto Ray=[&](UWorld* World,double X=0.,double Y=0.)
    {
        FHitResult Hit;
        World->LineTraceSingleByChannel(Hit,FVector(X,Y,Z+380.),FVector(X,Y,Z-190.),ECC_Visibility,
            FCollisionQueryParams(SCENE_QUERY_STAT(LLProbeTerrain),true,Walker.Get()));
        return Hit;
    };
    auto NativeHeight=[&](double Height)
    {
        auto Hit=Ray(W);
        return Cast<ALandscapeProxy>(Hit.GetActor()) && FMath::IsNearlyEqual(Hit.ImpactPoint.Z,Z+Height,1.);
    };
    auto Stroke=[&](FHitResult Hit,ELLBrush Mode)
    {
        ChooseTerrainBrush(Mode);
        BrushPower=50.;BrushRadius=170.;
        UpdateBrush(Hit,0);
        UpdateBrush(Hit,2);
    };
    ALandscape* A=nullptr;
    for(TActorIterator<ALandscape> It(W);It;++It)
        if(It->HasAnyFlags(RF_Transient) && It->ActorHasTag(TEXT("LLTransientTerrainQA")))A=*It;
    if(Stage==0)
    {
        if(Timer<1.)return;
        FActorSpawnParameters Args;
        Args.OverrideLevel=W->PersistentLevel;
        Args.bCreateActorPackage=false;
        Args.ObjectFlags=RF_Transient|RF_NonPIEDuplicateTransient|RF_Transactional;
        Args.SpawnCollisionHandlingOverride=ESpawnActorCollisionHandlingMethod::AlwaysSpawn;
        A=W->SpawnActor<ALandscape>(FVector(-800,-800,Z),FRotator::ZeroRotator,Args);
        if(!A)return Fail(TEXT("spawn"));
        A->Tags.Add(TEXT("LLTransientTerrainQA"));
        A->SetActorRelativeScale3D(FVector(25,25,100));
        TMap<FGuid,TArray<uint16>> Heights;
        Heights.Add(FGuid()).Init(32768,127*64);
        TMap<FGuid,TArray<FLandscapeImportLayerInfo>> Weights;
        Weights.Add(FGuid());
        A->Import(FGuid::NewGuid(),0,0,126,63,1,63,Heights,TEXT(""),Weights,
            ELandscapeImportAlphamapType::Additive,TArrayView<const FLandscapeLayer>());
        if(!A->GetLandscapeInfo() || A->LandscapeComponents.Num()!=2)return Fail(TEXT("import"));
        A->GetLandscapeInfo()->UpdateLayerInfoMap(A);
        SetPage(ELLPage::Terrain);
        return Next(1);
    }
    if (!A)return Fail(TEXT("lost editor terrain"));
    if (Timer<.3 || !A->IsUpToDate())return;
    if(Stage==1)
    {
        auto Hit=Ray(W);
        if(!NativeHeight(0.) || !Landscape.Select(W,Hit,Issue))return Fail(TEXT("select"));
        QABlock=Landscape.Selected->Shape.Id;
        QABaseline.Add(QABlock,*Landscape.Selected);
        auto* Top=A->GetEditLayers().Last();
        Top->SetLocked(true,false);
        return Next(11);
    }
    if(Stage==11)
    {
        if(Landscape.Refresh(W,Issue) || !Issue.Contains(TEXT("未锁定")))return Fail(TEXT("layer lock"));
        A->GetEditLayers().Last()->SetLocked(false,false);
        return Next(12);
    }
    if(Stage==12)
    {
        if(!Landscape.Refresh(W,Issue))return Fail(TEXT("unlock"));
        Stroke(Ray(W),ELLBrush::Raise);
        if(Landscape.Selected->Same(QABaseline[QABlock]))return Fail(TEXT("brush did not write"));
        return Next(2);
    }
    if(Stage==2)
    {
        if(!NativeHeight(50.)) {if(Timer<3.)return;return Fail(TEXT("collision after raise"));}
        if(FLLLandscape::Write(W,QABaseline[QABlock],*Landscape.Selected,Issue))return Fail(TEXT("stale sculpt"));
        Capture(TEXT("25-landscape"));
        GEditor->UndoTransaction();
        return Next(3);
    }
    if(Stage==3)
    {
        if(!NativeHeight(0.)){if(Timer<3.)return;return Fail(TEXT("native undo"));}
        GEditor->RedoTransaction();
        return Next(4);
    }
    if(Stage==4)
    {
        if(!NativeHeight(50.)){if(Timer<3.)return;return Fail(TEXT("native redo"));}
        Spawn=FVector(-500,0,Z);
        StartPlay();
        if(!bPlaying)return Fail(TEXT("start"));
        return Next(5);
    }
    if(Stage==5)
    {
        if(!Walker.IsValid())return;
        auto* PIE=Current();
        auto Hit=Ray(PIE);
        auto* Patch=Cast<ALLBlock>(Hit.GetActor());
        if (!Patch || Patch->Shape.Id!=QABlock || !NativeHeight(50.) || !Cast<ALandscapeProxy>(Ray(PIE,900).GetActor()))
            return Fail(TEXT("PIE replacement"));
        FieldEdit();
        if(!bField)return Fail(TEXT("field"));
        Stroke(Ray(PIE,-500),ELLBrush::Lower);
        if(!Live[QABlock].Same(Base[QABlock]))return Fail(TEXT("support"));
        Stroke(Hit,ELLBrush::Lower);
        Stroke(Ray(PIE),ELLBrush::Lower);
        if (!FMath::IsNearlyEqual(Ray(PIE).ImpactPoint.Z,Z-50.,1.) || !NativeHeight(50.))
            return Fail(TEXT("double collision"));
        Stroke(Ray(PIE,750.),ELLBrush::Raise);
        if(!FMath::IsNearlyEqual(Ray(PIE,775.).ImpactPoint.Z,Z,1.) || !FMath::IsNearlyEqual(Ray(PIE,800.).ImpactPoint.Z,Z,1.))
            return Fail(TEXT("pinned seam"));
        Edit(TEXT("undo"));
        Edit(TEXT("delete"));
        if(!Live.Contains(QABlock) || !FMath::IsNearlyEqual(Ray(PIE).ImpactPoint.Z,Z-50.,1.))return Fail(TEXT("identity"));
        QAEdited=Live;
        Capture(TEXT("26-landscape-field"));
        GEditor->RequestEndPlayMap();
        return Next(6);
    }
    if(Stage==6)
    {
        if(GEditor->PlayWorld || bPlaying)return;
        if(!bPending || !NativeHeight(50.) || FLLCommands::Find(W,QABlock))return Fail(TEXT("pending source"));
        Journal=FLLJournal();Base.Reset();Live.Reset();bPending=false;
        OpenReview();
        if(!bPending || !Live.Contains(QABlock) || !Live[QABlock].Same(QAEdited[QABlock]))return Fail(TEXT("terrain recovery"));
        A->GetEditLayers().Last()->SetLocked(true,false);
        return Next(13);
    }
    if(Stage==13)
    {
        Accept(true);
        A->GetEditLayers().Last()->SetLocked(false,false);
        if(!bPending || !NativeHeight(50.))return Fail(TEXT("locked review"));
        return Next(14);
    }
    if(Stage==14)
    {
        Review(false,true,false);
        if(bPending)return Fail(TEXT("writeback"));
        return Next(7);
    }
    if(Stage==7)
    {
        if(!NativeHeight(-50.)){if(Timer<3.)return;return Fail(TEXT("writeback collision"));}
        GEditor->UndoTransaction();
        return Next(8);
    }
    if(Stage==8)
    {
        if(!NativeHeight(50.)){if(Timer<3.)return;return Fail(TEXT("writeback undo"));}
        TestExit(true,TEXT("2 components, top layer lock, stale conflict, editor undo/redo, PIE single collision, foot guard, edge pin, recovery, native write and undo"));
    }
}
