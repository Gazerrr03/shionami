#include "LLSession.h"
#include "Components/DynamicMeshComponent.h"
#include "AssetCompilingManager.h"
#include "Editor.h"
#include "Engine/World.h"
#include "Framework/Application/SlateApplication.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "InputKeyEventArgs.h"
#include "ImageUtils.h"
#include "Misc/FileHelper.h"
#include "Widgets/Input/SEditableTextBox.h"

using namespace LLFlow;

/** 隔离草案与引擎空场验证。PlayChat 仅回放固定提案，PlayVision 和 PlayQuick 才发本测试生成的白盒画面。 */
void FLLSession::CheckPlayChat()
{
    auto& Chat=PlayChat;
    auto& A=Chat.Planner;
    const bool Fast=Suite==TEXT("PlayQuick");
    const bool Real=Fast || Suite==TEXT("PlayVision");
    auto* Pawn=Walker.Get();
    auto* PC=Pawn?Cast<APlayerController>(Pawn->GetController()):nullptr;
    auto& App=FSlateApplication::Get();
    auto Next=[&](int To){Stage=To;Timer=0;QAFrames=0;};
    auto Fail=[&](FString Why)
    {
        Capture(TEXT("chat-failure"));
        UE_LOG(LogTemp,Error,TEXT("LLQA FAIL chat stage=%d %s serial=%d published=%d answer=%s error=%s notice=%s"),Stage,*Why,Chat.View.Serial,Chat.View.Latest.Serial,*A.Answer,*Chat.Feedback,*Notice);
        if(GEditor->PlayWorld)GEditor->RequestEndPlayMap();
        Next(99);
    };
    auto Game=[&](FKey K,bool bDown)
    {
        if(PC && View.IsValid())PC->InputKey(FInputKeyEventArgs(View.Pin()->GetActiveViewport(),FInputDeviceId::CreateFromInternalId(0),
            K,bDown?IE_Pressed:IE_Released,bDown?1.f:0.f,false,FPlatformTime::Cycles64()));
    };
    auto Key=[&](FKey K,bool Ctrl=false)
    {
        const FKeyEvent Ev(K,FModifierKeysState(false,false,Ctrl,false,false,false,false,false,false),uint32(0),false,0,0);
        const auto Handled=App.ProcessKeyDownEvent(Ev);App.ProcessKeyUpEvent(Ev);return Handled;
    };
    if(Timer<.45 || QAFrames<6)return;
    static uint32 Hash=0;
    static int32 Serial=0;
    static FString TempFolder;
    const auto& F=Chat.View.Latest;
    auto CRC=[&](){return FCrc::MemCrc32(F.Pixels.GetData(),F.Pixels.Num()*sizeof(FColor));};
    auto* Task=A.Viewed(*this);
    switch(Stage)
    {
    case 0:
        Codex.bReturnToPlay=Fast;
        if(Fast)
        {
            Codex.Effort=TEXT("medium");
            FLLCodex::FTurn Prior;
            Prior.Prompt=TEXT("这段跑跳主要测试什么？");Prior.Reply=TEXT("观察起跳距离、落点宽度和平台之间的高差。");
            Prior.Time=TEXT("试跑前");Prior.State=TEXT("建议");Prior.Model=TEXT("示例");Codex.History.Add(Prior);++Codex.Revision;
        }
        BeginDraft();
        if(!IsDraft() || Design().Num())return Fail(TEXT("expected empty draft"));
        Sample();
        QABaseline=Design();QABlock=Chosen;
        if(!QABaseline.Contains(QABlock))return Fail(TEXT("fixture"));
        StartPlay();Next(1);break;
    case 1:
        if(!PC || !Pawn->GetCharacterMovement()->IsMovingOnGround())return;
        QARunner=Pawn;
        PC->SetControlRotation(FRotator(-10,0,0));
        if(!Real){Game(EKeys::I,true);Next(31);break;}
        Game(EKeys::Enter,true);Next(2);break;
    case 31:case 32:case 33:
    {
        Game(EKeys::I,false);
        auto* Block=FLLCommands::Find(Current(),QABlock);
        if(!PC || !Block || MaterialStage!=(Stage-30)%3 ||
            Block->Mesh()->HasOverrideRenderMaterial(0)!=(Stage!=33) ||
            !FLLCommands::Changes(QABaseline,Live).IsEmpty())return Fail(TEXT("trial display override"));
        if(Stage==31)FAssetCompilingManager::Get().FinishAllCompilation();
        if(Stage==32)Capture(TEXT("chat-groups"));
        if(Stage==33){Game(EKeys::Enter,true);Next(2);break;}
        Next(Stage+3);break;
    }
    case 34:case 35:
        Game(EKeys::I,true);Next(Stage-2);break;
    case 2:
    {
        Game(EKeys::Enter,false);
        if(!PC || !Chat.Open() || !Chat.Entry.IsValid())return Fail(TEXT("enter"));
        if(F.Serial<2 && Timer<5.)return;
        UE_LOG(LogTemp,Display,TEXT("LLQA eye=%s aim=%s target=%s expected=%s size=%dx%d"),*F.Eye.ToString(),*F.Rotation.ToString(),*F.Target.ToString(),*QABlock.ToString(),F.Size.X,F.Size.Y);
        Capture(TEXT("chat-open"));
        if(F.Pixels.Num()<10000 || F.Target!=QABlock)return Fail(TEXT("aim or pixels"));
        TArray64<uint8> DataPNG;
        FImageUtils::PNGCompressImageArray(F.Size.X,F.Size.Y,F.Pixels,DataPNG);
        if(DataPNG.Num()<5000 || !FFileHelper::SaveArrayToFile(DataPNG,*(FPaths::ProjectLogDir()/TEXT("LLQA-eye.png"))))return Fail(TEXT("empty view"));
        Serial=F.Serial;Hash=CRC();
        PC->SetControlRotation(FRotator(-10,22,0));
        Next(3);break;
    }
    case 3:
        if((F.Serial<=Serial || F.Rotation.Yaw<15.) && Timer<4.)return;
        if(!PC || F.Serial<=Serial || F.Rotation.Yaw<15. || CRC()==Hash)return Fail(TEXT("stale image"));
        PC->SetControlRotation(FRotator(-10,0,0));
        UE_LOG(LogTemp,Display,TEXT("LLQA live pixels changed serial=%d -> %d"),Serial,F.Serial);
        Next(4);break;
    case 4:
    {
        if(F.Target!=QABlock && Timer<3.)return;
        if(!Chat.Open() || !PC || F.Target!=QABlock || !Chat.Entry.Pin()->HasAnyUserFocusOrFocusedDescendants())return Fail(TEXT("focus or target"));
        if(Real)
        {
            Chat.Entry.Pin()->SetText(FText::FromString(TEXT("先简述画面中角色的主色和朝向。只将准星指着的平台降低25厘米，一个 height 操作。")));
            if(!Key(EKeys::Enter) || !Chat.RequestedFrame)return Fail(TEXT("submit key"));
            Next(5);break;
        }
        Chosen=F.Target;
        auto EditOp=Data();EditOp->SetStringField(TEXT("op"),TEXT("height"));
        EditOp->SetStringField(TEXT("id"),F.Target.ToString());EditOp->SetNumberField(TEXT("heightCm"),155.);
        auto Suggestion=Data();Suggestion->SetArrayField(TEXT("edits"),{MakeShared<FJsonValueObject>(EditOp)});
        A.Began=FPlatformTime::Seconds();
        A.Preview(*this,Flow.Context(0,EOrigin::Assistant),Suggestion,TEXT("测试预览 · 将准星平台降低 25 厘米"));
        Next(7);break;
    }
    case 5:
        if(Chat.RequestedFrame)return;
        TempFolder=A.Folder;
        if(!A.Waiting() || !FPaths::FileExists(TempFolder/TEXT("view.png")))return Fail(TEXT("missing model input"));
        if(Fast)
        {
            if(Chat.Open() || !PC || PC->bShowMouseCursor || A.RequestTarget!=QABlock ||
                A.Budget!=30 || Codex.History.Num()!=2 || A.HistoryId.IsEmpty())return Fail(TEXT("auto close or capture"));
            QAStart=Pawn->GetActorLocation();PC->SetControlRotation(FRotator(12,105,0));
            Game(EKeys::W,true);Game(EKeys::F3,true);Next(20);break;
        }
        if(!Key(EKeys::Escape))return Fail(TEXT("background planning"));
        Next(6);break;
    case 20:
        Game(EKeys::W,false);Game(EKeys::F3,false);
        if(!PC || !Pawn || Chat.Open() || !Chat.bPinned || !Chat.View.Latest.Pixels.IsEmpty() ||
            FVector::Dist2D(QAStart,Pawn->GetActorLocation())<10. || Chosen==QABlock)return Fail(TEXT("background movement and aim"));
        Capture(TEXT("chat-preview"));Next(21);break;
    case 21:
        if(A.Waiting())return;
        if(!Task || Task->State!=EState::Preview || !FLLCommands::Changes(QABaseline,Live).IsEmpty())
            return Fail(TEXT("premature apply"));
        Capture(TEXT("chat-review"));
        Game(EKeys::LeftControl,true);Game(EKeys::Enter,true);Next(24);break;
    case 24:
        Game(EKeys::Enter,false);Game(EKeys::LeftControl,false);
        if(Task && !Task->Final() && Timer<2.)return;
        if(!PC || !Pawn || Chat.Open() || !Chat.bUnread || !Task || Task->State!=EState::Finished ||
            FPaths::DirectoryExists(TempFolder) || FLLCommands::Changes(QABaseline,Live).Num()!=1 ||
            Live[QABlock].Shape.Height!=155. || !Codex.History.Last().State.Contains(TEXT("已完成")))
            return Fail(TEXT("auto apply to original stable id or history"));
        Capture(TEXT("chat-applied"));
        Game(EKeys::Z,true);Next(22);break;
    case 22:
        Game(EKeys::Z,false);
        if(!FLLCommands::Changes(QABaseline,Live).IsEmpty())return Fail(TEXT("fast undo"));
        Game(EKeys::Enter,true);Next(23);break;
    case 23:
        Game(EKeys::Enter,false);
        if(!Chat.Open() || Codex.History.Num()!=2 || Codex.History.Last().Reply.IsEmpty())return Fail(TEXT("history reopen"));
        Capture(TEXT("chat-history"));
        Codex.LoadHistory(*this);
        if(Codex.History.Num()!=2 || !Codex.History.Last().bTrial || !Codex.History.Last().Id.IsEmpty() ||
            Codex.History.Last().Prompt!=Chat.Question || Codex.History.Last().Reply!=A.Answer ||
            !Codex.History.Last().State.Contains(TEXT("已完成")))return Fail(TEXT("persisted dialogue"));
        Codex.ClearHistory(*this);Codex.LoadHistory(*this);
        if(Codex.History.Num() || !Chat.Turns.IsEmpty() || !A.Conversation.IsEmpty())return Fail(TEXT("clear dialogue"));
        Edit(TEXT("redo"));GEditor->RequestEndPlayMap();Next(13);break;
    case 6:
        if(!PC || Chat.Open() || !Chat.View.Latest.Pixels.IsEmpty())return Fail(TEXT("close and clear"));
        PC->SetControlRotation(FRotator(-10,50,0));
        if(Chat.Waiting())return;
        if(!Chat.bUnread || FPaths::DirectoryExists(TempFolder))return Fail(TEXT("notification or cleanup"));
        UE_LOG(LogTemp,Display,TEXT("LLQA synthetic vision reply=%s"),*A.Answer);
        Game(EKeys::Enter,true);Next(7);break;
    case 7:
        Game(EKeys::Enter,false);
        if(!PC || !Chat.Open() || !Task || Task->State!=EState::Preview || Task->Steps.Num()!=1 ||
            !Task->Steps[0].After.Contains(QABlock) || Task->Steps[0].After[QABlock].Shape.Height!=155. ||
            !FLLCommands::Changes(QABaseline,Live).IsEmpty())return Fail(TEXT("proposal or premature write"));
        if(Real && (Chat.bUnread || F.Target==QABlock))return Fail(TEXT("aim not moved"));
        Capture(TEXT("chat-preview"));
        if(!Key(EKeys::Enter,true))return Fail(TEXT("confirm key"));
        Next(8);break;
    case 8:
        if(!PC || QARunner.Get()!=Pawn || !Task || Task->State!=EState::Finished ||
            FLLCommands::Changes(QABaseline,Live).Num()!=1 || Live[QABlock].Shape.Height!=155.)return Fail(TEXT("commit"));
        Capture(TEXT("chat-applied"));
        if(!Key(EKeys::Escape))return Fail(TEXT("escape"));
        Next(9);break;
    case 9:
        if(!bPlaying || Chat.Open() || Chat.View.Handle.IsValid() || !PC || PC->bShowMouseCursor || QARunner.Get()!=Pawn)return Fail(TEXT("game focus"));
        Game(EKeys::Z,true);
        Next(10);break;
    case 10:
        Game(EKeys::Z,false);
        if(!PC || !FLLCommands::Changes(QABaseline,Live).IsEmpty())return Fail(TEXT("undo"));
        Game(EKeys::W,true);
        QAStart=Pawn->GetActorLocation();Next(11);break;
    case 11:
        Game(EKeys::W,false);
        if(!PC || FVector::Dist2D(QAStart,Pawn->GetActorLocation())<10.)return Fail(TEXT("movement not restored"));
        Game(EKeys::Enter,true);Next(12);break;
    case 12:
        Game(EKeys::Enter,false);
        if(!Chat.Open())return Fail(TEXT("reopen"));
        if(!Real)
        {
            Chosen=QABlock;Codex.bReturnToPlay=true;A.bSentScene=true;A.RequestTarget=Chosen;
            auto Lower=Data();Lower->SetStringField(TEXT("op"),TEXT("height"));Lower->SetStringField(TEXT("id"),QABlock.ToString());
            Lower->SetNumberField(TEXT("heightCm"),160.);
            auto P=Data();P->SetArrayField(TEXT("edits"),{MakeShared<FJsonValueObject>(Lower)});
            A.Preview(*this,Flow.Context(0,EOrigin::Assistant),P,TEXT("调整高度"));
            Next(15);break;
        }
        Edit(TEXT("redo"));
        GEditor->RequestEndPlayMap();Next(13);break;
    case 15:
        if(Timer<1.25)return;
        if(!Task || Task->State!=EState::Preview || !FLLCommands::Changes(QABaseline,Live).IsEmpty())return Fail(TEXT("single auto applied"));
        Chat.Approve(*this);Next(14);break;
    case 14:
        if(Timer<1.25)return;
        if(!Task || Task->State!=EState::Finished || Live[QABlock].Shape.Height!=160.)return Fail(TEXT("PIE approved commit"));
        Edit(TEXT("undo"));
        if(!FLLCommands::Changes(QABaseline,Live).IsEmpty())return Fail(TEXT("PIE approved undo"));
        Edit(TEXT("redo"));GEditor->RequestEndPlayMap();Next(13);break;
    case 13:
        if(GEditor->PlayWorld || bPlaying)return;
        if(Chat.Open() || !Chat.Turns.IsEmpty() || !bPending)return Fail(TEXT("end review"));
        Accept(false);
        if(bPending || !FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("discard"));
        DropDraft();
        TestExit(!bQABadImage && Design().IsEmpty(),Fast?TEXT("text / auto close / WASD / F3 / locked target / final approval / Z / history reload and clear / discard"):Real?TEXT("Codex vision / fresh frame / changed aim / original target / cleanup / undo / movement / discard"):
            TEXT("I grid / groups / white / Enter / live frames / preview / Ctrl+Enter / Esc / Z / movement / review height and undo / redo / discard"));break;
    }
}
