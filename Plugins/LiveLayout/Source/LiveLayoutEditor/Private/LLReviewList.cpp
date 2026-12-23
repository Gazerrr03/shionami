#include "LLUI.h"

using namespace LLFlow;

namespace
{
    using namespace LLUI;

    FString Verb(EChange Kind)
    {
        return Kind==EChange::Remove?TEXT("删除"):Kind==EChange::Create?TEXT("新建"):TEXT("调整");
    }

    FString DescribeEdit(const FStep& Step,FGuid Id)
    {
        if(Step.NativeTool)return TEXT("UE MCP  /  ")+Step.NativeTool->Tool;
        const FLLItem* From=Step.Before.Find(Id);
        const FLLItem* To=Step.After.Find(Id);
        const auto* Item=To?To:From;
        if(!Item)return Step.Op;
        FString Shape=Item->Shape.bDoor?TEXT("门洞墙"):Item->Shape.bRamp?TEXT("坡道"):Item->Shape.Cells?TEXT("地形"):TEXT("白盒");
        FString Label=Shape+TEXT(" ")+Id.ToString().Left(6);
        if(From && To)
        {
            if(Step.Op==TEXT("height"))return Label+FString::Printf(TEXT("    高  %.0f → %.0f cm"),From->Shape.Height,To->Shape.Height);
            if(Step.Op==TEXT("move"))
            {
                const auto D=To->Pose.GetLocation()-From->Pose.GetLocation();
                return Label+FString::Printf(TEXT("    位移  %+.0f / %+.0f / %+.0f cm"),D.X,D.Y,D.Z);
            }
            static const TMap<FString,FString> Ops={{TEXT("rotate"),TEXT("旋转")},{TEXT("edge"),TEXT("移动边")},
                {TEXT("split"),TEXT("切割")},{TEXT("vertex"),TEXT("移动顶点")},{TEXT("hole"),TEXT("开洞")},
                {TEXT("merge"),TEXT("合并")},{TEXT("intersect"),TEXT("相交")},{TEXT("sculpt"),TEXT("雕刻")}};
            if(const auto* Op=Ops.Find(Step.Op))Label+=TEXT(" · ")+*Op;
        }
        auto Size=Bounds(*Item).GetSize();
        return Label+FString::Printf(TEXT("    %.0f × %.0f × %.0f cm"),Size.X,Size.Y,Size.Z);
    }

