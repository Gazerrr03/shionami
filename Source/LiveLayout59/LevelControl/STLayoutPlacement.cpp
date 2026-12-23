#include "LevelControl/STLayoutPlacement.h"

#include "CollisionQueryParams.h"
#include "Components/StaticMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Engine/OverlapResult.h"
#include "HAL/FileManager.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonSerializer.h"
#include <filesystem>
#if PLATFORM_WINDOWS
#include "Misc/ScopeExit.h"
#include <fcntl.h>
#include <io.h>
#include <share.h>
#include <sys/locking.h>
#include <sys/stat.h>
#endif

#define LOCTEXT_NAMESPACE "STLayoutPlacement"

namespace
{
TSharedPtr<FJsonObject> ReadObject(const FString& Path)
{
    FString Content;
    TSharedPtr<FJsonObject> Object;
    if (FFileHelper::LoadFileToString(Content, *Path))
        FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Content), Object);
    return Object;
}

bool SaveObject(const FString& Path, const TSharedRef<FJsonObject>& Object)
{
    FString Content;
    FJsonSerializer::Serialize(Object, TJsonWriterFactory<>::Create(&Content));
    const FString Temporary = Path + TEXT(".") + FGuid::NewGuid().ToString(EGuidFormats::Digits) + TEXT(".tmp");
    std::error_code Error;
    if (FFileHelper::SaveStringToFile(Content, *Temporary, FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM))
    {
        std::filesystem::rename(*Temporary, *Path, Error);
        if (!Error) return true;
    }
    IFileManager::Get().Delete(*Temporary, false, false, true);
    return false;
}

bool ReadXY(const FJsonObject& Object, const TCHAR* Name, FVector2D& Point)
{
    const TArray<TSharedPtr<FJsonValue>>* Array;
    return Object.TryGetArrayField(Name, Array) && Array->Num() >= 2
        && (*Array)[0]->TryGetNumber(Point.X) && (*Array)[1]->TryGetNumber(Point.Y)
        && FMath::IsFinite(Point.X) && FMath::IsFinite(Point.Y);
}

bool ReadVector(const FJsonObject& Object, const TCHAR* Name, FVector& Value)
{
    const TSharedPtr<FJsonObject>* Field;
    return Object.TryGetObjectField(Name, Field) && (*Field)->TryGetNumberField(TEXT("x"), Value.X)
        && (*Field)->TryGetNumberField(TEXT("y"), Value.Y) && (*Field)->TryGetNumberField(TEXT("z"), Value.Z);
}

TArray<TSharedPtr<FJsonValue>> WriteXY(const FVector2D& Point)
{
    return {MakeShared<FJsonValueNumber>(Point.X), MakeShared<FJsonValueNumber>(Point.Y)};
}

TSharedRef<FJsonObject> AtPosition(const FJsonObject& Definition, const FVector2D& XY)
{
    TSharedRef<FJsonObject> Copy = MakeShared<FJsonObject>();
    Copy->Values = Definition.Values;
    double Z = 0;
    const TArray<TSharedPtr<FJsonValue>>* Old;
    if (Definition.TryGetArrayField(TEXT("positionCm"), Old) && Old->Num() == 3) (*Old)[2]->TryGetNumber(Z);
    TArray<TSharedPtr<FJsonValue>> Position = WriteXY(XY);
    Position.Add(MakeShared<FJsonValueNumber>(Z));
    Copy->SetArrayField(TEXT("positionCm"), Position);
    return Copy;
}
}

