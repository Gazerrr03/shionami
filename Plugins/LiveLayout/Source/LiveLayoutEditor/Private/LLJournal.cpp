#include "LLJournal.h"
#include "Engine/World.h"
#include "HAL/FileManager.h"
#include "HAL/PlatformProcess.h"
#include "Misc/Paths.h"

void FLLJournal::Link(const TArray<FGuid>& Ids)
{
    if(Ids.IsEmpty()) return;
    TSet<FGuid> Merge;
    for (auto Id:Ids) if(const FGuid* Parent=Membership.Find(Id)) Merge.Add(*Parent);
    const FGuid GroupId=Merge.Num()?*Merge.CreateConstIterator():FGuid::NewGuid();
    for(auto& Pair:Membership) if(Merge.Contains(Pair.Value))Pair.Value=GroupId;
    for(auto Id:Ids)Membership.Add(Id,GroupId);
}

bool FLLJournal::Resolve()
{
    if (!File.IsEmpty())
    {
        auto Data=MakeShared<FJsonObject>();
        Data->SetBoolField(TEXT("resolved"),true);
        Data->SetStringField(TEXT("closedAt"),FDateTime::UtcNow().ToIso8601());
        if (!FLLRecords::Write(File,Data)) return false;
    }
    *this=FLLJournal();
    return true;
}

bool FLLJournal::Save(UWorld* World,const FLLState& Base,const FLLState& Live)
{
    if(!World) return false;
    const auto Keys=FLLCommands::Changes(Base,Live);
    if(Keys.IsEmpty()) return Resolve();
    if(File.IsEmpty())
        File=FLLRecords::Directory(World)/TEXT("Sessions")/FGuid::NewGuid().ToString()/TEXT("play.json");
    auto Root=MakeShared<FJsonObject>();
    Root->SetStringField(TEXT("identity"),FLLRecords::Identity(World));
    // 旧版遇到独立草案的版本号会跳过，不能把草案恢复到编辑地图。
    Root->SetNumberField(TEXT("schema"),Draft.IsSet()?2:1);
    if(Draft)
    {
        TArray<TSharedPtr<FJsonValue>> Blocks;
        for(auto& Pair:Draft.GetValue())Blocks.Add(MakeShared<FJsonValueObject>(FLLRecords::Encode(Pair.Value)));
        Root->SetArrayField(TEXT("draft"),MoveTemp(Blocks));
        Root->SetStringField(TEXT("spawn"),DraftSpawn.ToString());
        Root->SetStringField(TEXT("look"),DraftLook.ToString());
        Root->SetBoolField(TEXT("marked"),bDraftMarked);
        if(DraftNotes && !DraftNotes->Values.IsEmpty())Root->SetObjectField(TEXT("draftNotes"),DraftNotes);
    }
    Root->SetNumberField(TEXT("pid"),FPlatformProcess::GetCurrentProcessId());
    Root->SetNumberField(TEXT("revision"),++Revision);
    Root->SetBoolField(TEXT("resolved"),false);
    TArray<TSharedPtr<FJsonValue>> Rows;
    for(auto Key:Keys)
    {
        auto R=MakeShared<FJsonObject>();
        if (!Membership.Contains(Key)) Membership.Add(Key,Key);
        R->SetStringField(TEXT("group"),Membership[Key].ToString());
        if (const auto* A=Base.Find(Key)) R->SetObjectField(TEXT("before"),FLLRecords::Encode(*A));
        if (const auto* B=Live.Find(Key)) R->SetObjectField(TEXT("after"),FLLRecords::Encode(*B));
        Rows.Add(MakeShared<FJsonValueObject>(R));
    }
    Root->SetArrayField(TEXT("edits"),Rows);
    return FLLRecords::Write(File,Root);
}