    /** 从通过校验的前后状态生成清单。界面只保存票据号，切换世界或撤回后不持有旧任务。 */
    class SLLReviewList final:public SCompoundWidget
    {
    public:
        SLATE_BEGIN_ARGS(SLLReviewList){} SLATE_END_ARGS()
        void Construct(const FArguments&,FLLSession* Session,FLLAgent* Planner)
        {
            Owner=Session;Agent=Planner;
            ChildSlot[SAssignNew(Rows,SVerticalBox)];
            Refresh();
        }
        void Tick(const FGeometry&,const double,const float) override {Refresh();}
    private:
        void Refresh()
        {
            auto* T=Agent->Viewed(*Owner);
            if(!T || T->Ticket==Ticket)return;
            Ticket=T->Ticket;
            Rows->ClearChildren();
            int32 Totals[3]={};
            auto Items=SNew(SVerticalBox);
            for(int32 I=0;I<T->Steps.Num();++I)
            {
                const auto& Step=T->Steps[I];
                auto Add=[&,I](FGuid Id)
                {
                    const auto Kind=ChangeOf(Step,Id);
                    ++Totals[static_cast<int32>(Kind)];
                    const auto Color=FLinearColor::FromSRGBColor(ChangeColor(Kind));
                    auto Text=DescribeEdit(Step,Id);
                    auto B=SNew(SButton).ButtonStyle(FCoreStyle::Get(),"NoBorder").ContentPadding(0).IsFocusable(false)
                        .Cursor(EMouseCursor::Hand).ToolTipText(FText::FromString(Text+TEXT("  ·  点击查看线框")))
                        .OnClicked_Lambda([this,I,Key=Ticket]{
                            auto* Current=Agent->Viewed(*Owner);
                            if(Current && Current->Ticket==Key && Current->Steps.IsValidIndex(I))
                            {
                                Agent->InspectorIndex=I;
                                if(!Owner->bPlaying)
                                {
                                    FBox Scope(ForceInit);
                                    for(const auto& P:Current->Steps[I].Before)Scope+=Bounds(P.Value);
                                    for(const auto& P:Current->Steps[I].After)Scope+=Bounds(P.Value);
                                    if(Scope.IsValid)Owner->FrameBounds(Scope);
                                }
                            }
                            return FReply::Handled();
                        });
                    B->SetTag(FName(*FString::Printf(TEXT("LL.Change.%d"),I)));
                    auto* A=Agent;
                    B->SetContent(SNew(SBorder).BorderImage(Brush()).Padding(FMargin(7,6))
                        .BorderBackgroundColor_Lambda([A,I]{return I==A->InspectorIndex?Well:Paper;})
                        [SNew(SHorizontalBox)
                        +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Bar(4,18,Color)]
                        +SHorizontalBox::Slot().AutoWidth().Padding(9,0)[Label(FString::Printf(TEXT("%02d   %s"),I+1,*Verb(Kind)),11,Ink)]
                        +SHorizontalBox::Slot().FillWidth(1)[Dynamic([Text]{return Text;},11,Coal)]]);
                    Items->AddSlot().AutoHeight().Padding(0,0,0,1)[B];
                };
                if(Step.NativeTool)Add(FGuid());
                else for(auto Id:Step.Edits)Add(Id);
            }
            auto Header=SNew(SHorizontalBox);
            for(auto Kind:{EChange::Create,EChange::Adjust,EChange::Remove})
            {
                auto Color=FLinearColor::FromSRGBColor(ChangeColor(Kind));
                Header->AddSlot().FillWidth(1).VAlign(VAlign_Center)[SNew(SHorizontalBox)
                    +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[Bar(12,12,Color)]
                    +SHorizontalBox::Slot().AutoWidth().Padding(7,0)
                        [Label(FString::Printf(TEXT("%s  %d"),*Verb(Kind),Totals[static_cast<int32>(Kind)]),11,Ink)]];
            }
            Rows->AddSlot().AutoHeight().Padding(8,6)[Header];
            Rows->AddSlot().AutoHeight()[SNew(SBox).MaxDesiredHeight(134)[Scroll(Items,FMargin(0))]];
        }
        FLLSession* Owner=nullptr;
        FLLAgent* Agent=nullptr;
        FString Ticket;
        TSharedPtr<SVerticalBox> Rows;
    };
}

TSharedRef<SWidget> FLLCodex::ReviewPanel(FLLSession& Owner,bool bPlay)
{
    using namespace LLUI;
    auto& Chat=Owner.PlayChat;
    auto& A=bPlay?Chat.Planner:Owner.Agent;
    auto Pending=[&Owner,&A]{
        auto* T=A.Viewed(Owner);
        return T && T->Source==EOrigin::Assistant && T->State==EState::Preview;
    };
    auto Show=[&Owner,&A,bPlay,&Chat]{
        auto* T=A.Viewed(Owner);
        return A.Waiting() || (bPlay && Chat.RequestedFrame) || (T && !T->Final() && T->Source==EOrigin::Assistant);
    };
    auto Approve=[&Owner,&A,Pending,this]{
        if(!Pending())return;
        A.Act(Owner,A.Viewed(Owner)->bDestructive?TEXT("confirm"):TEXT("allow"));
        ReturnFocus(Owner);
    };
    return When(Show,Tile(Soft,SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight()[When(Pending,SNew(SLLReviewList,&Owner,&A))]
        +SVerticalBox::Slot().AutoHeight().Padding(2,5)
            [SNew(SHorizontalBox)
            +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center)[Dynamic([&Owner,&A,&Chat,bPlay]{
                return bPlay?Chat.Status(Owner):A.Status(Owner);
            },10,Ink,true)]
            +SHorizontalBox::Slot().AutoWidth().Padding(0,0,5,0)[Button(TEXT("取消"),[this,bPlay,&Owner,&Chat,&A]{
                if(bPlay)Chat.Cancel(Owner);else A.Stop(Owner);
                ReturnFocus(Owner);
            },White,[]{return false;},{},{},{},TEXT("LL.CancelPlan"))]
            +SHorizontalBox::Slot().AutoWidth()[When(Pending,Button(TEXT("确认全部"),Approve,Primary,[]{return false;},{},{},
                TEXT("执行本清单内的全部操作，包括红框标注的移除。"),TEXT("LL.ConfirmAll")))]] ,FMargin(9,3)));
}

