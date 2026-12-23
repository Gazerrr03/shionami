#include "LLPlayChat.h"
#include "LLSession.h"
#include "LLPlayUI.h"
#include "Editor.h"
#include "DrawDebugHelpers.h"
#include "Framework/Application/SlateApplication.h"
#include "GameFramework/PlayerController.h"
#include "Widgets/Input/SEditableTextBox.h"

using namespace LLFlow;

/** 对话时只切换输入焦点。角色、相机和正在进行的试玩留在原世界。 */
void FLLPlayChat::Show(FLLSession& Owner)
{
    auto* Pawn=Owner.Walker.Get();
    auto* PC=Pawn?Cast<APlayerController>(Pawn->GetController()):nullptr;
    if(Open() || !PC || !Owner.bPlaying || Owner.bField || !GEditor || Pawn->GetWorld()!=GEditor->PlayWorld)return;
    Owner.Codex.Picker=FLLCodex::EPicker::None;Owner.Codex.Note.Reset();
    View.Start(Pawn);
    auto* VP=View.Viewport.Get();
    if(!VP)return;
    bClose=bUnread=false;
    TargetLabel=TEXT("等待玩家视口…");
    Pawn->SetWalkingInput(false);
    Overlay=LLPlayUI(VP,Owner.EditSurface,Layout(Owner));
    VP->AddViewportWidgetContent(Overlay.ToSharedRef(),202);
    PC->FlushPressedKeys();
    PC->bShowMouseCursor=true;
    PC->SetInputMode(FInputModeUIOnly().SetWidgetToFocus(Entry.Pin()).SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock));
    Refocus();
}

void FLLPlayChat::Refocus()
{
    if(auto Input=Entry.Pin())FSlateApplication::Get().SetKeyboardFocus(Input,EFocusCause::SetDirectly);
}

void FLLPlayChat::Hide(FLLSession& Owner,bool bEnding)
{
    Owner.Codex.Picker=FLLCodex::EPicker::None;
    if(auto* VP=View.Viewport.Get();VP && Overlay)VP->RemoveViewportWidgetContent(Overlay.ToSharedRef());
    Entry.Reset(); Overlay.Reset(); View.Stop();
    RequestedFrame=0; bClose=false;
    if(bEnding)
    {
        if(Planner.Waiting())Planner.Stop(Owner);
        Owner.Codex.LogTurn(Owner,Planner);
        bPinned=false;BannerUntil=0.;
        Planner.Close();Turns.Reset();Question.Reset();Draft.Reset();SentTarget.Reset();Feedback.Reset();
        bUnread=false;
        return;
    }
    if(auto* Pawn=Owner.Walker.Get())
    {
        Pawn->SetWalkingInput(true);
        if(auto* PC=Cast<APlayerController>(Pawn->GetController()))
        {
            PC->bShowMouseCursor=false;
            PC->SetInputMode(FInputModeGameOnly());
            PC->FlushPressedKeys();
        }
    }
    Owner.Keys.Reset();
    Owner.Keys.Add(EKeys::Escape);Owner.Keys.Add(EKeys::Enter);
}

FString FLLPlayChat::Target(FLLSession& Owner,const FGuid& Id) const
{
    auto* Item=Owner.Live.Find(Id);
    if(!Item)return TEXT("准星未指向白盒");
    const auto* Name=Owner.Course.Names.Find(Id);
    const FString Caption=Name?Name->Left(15):TEXT("白盒 ")+Id.ToString().Left(6);
    return FString::Printf(TEXT("%s    高 %.0f cm%s"),*Caption,Item->Shape.Height,Item->Shape.bProtected?TEXT(" · 保护"):TEXT(""));
}

FString FLLPlayChat::Status(FLLSession& Owner) const
{
    if(RequestedFrame)return TEXT("正在取最新画面…");
    if(Planner.Waiting())return TEXT("正在看图  ·  ")+Planner.Remaining();
    auto* T=Planner.Viewed(Owner);
    if(!T)return Question.IsEmpty()?TEXT("试跑对话"):TEXT("Codex 回复");
    return Planner.Status(Owner);
}

