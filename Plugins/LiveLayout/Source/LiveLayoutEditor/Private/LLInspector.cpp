#include "LLUI.h"
#include "Components/DynamicMeshComponent.h"
#include "LLModel.h"

/** 沿对象局部轴读取真实网格范围，包含 UE 缩放、布尔运算和地表高差。 */
FVector FLLSession::Metrics(const ALLBlock* A) const
{
    if(!A || !A->Mesh())return FVector::ZeroVector;
    const USceneComponent* Root=A->Mesh();
    return Root->CalcBounds(FTransform::Identity).BoxExtent*2.*A->GetActorScale3D().GetAbs();
}

/** 尺寸沿物件自身轴，位置采用当前世界坐标，角度采用 UE 的 X 翻滚、Y 俯仰、Z 偏航。 */
void FLLSession::ApplyMeasure(int Axis,int Field,double Amount)
{
    if(!CanEditNow() || bPositioning || bPressed || bConfirmTool || Axis<0 || Axis>2 || Field<0 || Field>2)return;
    auto* Block=Selected();
    if(!Block || Block->Shape.IsLandscape() || !FMath::IsFinite(Amount))return;
    auto Items=Design();
    auto* N=Items.Find(Chosen);
    if(!N)return;
    if(Field==0)
    {
        if(Amount<1. || Amount>100000.){Report(TEXT("尺寸范围 1 至 100000 cm"));return;}
        const auto Existing=Metrics(Block);
        if(Existing[Axis]<.001)return;
        if(FMath::Abs(Amount-Existing[Axis])<.001)return;
        const double K=Amount/Existing[Axis];
        auto& Shape=N->Shape;
        if(Shape.Modifiers.Num() || Shape.Cells)
        {
            // 不规则切口和高程保留参数，用变换做整体缩放，避免错位。
            auto Scale=N->Pose.GetScale3D();Scale[Axis]*=K;N->Pose.SetScale3D(Scale);
        }
        else if(Axis==2)Shape.Height*=K;
        else
        {
            const auto Center=FBox2D(Shape.Points).GetCenter();
            for(auto& V:Shape.Points)V[Axis]=Center[Axis]+(V[Axis]-Center[Axis])*K;
        }
    }
    else if(Field==1)
    {
        if(FMath::Abs(Amount)>100000000.){Report(TEXT("位置超出编辑范围"));return;}
        auto P=N->Pose.GetLocation();P[Axis]=Amount;N->Pose.SetLocation(P);
    }
    else
    {
        if(FMath::Abs(Amount)>36000.){Report(TEXT("请检查旋转角度"));return;}
        auto Angles=N->Pose.Rotator().Euler();
        Angles[Axis]=Amount;
        N->Pose.SetRotation(FRotator::MakeFromEuler(Angles).Quaternion());
    }
    FString Problem;
    if(!FLLModel::ValidateSeams(Items,{Chosen},Problem)){Report(Problem);return;}
    if(Change(MoveTemp(Items),Chosen))Report(bField?TEXT("现场尺寸已更新，结束试玩后可采纳"):TEXT("变换已更新，可撤销"));
}

void FLLSession::ToggleProtection()
{
    if(!CanEditNow() || bPlaying || bPositioning || bPressed || bConfirmTool || !Selected())return;
    auto Items=Design();
    auto* Target=Items.Find(Chosen);
    if(!Target || Target->Shape.IsLandscape())return;
    const bool Protect=!Target->Shape.bProtected;
    Target->Shape.bProtected=Protect;
    if(Change(MoveTemp(Items),Chosen,true))
        Report(Protect?TEXT("已保护此件，手工、试玩与助手都将保留它"):TEXT("已取消保护，可继续编辑"));
}

