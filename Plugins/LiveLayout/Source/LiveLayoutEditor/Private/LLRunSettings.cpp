#include "LLUI.h"
#include "LLRecords.h"
#include "JsonObjectConverter.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/Controller.h"
#include "Misc/ConfigCacheIni.h"
#include "Misc/PackageName.h"
#include "PropertyCustomizationHelpers.h"

namespace
{
    constexpr auto SectionLL=TEXT("LiveLayout.Runner");

    template<class T>
    bool ReadLLSetting(const TCHAR* Key,T& Result)
    {
        FString Json;
        T Loaded;
        if (!GConfig->GetString(SectionLL,Key,Json,GEditorPerProjectIni) || Json.Len()>16384 ||
            !FJsonObjectConverter::JsonObjectStringToUStruct(Json,&Loaded)) return false;
        Loaded.Sanitize();
        Result=Loaded;
        return true;
    }

    template<class T>
    void StoreLLSetting(const TCHAR* Key,const T& Value)
    {
        FString Json;
        if (FJsonObjectConverter::UStructToJsonObjectString(Value,Json,0,0,0,nullptr,false))
            GConfig->SetString(SectionLL,Key,*Json,GEditorPerProjectIni);
    }
}

void FLLSession::LoadUserSettings()
{
    RunConfig=FLLProfile();
    Lens=FLLCamera();
    RunnerClass.Reset();
    if (bQA && Suite!=TEXT("Prefs")) return;
    if (!ReadLLSetting(TEXT("Preference"),RunConfig))
    {
        GConfig->GetBool(TEXT("LiveLayout"),TEXT("Sprint"),RunConfig.bSprint,GEditorPerProjectIni);
        GConfig->GetBool(TEXT("LiveLayout"),TEXT("Jump"),RunConfig.bJump,GEditorPerProjectIni);
        GConfig->GetBool(TEXT("LiveLayout"),TEXT("Climb"),RunConfig.bClimb,GEditorPerProjectIni);
    }
    ReadLLSetting(TEXT("Lens"),Lens);
    FString ClassPath;
    if (GConfig->GetString(SectionLL,TEXT("Adapter"),ClassPath,GEditorPerProjectIni) && !ClassPath.IsEmpty())
        RunnerClass=FSoftClassPath(ClassPath);
}

FLLProfile FLLSession::EffectiveRun() const
{
    return Walker.IsValid()?Walker->ActiveProfile():RunConfig.Effective();
}

void FLLSession::ApplySettings(bool bCamera)
{
    RunConfig.Sanitize();
    Lens.Sanitize();
    if (Walker.IsValid())
    {
        if (bCamera) Walker->ConfigureCamera(Lens);
        else Walker->ConfigureRun(RunConfig);
        if (!bCamera && Walker->IsConfigPending()) Report(TEXT("落稳后生效，当前动作可完成或松手"));
    }
    if (!bLocalRun && (!bQA || Suite==TEXT("Profile") || Suite==TEXT("Prefs")))
    {
        if (bCamera) StoreLLSetting(TEXT("Lens"),Lens);
        else StoreLLSetting(TEXT("Preference"),RunConfig);
    }
}

