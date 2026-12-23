#include "LLUI.h"
#include "EngineUtils.h"
#include "Components/DynamicMeshComponent.h"
#include "Materials/Material.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Materials/MaterialExpressionCustom.h"
#include "Materials/MaterialExpressionWorldPosition.h"
#include "Materials/MaterialExpressionPixelNormalWS.h"
#include "Materials/MaterialExpressionScalarParameter.h"
#include "UObject/ObjectSaveContext.h"

namespace
{
    /** 使用世界厘米和表面法线生成正交网格，不依赖白盒 UV、中心或缩放。每个大格细分成五格。 */
    UMaterial* MakeGridMaterial()
    {
        auto* Base=NewObject<UMaterial>(GetTransientPackage(),NAME_None,RF_Transient);
        auto* Pattern=NewObject<UMaterialExpressionCustom>(Base);
        Base->GetExpressionCollection().AddExpression(Pattern);
        Pattern->OutputType=CMOT_Float3;
        Pattern->Description=TEXT("LiveLayout surface grid");
        Pattern->Inputs.Reset();
        auto Input=[&](const TCHAR* Name,UMaterialExpression* Expression)
        {
            Base->GetExpressionCollection().AddExpression(Expression);
            auto& Pin=Pattern->Inputs.AddDefaulted_GetRef();
            Pin.InputName=Name;Pin.Input.Connect(0,Expression);
        };
        Input(TEXT("LLPos"),NewObject<UMaterialExpressionWorldPosition>(Base));
        Input(TEXT("LLNormal"),NewObject<UMaterialExpressionPixelNormalWS>(Base));
        auto Parameter=[&](const TCHAR* Name,float Value){
            auto* P=NewObject<UMaterialExpressionScalarParameter>(Base);
            P->ParameterName=Name;P->DefaultValue=Value;P->ExpressionGUID=FGuid::NewGuid();
            Input(Name,P);
        };
        Parameter(TEXT("LLPitch"),100.f);Parameter(TEXT("LLGroup"),0.f);
        Pattern->Code=TEXT(R"SHADER(
float3 N = normalize(LLNormal);
float3 U = abs(N.z) > 0.999 ? float3(1,0,0) : normalize(cross(float3(0,0,1), N));
float3 V = normalize(cross(N,U));
float2 uv = float2(dot(LLPos,U), dot(LLPos,V)) / max(1.0,LLPitch);
float2 grad = max(fwidth(uv),0.00001);
float2 d1 = abs(frac(uv+0.5)-0.5) / grad;
float2 d2 = abs(frac(uv*5.0+0.5)-0.5) / (grad*5.0);
float2 mainLine=(1-smoothstep(0.35,1.25,d1))*(1-smoothstep(0.16,0.49,grad));
float2 subLine=(1-smoothstep(0.0,0.86,d2))*(1-smoothstep(0.025,0.085,grad));
float grid=max(max(mainLine.x,mainLine.y)*0.78,max(subLine.x,subLine.y)*0.28);
float3 base = float3(0.77,0.795,0.81);
if (LLGroup>0.5)
{
    base=N.z>0.65 ? float3(0.32,0.65,0.70) : N.z < -0.65 ? float3(0.35,0.39,0.48) : float3(0.41,0.49,0.76);
    if (LLGroup>1.5) base=float3(0.98,0.53,0.20);
    if (LLGroup>2.5) base=float3(0.74,0.40,0.71);
    if (LLGroup>3.5) base=float3(0.38,0.67,0.32);
}
return lerp(base,float3(0.045,0.055,0.062),grid);
)SHADER");
        Base->GetEditorOnlyData()->BaseColor.Connect(0,Pattern);
        Base->PostEditChange();
        return Base;
    }
}