bool FLLJournal::Restore(UWorld* World,FLLState& Base,FLLState& Live,FString& Issue)
{
    if(!World || !File.IsEmpty())return false;
    TArray<FString> Paths;
    auto& Files=IFileManager::Get();
    Files.FindFilesRecursive(Paths,*(FLLRecords::Directory(World)/TEXT("Sessions")),TEXT("play.json"),true,false);
    Paths.Sort([&](const FString& A,const FString& B){return Files.GetTimeStamp(*A)<Files.GetTimeStamp(*B);});
    for(const auto& Path:Paths)
    {
        auto Root=FLLRecords::Read(Path);
        FString Identity;
        int64 Rev=0;
        int32 Schema=0,Pid=0;
        bool Done=false;
        const TArray<TSharedPtr<FJsonValue>>* Changes=nullptr;
        if (!Root || !Root->TryGetBoolField(TEXT("resolved"),Done)) {Issue=TEXT("恢复文件无法解析，已保留原文件");continue;}
        if(Done || !Root->TryGetStringField(TEXT("identity"),Identity) || Identity!=FLLRecords::Identity(World))continue;
        if(!Root->TryGetNumberField(TEXT("schema"),Schema) || (Schema!=1 && Schema!=2) || !Root->TryGetNumberField(TEXT("pid"),Pid) ||
            !Root->TryGetNumberField(TEXT("revision"),Rev) || !Root->TryGetArrayField(TEXT("edits"),Changes) || Changes->IsEmpty()) continue;
        if(Pid>0 && uint32(Pid)!=FPlatformProcess::GetCurrentProcessId() && FPlatformProcess::IsApplicationRunning(uint32(Pid))) continue;
        FLLState Before,After;
        TMap<FGuid,FGuid> Groups;
        bool Valid=true;
        for(const auto& Val:*Changes)
        {
            const TSharedPtr<FJsonObject>* Data=nullptr;
            FString Name;
            FGuid GroupId,Key;
            if(!Val->TryGetObject(Data)|| !(*Data)->TryGetStringField(TEXT("group"),Name)||!FGuid::Parse(Name,GroupId)) {Valid=false;break;}
            for (const TCHAR* Field:{TEXT("before"),TEXT("after")})
            {
                const TSharedPtr<FJsonObject>* Obj=nullptr;
                if(!(*Data)->HasField(Field))continue;
                FLLItem Item;
                if(!(*Data)->TryGetObjectField(Field,Obj) || !FLLRecords::Decode(*Obj,Item) ||
                    (Key.IsValid() && Item.Shape.Id!=Key)){Valid=false;break;}
                Key=Item.Shape.Id;
                (FCString::Strcmp(Field,TEXT("before"))==0?Before:After).Add(Key,MoveTemp(Item));
            }
            if(!Valid||!Key.IsValid()||Groups.Contains(Key)){Valid=false;break;}
            Groups.Add(Key,GroupId);
        }
        if(!Valid || FLLCommands::Changes(Before,After).IsEmpty())
        { Issue=TEXT("未决操作参数损坏，未执行任何场景修改");continue; }
        if(Schema==2)
        {
            const TArray<TSharedPtr<FJsonValue>>* Blocks=nullptr;
            FLLState Scene;
            FString Start,Look;
            if(!Root->TryGetArrayField(TEXT("draft"),Blocks) || !Root->TryGetStringField(TEXT("spawn"),Start) ||
                !Root->TryGetStringField(TEXT("look"),Look) || !DraftSpawn.InitFromString(Start) || !DraftLook.InitFromString(Look) ||
                DraftSpawn.ContainsNaN() || DraftLook.ContainsNaN() || !Root->TryGetBoolField(TEXT("marked"),bDraftMarked))
            {Issue=TEXT("草案快照不完整，原文件保留");continue;}
            for(auto& V:*Blocks)
            {
                const TSharedPtr<FJsonObject>* Record=nullptr;
                FLLItem Item;
                if(!V->TryGetObject(Record) || !FLLRecords::Decode(*Record,Item) || Item.Shape.IsLandscape() || Scene.Contains(Item.Shape.Id))
                {Valid=false;break;}
                Scene.Add(Item.Shape.Id,MoveTemp(Item));
            }
            if(!Valid){Issue=TEXT("草案几何损坏，原文件保留");continue;}
            Draft=MoveTemp(Scene);
            const TSharedPtr<FJsonObject>* Notes=nullptr;
            DraftNotes.Reset();
            if(Root->TryGetObjectField(TEXT("draftNotes"),Notes) && Notes)DraftNotes=*Notes;
        }
        File=Path;
        Revision=Rev;
        Membership=MoveTemp(Groups);
        Base=MoveTemp(Before);
        Live=MoveTemp(After);
        Row=0;
        bRestored=true;
        return true;
    }
    return false;
}

TArray<FGuid> FLLJournal::Group(const FLLState& Base,const FLLState& Live) const
{
    auto Keys=FLLCommands::Changes(Base,Live);
    if(Keys.Num()==0) return Keys;
    Keys.Sort();
    FGuid Which=Keys[FMath::Clamp(Row,0,Keys.Num()-1)];
    const FGuid Tag=Membership.FindRef(Which);
    Keys.RemoveAll([&](FGuid Key){return Key!=Which && (!Tag.IsValid() || Membership.FindRef(Key)!=Tag);});
    return Keys;
}