/** 只有主动另存为项目才写入项目设置，平时只保存个人偏好。 */
void FLLSession::SavePreset(bool bLoad,bool bProject)
{
    const FString Path=FPaths::ProjectConfigDir()/TEXT("LiveLayout/Runner.json");
    if (bLoad)
    {
        FLLProfile Loaded;
        if (bProject)
        {
            auto File=FLLRecords::Read(Path);
            if (!File || !FJsonObjectConverter::JsonObjectToUStruct(File.ToSharedRef(),&Loaded))
            {Report(TEXT("项目没有可用的跑图预设"));return;}
        }
        else if (!ReadLLSetting(TEXT("SavedPreset"),Loaded))
        {Report(TEXT("请先保存个人预设"));return;}
        RunConfig=Loaded;
        ApplySettings();
        Report(bProject?TEXT("已加载项目预设"):TEXT("已加载个人预设"));
    }
    else if (bProject)
    {
        auto Data=MakeShared<FJsonObject>();
        const bool Ok=FJsonObjectConverter::UStructToJsonObject(FLLProfile::StaticStruct(),&RunConfig,Data) &&
            FLLRecords::Write(Path,Data);
        Report(Ok?TEXT("已写入 Config/LiveLayout/Runner.json"):TEXT("项目预设不可写"));
    }
    else
    {
        StoreLLSetting(TEXT("SavedPreset"),RunConfig);
        GConfig->Flush(false,GEditorPerProjectIni);
        Report(TEXT("已保存个人预设"));
    }
}

void FLLSession::FlipCamera(bool bShoulder)
{
    if (Walker.IsValid() && !Walker->HasALS())
    {Report(TEXT("轻量角色仅支持第一人称"));return;}
    if (bShoulder) {Lens.bFirst=false;Lens.bLeft=!Lens.bLeft;}
    else Lens.bFirst=!Lens.bFirst;
    ApplySettings(true);
}

void FLLSession::MarkStart()
{
    if (!Walker.IsValid() || !Current() || Walker->IsTraversalBusy()) {Report(TEXT("请在角色落地后标记起点"));return;}
    FHitResult Floor;
    const auto Position=Walker->GetActorLocation();
    FCollisionQueryParams Query(SCENE_QUERY_STAT(LLMarker),false,Walker.Get());
    if (!Current()->LineTraceSingleByChannel(Floor,Position,Position-FVector(0,0,140),ECC_Pawn,Query) ||
        !Walker->GetCharacterMovement()->IsWalkable(Floor) ||
        Current()->OverlapBlockingTestByChannel(Floor.ImpactPoint+FVector(0,0,94),FQuat::Identity,ECC_Pawn,
            FCollisionShape::MakeCapsule(34,88),Query))
    {Report(TEXT("该处不能站立，请换个位置"));return;}
    bSpawnMarked=true;
    Spawn=Floor.ImpactPoint;
    SpawnLook=bField?SavedLook:Walker->GetController()->GetControlRotation();
    AnchorStart(Floor.GetActor());
    Report(TEXT("已标记当前位置与朝向，按 T 重试"));
}

FString FLLSession::ModeSummary() const
{
    const auto A=EffectiveRun();
    const FString Who=Walker.IsValid()?Walker->RunnerLabel(): !RunnerClass.IsNull()?RunnerClass.GetAssetName():
        (FPackageName::DoesPackageExist(TEXT("/LiveLayout/ALS4/CharacterAssets/MannequinSkeleton/Meshes/AnimMan")) ||
         FPackageName::DoesPackageExist(TEXT("/Game/AdvancedLocomotionV4/CharacterAssets/MannequinSkeleton/Meshes/AnimMan")))?
        TEXT("ALS 4 · 待试跑加载"):TEXT("轻量角色 · 未配置 ALS 4");
    const bool Queued=Walker.IsValid() && Walker->IsConfigPending();
    const auto Opt=Walker.IsValid()?Walker->ActiveCamera():Lens;
    return FString::Printf(TEXT("%s\n选择  %s   %s\n生效  %s  %s  %s\n%s  /  %s"),*Who,*FLLProfile::Title(RunConfig.PresetIndex()),
        Queued?TEXT("待落地"):TEXT(""),A.bJump?TEXT("跳跃"):TEXT("禁跳"),A.bWall?TEXT("翻越"):TEXT("禁翻"),A.bHang?TEXT("挂边"):TEXT("禁挂"),
        Opt.bFirst?TEXT("第一人称"):Opt.bLeft?TEXT("左肩"):TEXT("右肩"),*A.Version());
}

