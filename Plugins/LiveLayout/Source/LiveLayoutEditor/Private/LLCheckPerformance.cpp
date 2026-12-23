#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/Paths.h"

/** 同一宿主用真实鼠标路径、物理射线和 PIE 循环记录耗时，输入等待与外部推理不计入本地命令。 */
void FLLSession::CheckPerformance()
{
    using namespace LLFlow;
    static TMap<FString,TArray<double>> Samples;
    static double At=0.,Frame=0.;
    static int Iteration=0;
    constexpr int Runs=8;
    const bool Large=Iteration>=Runs;
    const int Count=Large?512:12;
    auto Time=[](){return FPlatformTime::Seconds();};
    auto Add=[&](FString Name,double Started)
    {
        const double Ms=(Time()-Started)*1000.;
        Samples.FindOrAdd((Large?TEXT("512."):TEXT("12."))+Name).Add(Ms);
    };
    auto Next=[&](int NewStage){Stage=NewStage;QAFrames=0;Timer=0.;};
    auto Fail=[&](FString Why){TestExit(false,FString::Printf(TEXT("stage %d round %d %s %s"),Stage,Iteration,*Why,*Notice));};
    auto* W=Level.Get();
    if(Stage==0)
    {
        if(QAFrames<3)return;
        const auto T0=Time();
        if(!Iteration)Samples.Reset();
        auto State=Design();
        if(!QABlock.IsValid())QABlock=FGuid::NewGuid();
        auto A=Box({250,0,Ground},420.,380.,150.);
        A.Shape.Id=QABlock;
        State.Add(QABlock,A);
        for(int I=State.Num();I<Count;++I)
        {
            FVector BottomPoint(-2280.+(I%32)*145.,(I/32+1)*138.+320.,Ground);
            if((I/32)%2)BottomPoint.Y=-BottomPoint.Y+138.;
            auto Object=Box(BottomPoint,105,105,40.+(I%7)*13.);
            State.Add(Object.Shape.Id,Object);
        }
        if(!Change(State,QABlock) || !Selected())return Fail(TEXT("first edit"));
        Add(TEXT("open_to_edit_ms"),QAOpened);
        Add(TEXT("prepare_ms"),T0);
        SetPage(ELLPage::Assistant);
        Agent.Input=TEXT("把选中平台加高 25 厘米");
        const auto T1=Time();
        Agent.Request(*this);
        auto* T=Agent.Viewed(*this);
        if(!T || T->State!=EState::Preview)return Fail(TEXT("quick plan"));
        Add(TEXT("quick_preview_ms"),T1);
        Agent.Act(*this,TEXT("allow"));
        if(!Selected() || Selected()->Shape.Height!=175.)return Fail(TEXT("AI write"));
        Add(TEXT("quick_first_ms"),T1);
        SetPage(ELLPage::Build);
        Focus=FVector(250.,0.,Ground+175.);
        Distance=Large?5300.:2300.;
        Navigate(FVector2D::ZeroVector,false,0.);
        Tool(ELLTool::Pick);
        return Next(1);
    }
    if(Stage==1)
    {
        if(QAFrames<3)return;
        Pointer({.5,.5},0);
        if(!bPressed || Chosen!=QABlock)return Fail(TEXT("real viewport pick"));
        Frame=Time();
        return Next(2);
    }
    if(Stage==2)
    {
        Add(TEXT("drag_frame_ms"),Frame);
        Frame=Time();
        const FVector2D UV(.5+.033*FMath::Min(1.,QAFrames/24.),.5);
        const auto T0=Time();
        Pointer(UV,1);
        Add(TEXT("drag_input_ms"),T0);
        if(QAFrames<24)return;
        const auto T1=Time();
        Pointer(UV,2);
        auto* A=Selected();
        if(!A || A->GetActorLocation().Equals({250,0,Ground},1.))return Fail(TEXT("drag unchanged"));
        FHitResult Hit;
        FVector Top=A->GetActorLocation()+FVector(0,0,250);
        if(!W->LineTraceSingleByChannel(Hit,Top,Top-FVector(0,0,200),ECC_Pawn) || Hit.GetActor()!=A ||
            !FMath::IsNearlyEqual(Hit.ImpactPoint.Z,Ground+175.,1.))return Fail(TEXT("collision not ready"));
        Add(TEXT("release_to_collision_ms"),T1);
        Spawn=FVector(-650,0,Ground);
        At=Time();
        StartPlay();
        if(!bPlaying)return Fail(TEXT("PIE request"));
        return Next(3);
    }
    if(Stage==3)
    {
        if(!Walker.IsValid() || !Walker->GetCharacterMovement()->IsMovingOnGround())return;
        Add(TEXT("pie_grounded_ms"),At);
        QARunner=Walker;
        At=Time();
        FieldEdit();
        if(!bField)return Fail(TEXT("field"));
        Add(TEXT("field_switch_ms"),At);
        return Next(4);
    }
    if(Stage==4)
    {
        Add(TEXT("field_first_frame_ms"),At);
        if(Walker!=QARunner || !Live.Contains(QABlock))return Fail(TEXT("lost actor"));
        Chosen=QABlock;
        At=Time();
        Edit(TEXT("up"));
        if(Live[QABlock].Shape.Height!=200.)return Fail(TEXT("live height"));
        Add(TEXT("field_edit_ms"),At);
        At=Time();
        FieldEdit();
        if(bField || Walker!=QARunner)return Fail(TEXT("return to pawn"));
        Add(TEXT("return_ms"),At);
        return Next(6);
    }
    if(Stage==6)
    {
        if(QAFrames<3)return;
        At=Time();
        GEditor->RequestEndPlayMap();
        return Next(7);
    }
    if(Stage==7)
    {
        if(bPlaying || GEditor->PlayWorld)return;
        if(!bPending)return Fail(TEXT("review"));
        const double Write=Time();
        Accept(true);
        if(bPending || !FLLCommands::Find(W,QABlock) || FLLCommands::Find(W,QABlock)->Shape.Height!=200.)return Fail(TEXT("write failed"));
        Add(TEXT("accept_ms"),Write);
        Add(TEXT("end_to_apply_ms"),At);
        UE_LOG(LogTemp,Display,TEXT("LLQA timing iter=%d total=%d elapsed=%.1fs"),Iteration,Count,Time()-QAClock);
        if (++Iteration<Runs*2)
        {
            Close();
            bOpen=true;
            return Next(0);
        }
        auto ReportData=Data();
        for(auto& Entry:Samples)
        {
            auto S=Data();
            TArray<TSharedPtr<FJsonValue>> Values;
            for(double Value:Entry.Value)Values.Add(MakeShared<FJsonValueNumber>(Value));
            Entry.Value.Sort();
            const int N=Entry.Value.Num();
            S->SetArrayField(TEXT("samplesMs"),Values);
            S->SetNumberField(TEXT("n"),N);
            S->SetNumberField(TEXT("p50"),(Entry.Value[N/2]+Entry.Value[(N-1)/2])*.5);
            S->SetNumberField(TEXT("p95"),Entry.Value[FMath::CeilToInt(N*.95)-1]);
            ReportData->SetObjectField(Entry.Key,S);
        }
        const auto Path=FPaths::ProjectLogDir()/TEXT("Performance.json");
        return TestExit(FLLRecords::Write(Path,ReportData),TEXT("12/512 blocks, 16 real PIE sessions, 384 drag frames, collision and acceptance"));
    }
}
