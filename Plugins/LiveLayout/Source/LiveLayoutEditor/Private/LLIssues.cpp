#include "LLIssues.h"
#include "LLUI.h"
#include "Camera/CameraActor.h"
#include "Components/CapsuleComponent.h"
#include "EditorViewportClient.h"
#include "GameFramework/Controller.h"

void FLLIssueList::Save(const TSharedRef<FJsonObject>& Data) const
{
    if(Items.IsEmpty())return;
    Data->SetArrayField(TEXT("problems"),Items);
    Data->SetNumberField(TEXT("activeProblem"),Index);
    Data->SetBoolField(TEXT("showProblems"),bShow);
}

void FLLIssueList::Read(const TSharedRef<FJsonObject>& Data)
{
    using namespace LLFlow;
    *this=FLLIssueList();
    const TArray<TSharedPtr<FJsonValue>>* Values=nullptr;
    if(!Data->TryGetArrayField(TEXT("problems"),Values) || Values->Num()>MaxNotes)return;
    for(const auto& V:*Values)
    {
        const TSharedPtr<FJsonObject>* Row=nullptr;
        FVector At,Feet;
        if(!V || !V->TryGetObject(Row))continue;
        auto Item=Row->ToSharedRef();
        if(!Vector(Item,TEXT("hit"),At) || !Vector(Item,TEXT("feet"),Feet) || At.GetAbsMax()>1.e7 ||
           Feet.GetAbsMax()>1.e7 || String(Item,TEXT("name")).Len()>45 || !FMath::IsFinite(Number(Item,TEXT("yaw"))))continue;
        Items.Add(V);
    }
    int32 Chosen=0;
    Data->TryGetNumberField(TEXT("activeProblem"),Chosen);
    Index=Items.IsValidIndex(Chosen)?Chosen:0;
    if(Has())Data->TryGetBoolField(TEXT("showProblems"),bShow);
}

FString FLLIssueList::Title() const
{
    const auto Row=Current();
    if(!Row)return {};
    return FString::Printf(TEXT("卡点 %02d / %02d    %s"),Index+1,Items.Num(),*LLFlow::String(Row.ToSharedRef(),TEXT("name")));
}

/** 取角色胸前的阻挡物，未碰到白盒时仍保留脚下位置。允许在空中和抓边过程中记录。 */
void FLLSession::NoteProblem()
{
    using namespace LLFlow;
    auto* Player=Walker.Get();
    if(!bPlaying || !Current() || !Player || !Player->GetController())return;
    auto& Board=Issues();
    if(Board.Items.Num()>=FLLIssueList::MaxNotes)
    {Report(TEXT("本次已有 128 个卡点，请先移除已解决的记录"));return;}
    const FVector At=Player->GetActorLocation();
    const FVector Feet=At-FVector(0,0,Player->GetCapsuleComponent()->GetScaledCapsuleHalfHeight());
    const auto Look=bField?SavedLook:Player->GetController()->GetControlRotation();
    FHitResult Hit;
    FCollisionQueryParams Filter(SCENE_QUERY_STAT(LLProblem),true,Player);
    auto* Part=Current()->LineTraceSingleByChannel(Hit,At,At+FRotator(0,Look.Yaw,0).Vector()*420.,ECC_Pawn,Filter)
        ? Cast<ALLBlock>(Hit.GetActor()):nullptr;
    const auto* Name=Part?Course.Names.Find(Part->Shape.Id):nullptr;
    auto Row=Data();
    Row->SetStringField(TEXT("name"),Name?*Name:Part?Part->Shape.Id.ToString().Left(8):FString(TEXT("角色位置")));
    Row->SetObjectField(TEXT("feet"),Vec(Feet));
    Row->SetObjectField(TEXT("hit"),Vec(Part?Hit.ImpactPoint:Feet));
    Row->SetNumberField(TEXT("yaw"),Look.Yaw);
    Row->SetNumberField(TEXT("time"),Current()->GetTimeSeconds());
    Row->SetStringField(TEXT("pose"),Player->GetTraversalState());
    Row->SetStringField(TEXT("abilityVersion"),Player->ActiveProfile().Version());
    Row->SetStringField(TEXT("geometry"),RunReport.Geometry);
    if(Part)Row->SetStringField(TEXT("block"),Part->Shape.Id.ToString());
    Board.Index=Board.Items.Add(MakeShared<FJsonValueObject>(Row));
    Board.bShow=true;
    if(IsDraft()){bDraftDirty=true;DiscardDeadline=0.;}
    if(RunReport.Report)Board.Save(RunReport.Report.ToSharedRef());
    Report(Board.Title()+TEXT("    Tab 可定位"));
    RefreshDraftNotes();
}

