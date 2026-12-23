#include "LLSession.h"
#include "LLRecords.h"
#include "Editor.h"
#include "Engine/World.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "GameFramework/CharacterMovementComponent.h"

/** 只在隔离的定点验收夹具中模拟工作台确认。不会通过外部工具暴露确认入口。 */
void FLLSession::CheckMCP()
{
    if(!bQA || !FApp::IsUnattended() || !FPaths::ConvertRelativePathToFull(FPaths::ProjectDir()).Contains(TEXT("/Saved/Temp/LLStudioQA/")) ||
        !Level.IsValid() || Level->GetOutermost()->GetName()!=TEXT("/Game/AI_layout/level/NewMap"))return;
    FString Key;
    FGuid Token;
    if(!FParse::Value(FCommandLine::Get(),TEXT("LLRunToken="),Key) || !FGuid::Parse(Key,Token))return TestExit(false,TEXT("MCP invalid run"));
    const FString File=FPaths::ProjectSavedDir()/TEXT("Temp")/(TEXT("mcp-")+Key);
    if(Stage==0)
    {
        if(Timer<.8)return;
        auto BoxA=Box(FVector(0,0,Ground),400,500,120);
        QABlock=BoxA.Shape.Id;
        if(Design().Num()!=0 || !Change({{QABlock,BoxA}},QABlock))return TestExit(false,TEXT("MCP precondition"));
        // 旧起点也挂在被移动的测试平台上，远程给出的新坐标必须覆盖该锚点。
        Spawn=FVector(-90.,0.,Ground+120.);bSpawnMarked=true;AnchorStart(Selected());
        FFileHelper::SaveStringToFile(QABlock.ToString(),*(File+TEXT(".ready")),FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM);
        Stage=1;
    }
    if (bPlaying && Walker.IsValid())
    {
        auto* P=Walker.Get();
        if (Stage==1 && P->GetCharacterMovement()->IsMovingOnGround())
        {
            if(FMath::Abs(P->GetActorLocation().X-115.)>.2)return TestExit(false,TEXT("MCP explicit start ignored"));
            P->Drive(0,0,true,false);
            Stage=2;Timer=0.;
        }
        if (Stage==2 && P->GetCharacterMovement()->IsFalling())Stage=3;
        if (Stage==3 && P->GetCharacterMovement()->IsMovingOnGround())
        {
            FieldEdit();SetPage(ELLPage::Assistant);
            if(!bField) return TestExit(false,TEXT("MCP could not open field"));
            Stage=4;
        }
    }
    if(auto* Task=Flow.Latest();Task && Task->State==LLFlow::EState::Preview && Task->Source==LLFlow::EOrigin::MCP)
    {
        // 只允许本轮唯一夹具的两次已知高度预览，第一张票据将被原生移动作废。
        if((Task->Id==Key+TEXT("-stale") || Task->Id==Key+TEXT("-apply")) && Task->Steps.Num()==1 &&
            Task->Steps[0].Op==TEXT("height") && Task->Steps[0].Edits.Num()==1 && Task->Steps[0].After.Contains(QABlock) &&
            Task->Steps[0].After[QABlock].Shape.Height==160.)
        {
            Flow.Review(Task->Ticket);
            UE_LOG(LogTemp,Display,TEXT("LLQA MCP reviewed one height to 160"));
        }
        if (Task->Key==Key+TEXT("-begin") && Stage==1 && !bPlaying && Task->Special==TEXT("BeginPlaytest"))
        {
            FVector Point;
            if(LLFlow::Vector(Task->Params,TEXT("start"),Point) && Point.Equals({115.,0.,Ground+160.},.02))
                Flow.Review(Task->Ticket);
        }
        if (Task->Id==Key+TEXT("-trial") && Stage==4 && bField && Task->Steps.Num()==2)
        {
            bool Exact=true;
            for(int I=0;I<2;++I)
            {
                const auto& Step=Task->Steps[I];
                Exact&=Step.Op==TEXT("box") && Step.After.Num()==1 && Step.Before.IsEmpty() && Step.Edits.Num()==1;
                if (!Exact)break;
                const auto& Item=Step.After.CreateConstIterator().Value();
                Exact&=Item.Pose.GetLocation().Equals(FVector(700.+I*500.,0.,Ground),.001) &&
                    LLFlow::Bounds(Item).GetSize().Equals({300.,300.,160.},.001);
            }
            if(Exact)Flow.Review(Task->Ticket);
        }
        if (Task->Key==Key+TEXT("-end") && Stage==4 && bPlaying && bField && Task->Special==TEXT("EndPlaytest")
            && Live.Num()==3) Flow.Review(Task->Ticket);
    }
    if(FPaths::FileExists(File+TEXT(".fail")))return TestExit(false,TEXT("external MCP client"));
    if(!FPaths::FileExists(File+TEXT(".done")))return;
    if (Stage!=4 || bPlaying || !bPending || Live.Num()!=3 || Design().Num()!=1)
        return TestExit(false,TEXT("MCP expected local review before apply"));
    Accept(false);
    if (bPending)return TestExit(false,TEXT("MCP trial not discarded"));
    auto* A=FLLCommands::Find(Current(),QABlock);
    if (!A || !FMath::IsNearlyEqual(A->GetActorLocation().X,75.,.2) || A->Shape.Height!=160. || Design().Num()!=1)
        return TestExit(false,TEXT("MCP effect"));
    TestExit(true,TEXT("real MCP discovery / native read and move / stale rejection / plugin approved height / native reread / explicit spawn / measured jump / 2-step PIE / local review"));
}
