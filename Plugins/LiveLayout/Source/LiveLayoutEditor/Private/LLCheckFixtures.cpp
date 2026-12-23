#include "LLSession.h"
#include "LLRecords.h"

using namespace LLFlow;

/** 只给无人值守的物理、事务与 UI 回归回放固定提案。没有文字解析和运行时降级。 */
void FLLAgent::ReplayFixture(FLLSession& Owner,const FData& Context)
{
    if(!Owner.bQA)return;
    auto Plan=Data();
    TArray<TSharedPtr<FJsonValue>> Actions;
    auto Add=[&](FString Op)
    {
        auto Cmd=Data();
        Cmd->SetStringField(TEXT("op"),Op);
        Actions.Add(MakeShared<FJsonValueObject>(Cmd));
        return Cmd;
    };
    auto Piece=[&](FVector Base,FVector Size,double Yaw=0.,FString Op=TEXT("box"))
    {
        auto Cmd=Add(Op);
        Cmd->SetObjectField(TEXT("baseCenterCm"),Vec(Base));
        Cmd->SetObjectField(TEXT("sizeCm"),Vec(Size));
        Cmd->SetObjectField(TEXT("rotationEulerDegrees"),Vec({0,0,Yaw}));
        return Cmd;
    };
    if(Owner.Suite==TEXT("Performance"))
    {
        auto E=Add(TEXT("height"));
        E->SetStringField(TEXT("id"),Owner.QABlock.ToString());E->SetNumberField(TEXT("heightCm"),175.);
    }
    else if(Owner.Suite==TEXT("Assistant") && Owner.Stage>=10)
    {
        auto* A=Owner.Selected();
        if(!A)return;
        const auto Pose=A->GetActorTransform();
        auto Depends=Data();
        Depends->SetStringField(A->Shape.Id.ToString(),FLLRecords::Fingerprint({A->Shape,Pose}));
        Plan->SetObjectField(TEXT("expectedVersions"),Depends);
        Plan->SetBoolField(TEXT("selectionBound"),true);
        auto Deck=[&](double X,double Y,double Z,double L,double W,double H=45.)
        {
            return Piece(Pose.GetLocation()+Pose.GetRotation().RotateVector({X,Y,Z}),{L,W,H},Pose.Rotator().Yaw);
        };
        for(int I=1;I<=3;++I)Deck(50.+I*520.,0.,135.,400.,360.,45.+I*25.);
        Deck(1610.,-500.,210.,400.,640.);
        Deck(1610.,-1000.,210.,400.,360.)->SetStringField(TEXT("key"),TEXT("@far"));
        Deck(0.,-1000.,135.,500.,360.)->SetStringField(TEXT("key"),TEXT("@near"));
        auto Join=Add(TEXT("connect"));
        Join->SetStringField(TEXT("from"),TEXT("@far"));
        Join->SetStringField(TEXT("to"),TEXT("@near"));
        Join->SetNumberField(TEXT("segments"),2);
        Join->SetNumberField(TEXT("widthCm"),360.);
        Deck(0.,-520.,135.,500.,600.);
    }
    else
    {
        const bool bEight=Owner.Suite==TEXT("Assistant");
        const int N=bEight?5:Owner.Suite==TEXT("Journey")?3:4;
        const FVector Start=Owner.Spawn;
        Piece(Start,{540.,360.,180.});
        Plan->SetBoolField(TEXT("startOnFirst"),true);
        for(int I=1;I<=N;++I)Piece(Start+FVector(70.+540.*I,0,0),{400.,360.,180.});
        if(bEight)
        {
            Piece(Start+FVector(1485,-360,0),{360,2970,180},-90.,TEXT("ramp"));
            Piece(Start+FVector(2870.,0.,180.),{35.,360.,340.},0.,TEXT("door"));
        }
    }
    Plan->SetArrayField(TEXT("edits"),Actions);
    Preview(Owner,Context,Plan,TEXT("固定测试提案 · 验证预览和手动修改"));
}