/** 仅移动编辑视角，不移动人。原件已删除时，仍能回看当时的碰撞位置。 */
void FLLSession::FocusProblem(int32 Shift)
{
    if(!CanEditNow() || bPositioning || bConfirmTool || bPressed || !Points.IsEmpty() || !View.IsValid())return;
    auto& Board=Issues();
    if(!Board.Has())return;
    const bool bChanged=!Board.bShow || Shift!=0;
    Board.Index=(Board.Index+Board.Items.Num()+Shift)%Board.Items.Num();
    const auto Mark=Board.Current().ToSharedRef();
    FVector At;
    if(!LLFlow::Vector(Mark,TEXT("hit"),At))return;
    FGuid Id;
    if(!FGuid::Parse(LLFlow::String(Mark,TEXT("block")),Id) || !FLLCommands::Find(Current(),Id))Id.Invalidate();
    Tool(ELLTool::Pick);
    Chosen=Id;
    Desk.bRunTab=false;
    Board.bShow=true;
    Focus=At;
    Distance=920.;
    const FRotator Rot(-25.,LLFlow::Number(Mark,TEXT("yaw"))+28.,0.);
    if(bField && FieldCamera.IsValid())FieldCamera->SetActorRotation(Rot);
    else ClientForTools().SetViewRotation(Rot);
    Navigate(FVector2D::ZeroVector,false,0.);
    FocusCanvas();
    Report(Board.Title()+FString::Printf(TEXT("    %.0f / %.0f / %.0f cm"),At.X,At.Y,At.Z));
    if(bChanged)RefreshDraftNotes();
}

TSharedRef<SWidget> FLLSession::ProblemTools()
{
    using namespace LLUI;
    return When([this]{return Issues().Has();},SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[Note(Dynamic([this]{return Issues().Title();},10,Coal,true))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,6,0,0)
        [Button(TEXT("定位卡点"),[this]{FocusProblem(0);},Dark,[]{return false;},TEXT("Route"))]
        +SVerticalBox::Slot().AutoHeight().Padding(0,3,0,0)
        [When([this]{return Issues().Items.Num()>1;},Pair(Button(TEXT("上一处"),[this]{FocusProblem(-1);}),
            Button(TEXT("下一处"),[this]{FocusProblem(1);}))) ]
        +SVerticalBox::Slot().AutoHeight().Padding(0,3,0,14)
        [Pair(Button(TEXT("显示标记"),[this]{auto& B=Issues();B.bShow=!B.bShow;RefreshDraftNotes();},White,[this]{return Issues().bShow;}),
            Button(TEXT("移除记录"),[this]{
                auto& B=Issues();
                if(!B.Has())return;
                B.Items.RemoveAt(B.Index);B.Index=FMath::Max(0,B.Index-1);
                if(IsDraft()){bDraftDirty=true;DiscardDeadline=0.;}
                if(bPlaying && RunReport.Report)
                {
                    RunReport.Report->RemoveField(TEXT("problems"));
                    RunReport.Report->RemoveField(TEXT("activeProblem"));
                    RunReport.Report->RemoveField(TEXT("showProblems"));
                    B.Save(RunReport.Report.ToSharedRef());
                }
                Report(TEXT("已移除卡点记录，未修改白盒"));
                RefreshDraftNotes();
            },White,[]{return false;},{},{},TEXT("移除当前记录，不会删除或修改白盒")) )]);
}