void FSTLayoutPlacement::Refresh(const TArray<UStaticMeshComponent*>& Meshes)
{
    if (Directory.IsEmpty()) return;
    IFileManager& Files = IFileManager::Get();
    const FDateTime SceneTime = Files.GetTimeStamp(*(Directory / TEXT("scene.json")));
    const FDateTime CommandTime = Files.GetTimeStamp(*(Directory / TEXT("command.json")));
    const FDateTime ReceiptTime = Files.GetTimeStamp(*(Directory / TEXT("receipt.json")));
    const FDateTime MovesTime = Files.GetTimeStamp(*(Directory / TEXT("placement-edits.json")));
    if (SceneTime == SceneStamp && CommandTime == CommandStamp && ReceiptTime == ReceiptStamp
        && MovesTime == MovesStamp && Meshes.Num() == BoundMeshes.Num())
    {
        int32 Index = 0;
        while (Index < Meshes.Num() && BoundMeshes[Index].Get() == Meshes[Index]) ++Index;
        if (Index == Meshes.Num()) return;
    }
    Ids.Reset();
    Groups.Reset();
    BoundMeshes.Reset();
    if (Meshes.IsEmpty()) return;
    const TSharedPtr<FJsonObject> Source = ReadObject(Directory / TEXT("scene.json"));
    TSharedPtr<FJsonObject> Receipt = ReadObject(Directory / TEXT("receipt.json"));
    const TSharedPtr<FJsonObject> Command = ReadObject(Directory / TEXT("command.json"));
    bool bPreview = false;
    FString RequestId, CommandId;
    if (!Source || !Receipt || !Command || !Receipt->TryGetStringField(TEXT("requestId"), RequestId)
        || !Command->TryGetStringField(TEXT("requestId"), CommandId) || RequestId != CommandId
        || !Receipt->TryGetBoolField(TEXT("preview"), bPreview)) return;
    if (bPreview)
    {
        Receipt = ReadObject(Directory / TEXT("solid-receipt.json"));
        if (!Receipt) Receipt = ReadObject(Directory / TEXT("material-source.json"));
    }
    const TArray<TSharedPtr<FJsonValue>>* Parts;
    const TArray<TSharedPtr<FJsonValue>>* Definitions;
    if (!Receipt || !Receipt->TryGetArrayField(TEXT("parts"), Parts) || Parts->Num() != Meshes.Num()
        || !Source->TryGetArrayField(TEXT("components"), Definitions)) return;

    const FString MovesPath = Directory / TEXT("placement-edits.json");
    const TSharedPtr<FJsonObject> Document = ReadObject(MovesPath);
    const TSharedPtr<FJsonObject>* Entries = nullptr;
    if (Files.FileExists(*MovesPath) && (!Document || !Document->TryGetObjectField(TEXT("moves"), Entries))) return;
    Moves = Entries ? *Entries : MakeShared<FJsonObject>();
    const TSharedPtr<FJsonObject>* Origins = nullptr;
    Receipt->TryGetObjectField(TEXT("placementOriginsCm"), Origins);
    const TSharedPtr<FJsonObject>* Dimensions = nullptr;
    Receipt->TryGetObjectField(TEXT("placementSizesCm"), Dimensions);
    const TSharedPtr<FJsonObject>* Resolved = nullptr;
    Source->TryGetObjectField(TEXT("layoutMoveResolved"), Resolved);
    TMap<FString, FGroup> Candidate;
    for (int32 Index = 0; Index < Definitions->Num(); ++Index)
    {
        const TSharedPtr<FJsonValue>& Entry = (*Definitions)[Index];
        const TSharedPtr<FJsonObject>* Item;
        FString Id;
        FVector2D Base = FVector2D::ZeroVector;
        if (!Entry->TryGetObject(Item) || !(*Item)->TryGetStringField(TEXT("id"), Id)) return;
        ReadXY(**Item, TEXT("positionCm"), Base);
        FVector2D Target = Base, From, To;
        const TSharedPtr<FJsonObject>* Edit;
        FString EditTime, ResolvedTime;
        if (Moves->TryGetObjectField(Id, Edit) && ReadXY(**Edit, TEXT("fromCm"), From) && ReadXY(**Edit, TEXT("toCm"), To))
        {
            (*Edit)->TryGetStringField(TEXT("editedAt"), EditTime);
            if (Resolved) (*Resolved)->TryGetStringField(Id, ResolvedTime);
            if ((EditTime.IsEmpty() || EditTime != ResolvedTime) && (Base.Equals(From) || Base.Equals(To))) Target = To;
        }
        FGroup& Group = Candidate.Add(Id, {Base, Target, {}, *Item});
        Group.SourceIndex = Index;
        (*Item)->TryGetNumberField(TEXT("yawDegrees"), Group.Yaw);
        if (!Dimensions || !ReadXY(**Dimensions, *Id, Group.Size))
        {
            ReadXY(**Item, TEXT("sizeCm"), Group.Size);
            (*Item)->TryGetNumberField(TEXT("lengthCm"), Group.Size.X);
            (*Item)->TryGetNumberField(TEXT("widthCm"), Group.Size.Y);
            FString Kind;
            (*Item)->TryGetStringField(TEXT("kind"), Kind);
            if (Kind != TEXT("floor") && Kind != TEXT("platform") && Kind != TEXT("ramp"))
                (*Item)->TryGetNumberField(TEXT("thicknessCm"), Group.Size.Y);
        }
    }

    // 必须同时匹配回执中的数量、顺序和空间变换，才允许修改网格。预览帧永远不参与绑定。
    for (int32 Index = 0; Index < Meshes.Num(); ++Index)
    {
        UStaticMeshComponent* Mesh = Meshes[Index];
        const TSharedPtr<FJsonObject>* Part;
        FString Id;
        FVector Position, Scale;
        FRotator Rotation;
        const TSharedPtr<FJsonObject>* RotationField;
        if (!IsValid(Mesh) || !(*Parts)[Index]->TryGetObject(Part) || !(*Part)->TryGetStringField(TEXT("id"), Id)
            || !ReadVector(**Part, TEXT("position"), Position) || !ReadVector(**Part, TEXT("scale"), Scale)
            || !(*Part)->TryGetObjectField(TEXT("rotation"), RotationField)
            || !(*RotationField)->TryGetNumberField(TEXT("pitch"), Rotation.Pitch)
            || !(*RotationField)->TryGetNumberField(TEXT("yaw"), Rotation.Yaw)
            || !(*RotationField)->TryGetNumberField(TEXT("roll"), Rotation.Roll)
            || !Mesh->GetComponentScale().Equals(Scale, 0.002)
            || !Mesh->GetComponentRotation().Equals(Rotation, 0.05)) return;
        FString Owner;
        const bool bHasOwner = (*Part)->TryGetStringField(TEXT("componentId"), Owner);
        if (bHasOwner) Id = Owner;
        FGroup* Group = Candidate.Find(Id);
        while (!bHasOwner && !Group && Id.Contains(TEXT("/")))
        {
            Id.LeftChopInline(Id.Len() - Id.Find(TEXT("/"), ESearchCase::CaseSensitive, ESearchDir::FromEnd));
            Group = Candidate.Find(Id);
        }
        if (!Group) return;
        const FVector Actual = Mesh->GetComponentLocation();
        FVector2D ReceiptOrigin = Group->Source;
        if (Origins) ReadXY(**Origins, *Id, ReceiptOrigin);
        const FVector2D Delta = Group->Current - ReceiptOrigin;
        const FVector Target = Position + FVector(Delta, 0);
        if (!Actual.Equals(Position, 0.25) && !Actual.Equals(Target, 0.25)) return;
        // 自动生成的道路分区仅在主平面修改，不能从关卡里拖动其不可见定位件。
        bool bStreetAnchor = false;
        if ((*Part)->TryGetBoolField(TEXT("streetAnchor"), bStreetAnchor) && bStreetAnchor) continue;
        Group->Pieces.Add({Mesh, Target});
    }

    Groups = MoveTemp(Candidate);
    for (const auto& Pair : Groups)
    {
        for (const FPiece& Piece : Pair.Value.Pieces)
        {
            UStaticMeshComponent* Mesh = Piece.Mesh.Get();
            Ids.Add(Mesh, Pair.Key);
            if (!Mesh->GetComponentLocation().Equals(Piece.ReceiptLocation, 0.01))
                Mesh->SetWorldLocation(Piece.ReceiptLocation, false, nullptr, ETeleportType::TeleportPhysics);
        }
    }
    for (UStaticMeshComponent* Mesh : Meshes) BoundMeshes.Add(Mesh);
    if (!bPreview && ReceiptTime != ReceiptStamp) SaveObject(Directory / TEXT("solid-receipt.json"), Receipt.ToSharedRef());
    SceneStamp = SceneTime;
    CommandStamp = CommandTime;
    ReceiptStamp = ReceiptTime;
    MovesStamp = MovesTime;
}