TSharedRef<SWidget> FLLCodex::Actions(FLLSession& Owner,bool bPlay)
{
    using namespace LLUI;
    auto& Chat=Owner.PlayChat;
    auto& A=bPlay?Chat.Planner:Owner.Agent;
    auto Row=SNew(SHorizontalBox);
    if(bPlay)
    {
        Row->AddSlot().FillWidth(1).VAlign(VAlign_Center)[Dynamic([&Chat]{return Chat.TargetLabel;},10,Coal,true)];
        Row->AddSlot().AutoWidth()[Button(TEXT("降低 25 cm"),[&Chat,&Owner]{
            Chat.Submit(Owner,TEXT("只将准星指着的平台降低 25 厘米。"));},Compact)];
        Row->AddSlot().AutoWidth().Padding(3,0)[Button(TEXT("分析这一跳"),[&Chat,&Owner]{
            Chat.Submit(Owner,TEXT("看眼前的路线和角色能力，这一跳容易卡在哪？只给建议。"));},Compact)];
    }
    else
    {
        Row->AddSlot().AutoWidth()[Button(TEXT("附白盒"),[this,&Owner]{bContext=!bContext;ReturnFocus(Owner);},Compact,
            [this]{return bContext;},TEXT("Plus"),{},TEXT("附当前附近的白盒参数和最近两轮对话"))];
        Row->AddSlot().FillWidth(1).VAlign(VAlign_Center).Padding(8,0)[Dynamic([this]{
            return FString(bContext?TEXT("场景与最近两轮对话"):TEXT("仅文字    /    支持白盒 JSON"));},10,Muted)];
    }
    Row->AddSlot().AutoWidth().Padding(4,0)[Button(TEXT("删除"),[this,&Owner,bPlay]{PreviewDelete(Owner,bPlay);},
        Compact,[]{return false;},TEXT("Trash"),{},TEXT("在本机预览删除所指的白盒"),TEXT("LL.DeletePreview"))];
    Row->AddSlot().AutoWidth()[Button(TEXT("撤销"),[this,&Owner]{
        if(!Owner.Flow.Running())Owner.Edit(TEXT("undo"));ReturnFocus(Owner);
    },Compact,[]{return false;},TEXT("Undo"))];
    return SNew(SVerticalBox)
        +SVerticalBox::Slot().AutoHeight().Padding(11,2)[When([this,&Chat,bPlay,&A,&Owner]{
            auto* T=A.Viewed(Owner);
            return !Note.IsEmpty() || (bPlay && !Chat.Feedback.IsEmpty()) || (T && !T->Reason.IsEmpty());
        },Tile(Olive,Dynamic([this,&Chat,bPlay,&A,&Owner]{
            if(!Note.IsEmpty())return Note;
            if(bPlay && !Chat.Feedback.IsEmpty())return Chat.Feedback;
            auto* T=A.Viewed(Owner);return T?T->Reason:FString();
        },11,Ink,true),FMargin(7,5)))]
        +SVerticalBox::Slot().AutoHeight().Padding(12,7,12,3)[Row];
}