TSharedRef<SWidget> FLLSession::RunTools()
{
    using namespace LLUI;
    auto List=SNew(SVerticalBox);
    auto Add=[&List](FLLWidget Widget,int Gap=2){ List->AddSlot().AutoHeight().Padding(0,Gap,0,0)[Widget]; };
    auto Toggle=[this](FString TitleText,int Index)
    {
        const auto Available=[this,Index]
        {
            auto Trial=RunConfig;
            Trial.Flag(Index)=true;
            return bool(Trial.Effective().Flag(Index));
        };
        const TCHAR* Info=Index==0?TEXT("先开启跑步，试跑时按住 Shift 冲刺"):
            Index==8?TEXT("需要攀爬和悬挂，在空中接近边缘时按住 W"):
            Index==9?TEXT("需要攀爬，并开启地面翻越或空中抓边"):
            Index==11 || Index==12?TEXT("需要横移，沿边缘按住 A 或 D 转角"):
            Index==10 || Index==13?TEXT("需要悬挂。A / D 横移，W 或空格翻上，S 松手"):
            Index==7?TEXT("先开启攀爬，朝可翻越的墙面持续移动"):TEXT("点按开启或关闭，运动中修改会延后到安全状态");
        // 保留用户选择，主项关掉时弱化依赖项，不再把未生效的能力显示为开启。
        return SNew(SBox).ToolTipText(FText::FromString(Info)).IsEnabled_Lambda(Available)
            [LLUI::Button(TitleText,[this,Index]{SetMode(Index);},LLUI::Flag,[this,Index,Available]{return Available() && RunConfig.Flag(Index);})];
    };
    auto Param=[this,&Add](const TCHAR* LabelText,float FLLProfile::* Member,double Low,double High)
    {
        Add(NumberControl(LabelText,[this,Member]{return RunConfig.*Member;},
            [this,Member](double N){RunConfig.*Member=float(N);ApplySettings();},Low,High),5);
    };
    Add(Section(TEXT("跑图设置"),TEXT("RUN")),0);
    Add(Note(Hint([this]{return ModeSummary();},Ink)),10);
    Add(Label(TEXT("黄色开启    灰色需先开启主项"),9,Muted,false),7);
    Add(Pair(Toggle(TEXT("步行 Alt"),3),Toggle(TEXT("跑步"),4)));
    Add(Pair(Toggle(TEXT("冲刺"),0),Toggle(TEXT("跳跃"),1)));
    Add(Pair(Toggle(TEXT("蹲伏 H"),5),Toggle(TEXT("翻滚 G"),6)));
    Add(Section(TEXT("攀爬"),TEXT("CLIMB")),16);
    Add(Toggle(TEXT("允许攀爬"),2),7);
    Add(Pair(Toggle(TEXT("地面翻越"),7),Toggle(TEXT("空中抓边"),8)));
    Add(Pair(Toggle(TEXT("悬挂"),9),Toggle(TEXT("横移"),10)));
    Add(Pair(Toggle(TEXT("内角"),11),Toggle(TEXT("外角"),12)));
    Add(Toggle(TEXT("挂边翻上"),13));
    Add(Section(TEXT("相机"),TEXT("VIEW")),16);
    Add(Pair(Button(TEXT("第一人称"),[this]{FlipCamera(false);},White,[this]{return Lens.bFirst;}),
        Button(TEXT("左肩 B"),[this]{FlipCamera(true);},White,[this]{return Lens.bLeft && !Lens.bFirst;})),7);
    Add(NumberControl(TEXT("距离 cm"),[this]{return Lens.Distance;},[this](double N){Lens.Distance=N;ApplySettings(true);},90,750));
    Add(NumberControl(TEXT("视野角 °"),[this]{return Lens.Fov;},[this](double N){Lens.Fov=N;ApplySettings(true);},55,110));
    if (bField)
    {
        Add(Pair(Button(TEXT("标记起点"),[this]{MarkStart();}),Button(TEXT("重跑本段"),[this]{RestartRun();})),8);
        Add(Button(TEXT("只调整本局"),[this]{bLocalRun=!bLocalRun;},White,[this]{return bLocalRun;}));
    }
    Add(Section(TEXT("路线复测"),TEXT("ROUTE")),16);
    Add(Button(TEXT("选中件设为落点"),[this]
    {
        RunReport.Target=Selected()?Chosen:FGuid();
        Report(Selected()?TEXT("已绑定落点，重跑将记录是否到达"):TEXT("已清除指定落点"));
    },Dark),6);
    Add(Dynamic([this]{return RunReport.Target.IsValid()?TEXT("落点  ")+RunReport.Target.ToString().Left(8):FString(TEXT("未指定落点"));},9,Muted));
    Add(Pair(Button(TEXT("步行预检"),[this]{CheckToSelection(false);}),Button(TEXT("跳跃预检"),[this]{CheckToSelection(true);})));
    Add(Dynamic([this]{return RunReport.LastMessage;},9,Muted));
    Add(Section(TEXT("保存与恢复"),TEXT("PRESET")),16);
    Add(Pair(Button(TEXT("个人保存"),[this]{SavePreset(false);}),Button(TEXT("读取个人"),[this]{SavePreset(true);})),7);
    Add(Pair(Button(TEXT("存为项目"),[this]{SavePreset(false,true);}),Button(TEXT("读取项目"),[this]{SavePreset(true,true);})));
    Add(Button(TEXT("恢复默认能力与视角"),[this]{Preset(3);Lens=FLLCamera();ApplySettings(true);}));
    Add(Section(TEXT("运动参数"),TEXT("CM / S")),16);
    Param(TEXT("步速"),&FLLProfile::WalkSpeed,40,260);
    Param(TEXT("跑速"),&FLLProfile::RunSpeed,40,900);
    Param(TEXT("冲刺速度"),&FLLProfile::SprintSpeed,40,1500);
    Param(TEXT("起跳速度"),&FLLProfile::JumpSpeed,150,1200);
    Param(TEXT("重力倍率"),&FLLProfile::GravityScale,.3,3.);
    Param(TEXT("抓取高度"),&FLLProfile::Reach,80,250);
    Param(TEXT("横移速度"),&FLLProfile::ShimmySpeed,40,250);
    if (!bField)
    {
        Add(Section(TEXT("宿主角色"),TEXT("ADAPTER")),16);
        Add(Label(TEXT("可选 LLPlayCharacter 派生类"),9,Muted,false),6);
        Add(SNew(SClassPropertyEntryBox).MetaClass(ALLPlayCharacter::StaticClass()).AllowNone(true)
            .SelectedClass_Lambda([this]()->const UClass* {return RunnerClass.IsNull()?ALLPlayCharacter::StaticClass():RunnerClass.ResolveClass();})
            .OnSetClass_Lambda([this](const UClass* Picked)
            {
                RunnerClass=Picked && Picked!=ALLPlayCharacter::StaticClass()?FSoftClassPath(Picked):FSoftClassPath();
                GConfig->SetString(SectionLL,TEXT("Adapter"),*RunnerClass.ToString(),GEditorPerProjectIni);
            }));
    }
    return List;
}

void FLLSession::CheckToSelection(bool bJump)
{
    auto* Dest=FLLCommands::Find(Current(),RunReport.Target.IsValid()?RunReport.Target:Chosen);
    if (!Dest) {Report(TEXT("请先选择落点平台"));return;}
    const auto To=Dest->GetActorTransform().TransformPosition(FVector(FBox2D(Dest->Shape.Points).GetCenter(),Dest->Shape.Height));
    auto R=FLLRunReport::Check(Current(),EffectiveRun(),Spawn,To,bJump?TEXT("jump"):TEXT("walk"),Walker.Get());
    Report(R->GetStringField(TEXT("reason")));
}