/** 先说明现场到底改了什么。门洞开关与等点数的轮廓编辑无法单靠高度、点数、层数区分。 */
FString FLLJournal::DescribeChange(const FLLItem* Before,const FLLItem* After)
{
    if(!Before)return TEXT("新增白盒");
    if(!After)return TEXT("删除白盒");
    const auto& A=Before->Shape;
    const auto& B=After->Shape;
    TArray<FString> Parts;
    if(A.bDoor!=B.bDoor)Parts.Add(B.bDoor?TEXT("打开门洞"):TEXT("封闭门洞"));
    if(A.bRamp!=B.bRamp)Parts.Add(B.bRamp?TEXT("改为坡面"):TEXT("改为平顶"));
    auto Measure=[&](const TCHAR* Label,double From,double To)
    {
        if(!FMath::IsNearlyEqual(From,To,.0001))
            Parts.Add(FString::Printf(TEXT("%s %s → %s cm"),Label,*FString::SanitizeFloat(From,0),*FString::SanitizeFloat(To,0)));
    };
    Measure(TEXT("高度"),A.Height,B.Height);
    if(A.Points!=B.Points)
    {
        const int32 Size=Parts.Num();
        if(!A.Points.IsEmpty() && !B.Points.IsEmpty())
        {
            FBox2D Prev(ForceInit),Next(ForceInit);
            for(const auto& Pt:A.Points)Prev+=Pt;
            for(const auto& Pt:B.Points)Next+=Pt;
            Measure(TEXT("局部 X"),Prev.GetSize().X,Next.GetSize().X);
            Measure(TEXT("局部 Y"),Prev.GetSize().Y,Next.GetSize().Y);
        }
        if(Parts.Num()==Size || A.Points.Num()!=B.Points.Num())Parts.Add(TEXT("修改轮廓"));
    }
    if(A.Modifiers!=B.Modifiers)
    {
        if(B.Modifiers.Num()==A.Modifiers.Num()+1)
        {
            const auto Kind=B.Modifiers.Last().Kind;
            Parts.Add(Kind==ELLSolid::Remove?TEXT("实体挖空"):Kind==ELLSolid::Merge?TEXT("合并实体"):TEXT("保留交集"));
        }
        else Parts.Add(TEXT("调整实体运算"));
    }
    if(A.Cells!=B.Cells || A.Elevation!=B.Elevation)Parts.Add(TEXT("改动地形"));
    if(A.bProtected!=B.bProtected)Parts.Add(B.bProtected?TEXT("保护白盒"):TEXT("解除保护"));
    if(!Before->Pose.GetLocation().Equals(After->Pose.GetLocation(),.0001))Parts.Add(TEXT("移动"));
    if(!Before->Pose.GetRotation().Equals(After->Pose.GetRotation(),.0001))Parts.Add(TEXT("旋转"));
    if(!Before->Pose.GetScale3D().Equals(After->Pose.GetScale3D(),.0001))Parts.Add(TEXT("缩放"));
    return Parts.IsEmpty()?FString(TEXT("修改白盒参数")):FString::Join(Parts,TEXT("  ·  "));
}

FString FLLJournal::Describe(const FLLItem* Item)
{
    if (!Item) return TEXT("无");
    const auto P=Item->Pose.GetLocation();
    const auto& S=Item->Shape;
    // 只显示有内容的附加项，给大坐标和洞口类型留空间。
    FString Extra=S.bDoor?TEXT(" · 门洞"):S.bRamp?TEXT(" · 坡道"):S.Cells?TEXT(" · 地形"):TEXT("");
    if(!S.Modifiers.IsEmpty())Extra+=FString::Printf(TEXT(" · %d 次运算"),S.Modifiers.Num());
    return FString::Printf(TEXT("高 %s   位置 %.0f / %.0f / %.0f   朝向 %.0f°   %d 点%s"),
        *FString::SanitizeFloat(S.Height,0),P.X,P.Y,P.Z,Item->Pose.Rotator().Yaw,S.Points.Num(),*Extra);
}

// 三方合并只保留互不冲突的独立字段。几何整体处理，不能把同一组切割或连接的两端拆开套用。
bool FLLJournal::Plan(const TArray<FGuid>& Target,const FLLState& Base,const FLLState& Live,const FLLState& Now,
                      FLLState& Next,FString& Issue,bool bRebase)
{
    Next=Now;
    Issue.Reset();
    for (auto Key:Target)
    {
        const auto* A=Base.Find(Key);
        const auto* B=Live.Find(Key);
        const auto* C=Now.Find(Key);
        if ((B && C && B->Same(*C)) || (!B&&!C)) continue;
        if ((A&&C&&A->Same(*C)) || (!A&&!C))
        {
            if(B) Next.Add(Key,*B);
            else Next.Remove(Key);
            continue;
        }
        if (bRebase && A && B && C && Target.Num()==1 && !C->Shape.bProtected)
        {
            const bool Geom=B->Shape!=A->Shape, Pose=!A->Pose.Equals(B->Pose,.0001);
            if ((!Geom || C->Shape==A->Shape || C->Shape==B->Shape)
                && (!Pose || C->Pose.Equals(A->Pose,.0001) || C->Pose.Equals(B->Pose,.0001)))
            {
                if(Geom) Next[Key].Shape=B->Shape;
                if(Pose) Next[Key].Pose=B->Pose;
                continue;
            }
        }
        Issue=FString::Printf(TEXT("%s 已被其他操作改动，不能直接采纳。可保留编辑版或尝试合并独立改动。"),*Key.ToString().Left(6));
        return false;
    }
    return true;
}
