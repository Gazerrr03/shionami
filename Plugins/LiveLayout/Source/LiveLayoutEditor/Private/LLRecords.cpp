#include "LLRecords.h"
#include "JsonObjectConverter.h"
#include "Serialization/JsonSerializer.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Misc/Crc.h"
#include "Engine/World.h"
#include "Engine/Level.h"
#include "HAL/FileManager.h"

TSharedRef<FJsonObject> FLLRecords::Encode(const FLLItem& Item)
{
    auto Data=MakeShared<FJsonObject>();
    auto Shape=MakeShared<FJsonObject>();
    FJsonObjectConverter::UStructToJsonObject(FLLShape::StaticStruct(),&Item.Shape,Shape,0,0);
    Data->SetObjectField(TEXT("parameters"),Shape);
    const auto Position=Item.Pose.GetLocation(), Scale=Item.Pose.GetScale3D();
    const FQuat Rotation=Item.Pose.GetRotation();
    TArray<TSharedPtr<FJsonValue>> T;
    for(double D:{Position.X,Position.Y,Position.Z,Rotation.X,Rotation.Y,Rotation.Z,Rotation.W,Scale.X,Scale.Y,Scale.Z})
        T.Add(MakeShared<FJsonValueNumber>(D));
    Data->SetArrayField(TEXT("transform"),T);
    return Data;
}

bool FLLRecords::Decode(const TSharedPtr<FJsonObject>& Object,FLLItem& Item)
{
    if (!Object) return false;
    const TSharedPtr<FJsonObject>* Shape=nullptr;
    const TArray<TSharedPtr<FJsonValue>>* T=nullptr;
    if(!Object->TryGetObjectField(TEXT("parameters"),Shape) || !Object->TryGetArrayField(TEXT("transform"),T) || T->Num()!=10) return false;
    double V[10];
    for(int I=0;I<10;++I)
        if(!(*T)[I]->TryGetNumber(V[I])||!FMath::IsFinite(V[I]))return false;
    FQuat R(V[3],V[4],V[5],V[6]);
    if (!R.IsNormalized()) return false;
    R.Normalize();
    FLLItem Temp;
    Temp.Pose=FTransform(R,FVector(V[0],V[1],V[2]),FVector(V[7],V[8],V[9]));
    if(!Temp.Pose.IsValid() || Temp.Pose.GetScale3D().GetAbsMin()<.001 ||
        !FJsonObjectConverter::JsonObjectToUStruct(Shape->ToSharedRef(),FLLShape::StaticStruct(),&Temp.Shape,0,0))return false;
    FString Why;
    if(!Temp.Shape.Id.IsValid() || !ALLBlock::Validate(Temp.Shape,Why))return false;
    Item=MoveTemp(Temp);
    return true;
}

FString FLLRecords::EncodeText(const TSharedRef<FJsonObject>& Object)
{
    FString Text;
    auto Writer=TJsonWriterFactory<TCHAR,TCondensedJsonPrintPolicy<TCHAR>>::Create(&Text);
    FJsonSerializer::Serialize(Object,Writer);
    return Text;
}

TSharedPtr<FJsonObject> FLLRecords::Read(const FString& Path)
{
    TSharedPtr<FJsonObject> Result;
    FString Raw;
    const int64 Bytes=IFileManager::Get().FileSize(*Path);
    if (Bytes<2 || Bytes>128*1024*1024 || !FFileHelper::LoadFileToString(Raw,*Path))return nullptr;
    if(!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Raw),Result))return nullptr;
    return Result;
}

bool FLLRecords::Write(const FString& Path,const TSharedRef<FJsonObject>& Data)
{
    auto& Files=IFileManager::Get();
    const FString Dir=FPaths::GetPath(Path);
    if (!Files.DirectoryExists(*Dir) && !Files.MakeDirectory(*Dir,true)) return false;
    const FString Temp=Path+TEXT(".tmp-")+FGuid::NewGuid().ToString();
    if (!FFileHelper::SaveStringToFile(EncodeText(Data),*Temp,FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM)) return false;
    return Files.Move(*Path,*Temp,true,false,false,true);
}

FString FLLRecords::Identity(UWorld* W)
{
    if(!W || !W->GetCurrentLevel())return FString();
    return FPaths::ConvertRelativePathToFull(FPaths::GetProjectFilePath())+TEXT("|")+W->GetOutermost()->GetName()+
        TEXT("|")+W->GetCurrentLevel()->GetOutermost()->GetName();
}

FString FLLRecords::Directory(UWorld* W)
{
    const FString Folder=FPaths::MakeValidFileName(W?W->GetName():TEXT("Editor")).Left(36)+
        FString::Printf(TEXT("-%08x"),FCrc::StrCrc32(*Identity(W)));
    FString TestId;
    FGuid TestGuid;
    if(FApp::IsUnattended() && FParse::Param(FCommandLine::Get(),TEXT("RenderOffscreen")) &&
       FParse::Value(FCommandLine::Get(),TEXT("LLQuickJob="),TestId) &&
       FGuid::ParseExact(TestId,EGuidFormats::Digits,TestGuid))
        return FPaths::ProjectSavedDir()/TEXT("Temp/LiveLayoutQuick")/TestGuid.ToString()/TEXT("State")/Folder;
    if (FApp::IsUnattended() && FParse::Param(FCommandLine::Get(),TEXT("LLStudioQA")) &&
        FParse::Value(FCommandLine::Get(),TEXT("LLRunToken="),TestId) && FGuid::Parse(TestId,TestGuid))
        return FPaths::ProjectSavedDir()/TEXT("LiveLayout/Plugin")/Folder/TestGuid.ToString();
    return FPaths::ProjectSavedDir()/TEXT("LiveLayout/Plugin")/Folder;
}

FString FLLRecords::Fingerprint(const FLLItem& Item)
{
    return FString::Printf(TEXT("%08x"),FCrc::StrCrc32(*EncodeText(Encode(Item))));
}

FString FLLRecords::SceneVersion(const FLLState& State)
{
    TArray<FGuid> Keys; State.GetKeys(Keys); Keys.Sort();
    uint32 Value=0;
    for (const auto Key:Keys) Value=FCrc::StrCrc32(*Fingerprint(State[Key]),Value);
    return FString::Printf(TEXT("%d-%08x"),State.Num(),Value);
}

void FLLRecords::Append(UWorld* W,const FString& Event,const FString& Description)
{
    if (!W) return;
    const FString Dir=Directory(W);
    IFileManager::Get().MakeDirectory(*Dir,true);
    auto Object=MakeShared<FJsonObject>();
    Object->SetStringField(TEXT("time"),FDateTime::UtcNow().ToIso8601());
    Object->SetStringField(TEXT("event"),Event);
    Object->SetStringField(TEXT("detail"),Description.Left(1600));
    FFileHelper::SaveStringToFile(EncodeText(Object)+LINE_TERMINATOR,*(Dir/FString::Printf(TEXT("events-%u.jsonl"),FPlatformProcess::GetCurrentProcessId())),
        FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM,&IFileManager::Get(),FILEWRITE_Append);
}