/** 覆盖仅作用于本插件拥有的动态白盒。保存、换世界或离开工作区时移除覆盖。 */
struct FLLMaterialView
{
    TStrongObjectPtr<UMaterial> Base;
    TArray<TStrongObjectPtr<UMaterialInstanceDynamic>> Presets;
    TWeakObjectPtr<UWorld> World;
    TSet<TWeakObjectPtr<UDynamicMeshComponent>> Meshes;
    int32 Pitch=0;
    double Next=0.;
    FDelegateHandle BeforeSave;
    FLLMaterialView()
    {
        Base.Reset(MakeGridMaterial());
        for(int32 Group=0;Group<=4;++Group)
        {
            auto* Instance=UMaterialInstanceDynamic::Create(Base.Get(),GetTransientPackage());
            Instance->SetFlags(RF_Transient);
            Instance->SetScalarParameterValue(TEXT("LLGroup"),float(Group));
            Presets.Emplace(Instance);
        }
        BeforeSave=FEditorDelegates::PreSaveWorldWithContext.AddLambda([this](UWorld* W,FObjectPreSaveContext){
            if(World.Get()==W)Clear();
        });
    }
    bool Owns(const UMaterialInterface* M) const
    {
        for(const auto& P:Presets)if(M==P.Get())return true;
        return false;
    }
    void Clear()
    {
        for(auto Weak:Meshes)
            if(auto* Mesh=Weak.Get();Mesh && Owns(Mesh->GetOverrideRenderMaterial(0)))Mesh->ClearOverrideRenderMaterial();
        Meshes.Empty();World.Reset();Next=0.;
    }
    ~FLLMaterialView(){FEditorDelegates::PreSaveWorldWithContext.Remove(BeforeSave);Clear();}
    void Update(UWorld* W,int32 Stage,int32 Size)
    {
        if(World.Get()!=W)Clear();
        if(!W)return;
        World=W;
        const double Now=FPlatformTime::Seconds();
        if(Now<Next)return;
        Next=Now+.2;
        if(Size!=Pitch)
        {
            Pitch=Size;
            for(auto& P:Presets)P->SetScalarParameterValue(TEXT("LLPitch"),float(Size));
        }
        for(auto It=Meshes.CreateIterator();It;++It)if(!It->IsValid())It.RemoveCurrent();
        for(TActorIterator<ALLBlock> It(W);It;++It)
        {
            auto* Mesh=It->Mesh();
            if(!Mesh)continue;
            auto* Prior=Mesh->GetOverrideRenderMaterial(0);
            if(Prior && !Owns(Prior))continue;
            const auto& S=It->Shape;
            const int32 Kind=Stage==1?0:S.Cells>0?4:S.bDoor?3:S.bRamp?2:1;
            auto* Wanted=Presets[Kind].Get();
            if(Prior!=Wanted)Mesh->SetOverrideRenderMaterial(Wanted);
            Meshes.Add(Mesh);
        }
    }
};

void FLLSession::UpdateMaterials()
{
    if(!IsOpen() || Page==ELLPage::Finish || MaterialStage==0 || bPositioning)
    {
        if(Materials && Materials->World.IsValid())Materials->Clear();
        return;
    }
    if(!Materials)Materials=MakeShared<FLLMaterialView>();
    Materials->Update(Current(),MaterialStage,MajorCm);
}

void FLLSession::ChooseMaterial(int32 StageIndex,int32 Spacing)
{
    MaterialStage=FMath::Clamp(StageIndex,0,2);
    if(Spacing==25 || Spacing==50 || Spacing==100 || Spacing==200)MajorCm=Spacing;
    if(Materials)Materials->Next=0.;
    UpdateMaterials();
    if(!bPlaying || bField)FocusCanvas();
}

TSharedRef<SWidget> FLLSession::MaterialBar()
{
    using namespace LLUI;
    auto Stages=SNew(SHorizontalBox);
    int32 I=0;
    for(auto Name:{TEXT("白盒"),TEXT("尺寸网格"),TEXT("分类分色")})
    {
        const int32 Choice=I++;
        Stages->AddSlot().AutoWidth()[Button(Name,[this,Choice]{ChooseMaterial(Choice);},Segment,[this,Choice]{return MaterialStage==Choice;})];
    }
    Stages->AddSlot().AutoWidth()[When([this]{return MaterialStage>0;},SNew(SBox).WidthOverride(79)
        [SNew(SButton).ButtonStyle(FCoreStyle::Get(),"NoBorder").ContentPadding(0).IsFocusable(false)
        .HAlign(HAlign_Fill).Cursor(EMouseCursor::Hand).Tag(TEXT("LL.Material.Pitch"))
        .ToolTipText(FText::FromString(TEXT("切换主网格尺寸，每格等分为五小格")))
        .OnClicked_Lambda([this]{ChooseMaterial(MaterialStage,MajorCm==200?25:MajorCm*2);return FReply::Handled();})
        [Tile(LLUI::Signal,SNew(SHorizontalBox)
            +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center)[Dynamic([this]{return FString::Printf(TEXT("%d cm"),MajorCm);},10,Ink,true)]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Icon(TEXT("Redo"),13,Ink)],FMargin(6,4))]])];
    auto Colors=SNew(SHorizontalBox);
    auto Key=[Colors](const TCHAR* Name,const TCHAR* Hex){
        Colors->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(4,0)[Bar(10,10,RGB(Hex))];
        Colors->AddSlot().AutoWidth().Padding(0,0,4,0)[Label(Name,9,Paper)];
    };
    Key(TEXT("地面"),TEXT("96D3DA"));Key(TEXT("墙面"),TEXT("AABCED"));Key(TEXT("坡道"),TEXT("FDBB70"));
    Key(TEXT("门洞"),TEXT("D99FD8"));Key(TEXT("地形"),TEXT("9AD38C"));Key(TEXT("底面"),TEXT("909EB2"));
    return Tile(Ink,SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center)[Stages]
        +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center)[When([this]{return MaterialStage==1;},
            Dynamic([this]{return FString::Printf(TEXT("主格 %d cm    /    小格 %d cm"),MajorCm,MajorCm/5);},9,Paper,true))]
        +SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center).Padding(0,2)
            [When([this]{return MaterialStage==2;},Colors)],FMargin(1));
}