/** 紧凑数值编辑，与拖拽共用事务和角色支撑保护。 */
TSharedRef<SWidget> FLLSession::Measures()
{
    using namespace LLUI;
    auto Values=[this](int Field)
    {
        auto Strip=SNew(SHorizontalBox);
        const TCHAR* Names[]={TEXT("X"),TEXT("Y"),TEXT("Z")};
        for(int I=0;I<3;++I)
        {
            auto Read=[this,Field,I]() -> double
            {
                const auto* Block=Selected();
                if(!Block)return 0.;
                return (Field==0?Metrics(Block):Field==1?Block->GetActorLocation():Block->GetActorRotation().Euler())[I];
            };
            auto EditBox=SNew(SEditableTextBox).Style(EntryStyle())
                .Font(FCoreStyle::GetDefaultFontStyle("Bold",10))
                .IsEnabled_Lambda([this]{return Selected() && !Selected()->Shape.bProtected;})
                .SelectAllTextWhenFocused(true).RevertTextOnEscape(true)
                .Text_Lambda([Read]
                {
                    const double Rounded=FMath::RoundToDouble(Read()*100.)*.01;
                    return FText::FromString(FString::SanitizeFloat(Rounded,0));
                })
                .OnTextCommitted_Lambda([this,I,Field,Read](const FText& Value,ETextCommit::Type How)
                {
                    if(How==ETextCommit::OnCleared)return;
                    double N=0.;
                    if(!LexTryParseString(N,*Value.ToString().TrimStartAndEnd()) || !FMath::IsFinite(N))
                    {Report(TEXT("请输入有效数字"));return;}
                    if(FMath::Abs(N-Read())>=.005)ApplyMeasure(I,Field,N);
                });
            EditBox->SetTag(FName(*FString::Printf(TEXT("LL.Measure.%d.%d"),Field,I)));
            EditBox->SetToolTipText(TAttribute<FText>::CreateLambda([Read,I,Field]
            {
                return FText::FromString(FString::Printf(TEXT("%s %c    %.2f %s"),Field==0?TEXT("局部尺寸"):
                    Field==1?TEXT("世界位置"):TEXT("旋转"),TCHAR('X'+I),Read(),Field==2?TEXT("°"):TEXT("cm")));
            }));
            Strip->AddSlot().FillWidth(1).Padding(0,1,I==2?0:4,1)
            [SNew(SHorizontalBox)
                +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,3,0)[Label(Names[I],8,Muted)]
                +SHorizontalBox::Slot().FillWidth(1)[EditBox]];
        }
        return Strip;
    };
    FLLWidget Toggle=Button(TEXT("位置与旋转"),[this]{bTransformOpen=!bTransformOpen;},White,[this]{return bTransformOpen;});
    if(!bField)
    {
        auto Lock=Button(TEXT("保护选中"),[this]{ToggleProtection();},White,[this]{return Selected() && Selected()->Shape.bProtected;});
        Lock->SetToolTipText(FText::FromString(TEXT("保护白盒，防止插件内的手工、现场及助手修改。再次点击取消保护。")));
        Toggle=Pair(Toggle,Lock);
    }
    return SNew(SVerticalBox)
        .Visibility_Lambda([this]{return Selected() && !Selected()->Shape.IsLandscape()?EVisibility::Visible:EVisibility::Collapsed;})
        +SVerticalBox::Slot().AutoHeight()[Values(0)]
        +SVerticalBox::Slot().AutoHeight().Padding(0,4,0,2)
        [Toggle]
        +SVerticalBox::Slot().AutoHeight()
        [SNew(SVerticalBox).Visibility_Lambda([this]{return bTransformOpen?EVisibility::Visible:EVisibility::Collapsed;})
            +SVerticalBox::Slot().AutoHeight().Padding(0,4)[Label(TEXT("世界位置    /    cm"),9,Muted)]
            +SVerticalBox::Slot().AutoHeight()[Values(1)]
            +SVerticalBox::Slot().AutoHeight().Padding(0,4)[Label(TEXT("旋转角度    /    °"),9,Muted)]
            +SVerticalBox::Slot().AutoHeight().Padding(0,0,0,4)[Values(2)]];
}