/** 只确认本对话的提案，不接管由 MCP 或编辑侧栏发起的请求。 */
void FLLPlayChat::Approve(FLLSession& Owner)
{
    auto* T=Planner.Viewed(Owner);
    if(Waiting() || Owner.Flow.Running() || !T || T->State!=EState::Preview ||
       T->Source!=EOrigin::Assistant || T->bDestructive)
    {Feedback=TEXT("没有可确认的试跑提案");return;}
    Feedback.Reset();
    Planner.Act(Owner,TEXT("allow"));
    if(T->State==EState::Preview || T->State==EState::Conflict)Feedback=T->Reason.IsEmpty()?Owner.Notice:T->Reason;
    Refocus();
}

void FLLPlayChat::Cancel(FLLSession& Owner)
{
    RequestedFrame=0;
    if(Planner.Waiting())Planner.Stop(Owner);
    if(auto* T=Planner.Viewed(Owner);T && T->Source==EOrigin::Assistant && !T->Final())Owner.Flow.Control(*T,TEXT("stop"));
    Owner.Codex.LogTurn(Owner,Planner);
    Planner.HistoryId.Reset();BannerUntil=FPlatformTime::Seconds()+5.;
    Planner.ViewedTicket.Reset();Planner.Answer.Reset();SentTarget.Reset();Question.Reset();
    Feedback=TEXT("已停止，已完成的修改仍可撤销");
    Refocus();
}

void FLLPlayChat::Submit(FLLSession& Owner,FString Prompt)
{
    if(!Open() || bClose || !Owner.bPlaying || Owner.bField)return;
    Prompt=Prompt.TrimStartAndEnd().Left(4000);
    if(Waiting() || Owner.Flow.Running()){Feedback=TEXT("请先等本轮完成，或停止后重发");return;}
    if(Prompt.IsEmpty()){Feedback=TEXT("先输入问题或要改的地方");return;}
    Owner.Codex.Picker=FLLCodex::EPicker::None;
    if(FLLCodex::DeleteText(Prompt)){Owner.Codex.PreviewDelete(Owner,true,Prompt);return;}
    if(auto* T=Planner.Viewed(Owner);T && !T->Final())Cancel(Owner);
    Owner.Codex.LogTurn(Owner,Planner);
    Planner.HistoryId.Reset();Planner.ViewedTicket.Reset();Planner.Answer.Reset();Feedback.Reset();
    Question=Prompt;SentTarget.Reset();
    RequestedAt=FPlatformTime::Seconds();
    RequestedFrame=View.Serial+1;
    View.Next=0.;
    Refocus();
}

void FLLPlayChat::Tick(FLLSession& Owner)
{
    if(Planner.Waiting())
    {
        Planner.Tick(Owner);
        if(!Planner.Waiting())
        {
            Turns.Add(TEXT("玩家 ")+Question.Left(800));
            Turns.Add(TEXT("Codex ")+Planner.Answer.Left(800));
            while(Turns.Num()>4)Turns.RemoveAt(0);
            bUnread=!Open() || bClose;
            BannerUntil=FPlatformTime::Seconds()+10.;
        }
    }
    if(Owner.bPlaying && !Owner.bField && !RequestedFrame && Owner.Current())
    {
        Owner.Flow.Draw([&](FVector A,FVector B,FColor C,float Width)
        {
            DrawDebugLine(Owner.Current(),A,B,C,false,-1.f,1,Width);
        },[](FVector,int32,FColor){});
    }
    if(!Open())return;
    if(!Owner.Walker.IsValid() || Owner.bField || !View.Viewport.IsValid()){Hide(Owner,true);return;}
    const auto& Frame=View.Latest;
    if(Frame.Serial)TargetLabel=Target(Owner,Frame.Target);
    if(RequestedFrame && Frame.Serial>=RequestedFrame)
    {
        RequestedFrame=0;
        SentTarget=TargetLabel;
        if(Planner.RequestView(Owner,Question,Frame,Turns))
        {
            Draft.Reset();
            if(Owner.Codex.bReturnToPlay)bClose=true;
            if(auto Input=Entry.Pin())Input->SetText(FText::GetEmpty());
        }
        else {Feedback=Planner.Answer;bUnread=bClose;BannerUntil=FPlatformTime::Seconds()+8.;}
    }
    if(RequestedFrame && FPlatformTime::Seconds()-RequestedAt>3.)
    {
        RequestedFrame=0;
        Feedback=TEXT("未取得独立游戏画面，本轮没有发送。请恢复试跑窗口后重试。");
        bUnread=bClose;
    }
    if(bClose && !RequestedFrame){Hide(Owner);return;}
}