FString FSTLayoutPlacement::FindId(const UStaticMeshComponent* Mesh) const
{
    return Ids.FindRef(Mesh);
}

bool FSTLayoutPlacement::GetPosition(const FString& Id, FVector2D& Position) const
{
    const FGroup* Group = Groups.Find(Id);
    if (!Group || Group->Pieces.IsEmpty()) return false;
    Position = Group->Current;
    return true;
}

TSharedPtr<const FJsonObject> FSTLayoutPlacement::GetDefinition(const FString& Id, FVector2D& Size, double& Yaw) const
{
    const FGroup* Group = Groups.Find(Id);
    if (!Group) return nullptr;
    Size = Group->Size;
    Yaw = Group->Yaw;
    return Group->Definition;
}

bool FSTLayoutPlacement::Move(const FString& Id, const FVector2D& Position, FText& Message)
{
#if PLATFORM_WINDOWS
    // 与工作台 Python 写入端互斥。只尝试一次，避免在游戏线程等待蓝图回执。
    const FString LockPath = FPaths::ConvertRelativePathToFull(Directory / TEXT("layout-edit.lock"));
    int Descriptor = -1;
    if (_wsopen_s(&Descriptor, *LockPath, _O_BINARY | _O_CREAT | _O_RDWR | _O_NOINHERIT,
                  _SH_DENYNO, _S_IREAD | _S_IWRITE) != 0 || _locking(Descriptor, _LK_NBLCK, 1) != 0)
    {
        if (Descriptor >= 0) _close(Descriptor);
        Message = LOCTEXT("PlacementBusy", "正在提交场景，请稍候再移动");
        return false;
    }
    ON_SCOPE_EXIT { _locking(Descriptor, _LK_UNLCK, 1); _close(Descriptor); };
#endif
    FGroup* Group = Groups.Find(Id);
    IFileManager& Files = IFileManager::Get();
    const FString Path = Directory / TEXT("placement-edits.json");
    if (!Group || Group->Pieces.IsEmpty() || !Moves || FMath::Abs(Position.X) > 1000000 || FMath::Abs(Position.Y) > 1000000
        || Files.GetTimeStamp(*Path) != MovesStamp || Files.GetTimeStamp(*(Directory / TEXT("scene.json"))) != SceneStamp
        || Files.GetTimeStamp(*(Directory / TEXT("command.json"))) != CommandStamp
        || Files.GetTimeStamp(*(Directory / TEXT("receipt.json"))) != ReceiptStamp)
    {
        Message = LOCTEXT("PlacementChanged", "场景已更新或位置超限，请重新选择构件");
        return false;
    }
    const FVector Delta(Position - Group->Current, 0);
    if (Delta.IsNearlyZero()) return true;

    FComponentQueryParams Params(SCENE_QUERY_STAT(STLayoutPlacement));
    for (const FPiece& Piece : Group->Pieces)
    {
        if (!Piece.Mesh.IsValid())
        {
            Message = LOCTEXT("PlacementExpired", "构件已重建，请重新选择");
            return false;
        }
        Params.AddIgnoredComponent(Piece.Mesh.Get());
    }
    for (const FPiece& Piece : Group->Pieces)
    {
        UStaticMeshComponent* Mesh = Piece.Mesh.Get();
        if (!Mesh->IsQueryCollisionEnabled()) continue;
        TArray<FOverlapResult> Before, After;
        const FVector Start = Mesh->GetComponentLocation();
        const FQuat Rotation = Mesh->GetComponentQuat();
        Mesh->ComponentOverlapMulti(Before, Mesh->GetWorld(), Start, Rotation, ECC_WorldStatic, Params);
        Mesh->ComponentOverlapMulti(After, Mesh->GetWorld(), Start + Delta, Rotation, ECC_WorldStatic, Params);
        for (const FOverlapResult& Hit : After)
        {
            if (Hit.bBlockingHit && !Before.ContainsByPredicate([&Hit](const FOverlapResult& Old)
                { return Old.bBlockingHit && Old.GetComponent() == Hit.GetComponent(); }))
            {
                Message = LOCTEXT("PlacementBlocked", "新位置与场景发生碰撞，已保留原位置");
                return false;
            }
        }
    }

    const TSharedRef<FJsonObject> Edit = MakeShared<FJsonObject>();
    Edit->SetArrayField(TEXT("fromCm"), WriteXY(Group->Source));
    Edit->SetArrayField(TEXT("toCm"), WriteXY(Position));
    const FString EditedAt = FDateTime::UtcNow().ToIso8601();
    Edit->SetStringField(TEXT("editedAt"), EditedAt);
    const TSharedRef<FJsonObject> Updated = MakeShared<FJsonObject>();
    Updated->Values = Moves->Values;
    Updated->SetObjectField(Id, Edit);
    const TSharedRef<FJsonObject> Document = MakeShared<FJsonObject>();
    Document->SetNumberField(TEXT("version"), 1);
    Document->SetObjectField(TEXT("moves"), Updated);
    const TSharedRef<FJsonObject> Undo = MakeShared<FJsonObject>();
    Undo->SetStringField(TEXT("id"), Id);
    Undo->SetNumberField(TEXT("index"), Group->SourceIndex);
    Undo->SetStringField(TEXT("action"), TEXT("move"));
    Undo->SetStringField(TEXT("editedAt"), EditedAt);
    Undo->SetObjectField(TEXT("before"), AtPosition(*Group->Definition, Group->Current));
    Undo->SetObjectField(TEXT("after"), AtPosition(*Group->Definition, Position));
    Document->SetObjectField(TEXT("undo"), Undo);
    if (!SaveObject(Path, Document))
    {
        Message = LOCTEXT("PlacementSaveFailed", "无法保存构件移动，已保留原位置");
        return false;
    }
    Moves = Updated;
    MovesStamp = Files.GetTimeStamp(*Path);
    Group->Current = Position;
    for (FPiece& Piece : Group->Pieces)
    {
        Piece.ReceiptLocation += Delta;
        Piece.Mesh->SetWorldLocation(Piece.ReceiptLocation, false, nullptr, ETeleportType::TeleportPhysics);
    }
    Message = LOCTEXT("PlacementSaved", "构件位置已同步，供下一轮规划读取");
    return true;
}

FSTLayoutEditClient::~FSTLayoutEditClient()
{
    if (Process.IsValid()) FPlatformProcess::CloseProc(Process);
}

bool FSTLayoutEditClient::Start(const TSharedRef<FJsonObject>& Request, FText& Message)
{
    if (IsPending() || Directory.IsEmpty()) return false;
    // UE 5.9 把预置解释器放入 Python 版本子目录。保留旧路径以便对照测试。
    const FString PythonRoot = FPaths::ConvertRelativePathToFull(FPaths::EngineDir() / TEXT("Binaries/ThirdParty/Python3"));
    FString Python = PythonRoot / TEXT("3.13/Win64/python.exe");
    if (!FPaths::FileExists(Python)) Python = PythonRoot / TEXT("Win64/python.exe");
    const FString Script = FPaths::ConvertRelativePathToFull(FPaths::ProjectDir() / TEXT("Scripts/LevelControl/layout_edit.py"));
    const TSharedPtr<FJsonObject> Receipt = ReadObject(Directory / TEXT("receipt.json"));
    FString ReceiptId;
    if (!Receipt || !Receipt->TryGetStringField(TEXT("requestId"), ReceiptId))
    {
        Message = LOCTEXT("MissingReceipt", "蓝图尚未就绪，请先恢复已保存的场景");
        return false;
    }
    if (!FPaths::FileExists(Python) || !FPaths::FileExists(Script))
    {
        Message = LOCTEXT("MissingEditorWorker", "找不到 Layout 参数编译器");
        return false;
    }
    const FString Id = FGuid::NewGuid().ToString(EGuidFormats::Digits);
    const FString Scratch = FPaths::ConvertRelativePathToFull(Directory / TEXT("UIEdits"));
    IFileManager::Get().MakeDirectory(*Scratch, true);
    RequestPath = Scratch / (Id + TEXT("-request.json"));
    ResponsePath = Scratch / (Id + TEXT("-response.json"));
    Request->SetStringField(TEXT("receipt"), ReceiptId);
    Request->SetStringField(TEXT("requestId"), Id);
    Request->SetBoolField(TEXT("editor"), GIsEditor && FPaths::GetCleanFilename(Directory) == TEXT("NewMap"));
    if (!SaveObject(RequestPath, Request))
    {
        Message = LOCTEXT("EditorWorkerSaveFailed", "无法写入 Layout 编辑请求");
        return false;
    }
    const FString Args = FString::Printf(TEXT("-B \"%s\" \"%s\" \"%s\" \"%s\""), *Script,
        *FPaths::ConvertRelativePathToFull(Directory), *RequestPath, *ResponsePath);
    Process = FPlatformProcess::CreateProc(*Python, *Args, true, true, true, nullptr, 0, *Scratch, nullptr);
    if (!Process.IsValid()) IFileManager::Get().Delete(*RequestPath, false, false, true);
    Message = Process.IsValid() ? LOCTEXT("EditorWorkerRunning", "正在重建构件…") : LOCTEXT("EditorWorkerFailed", "无法启动 Layout 参数编译器");
    return Process.IsValid();
}

bool FSTLayoutEditClient::Poll(FText& Message, bool& bSucceeded, FString& Id)
{
    if (!IsPending() || FPlatformProcess::IsProcRunning(Process)) return false;
    FPlatformProcess::CloseProc(Process);
    Process.Reset();
    const TSharedPtr<FJsonObject> Response = ReadObject(ResponsePath);
    bSucceeded = Response && Response->TryGetBoolField(TEXT("ok"), bSucceeded) && bSucceeded;
    FString Error;
    if (Response)
    {
        Response->TryGetStringField(TEXT("id"), Id);
        Response->TryGetStringField(TEXT("message"), Error);
    }
    Message = bSucceeded ? LOCTEXT("EditorWorkerSaved", "构件已重建并保存")
        : Error.IsEmpty() ? LOCTEXT("EditorWorkerNoResult", "构件重建未返回结果") : FText::FromString(Error);
    IFileManager::Get().Delete(*RequestPath, false, false, true);
    IFileManager::Get().Delete(*ResponsePath, false, false, true);
    return true;
}

#undef LOCTEXT_NAMESPACE
