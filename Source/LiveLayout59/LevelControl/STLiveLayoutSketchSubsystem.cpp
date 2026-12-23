#include "LevelControl/STLiveLayoutSketchSubsystem.h"
#include "LevelControl/STLayoutPlacement.h"
#include "LevelControl/STLayoutProjectLibrary.h"

#include "Components/InputComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Input/DragAndDrop.h"
#include "Engine/GameViewportClient.h"
#include "Engine/Engine.h"
#include "Engine/StaticMeshActor.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "Framework/Application/SlateApplication.h"
#include "GameFramework/Character.h"
#include "GameFramework/PlayerController.h"
#include "HAL/FileManager.h"
#include "Misc/CommandLine.h"
#include "Misc/FileHelper.h"
#include "UObject/UnrealType.h"
#include "UObject/SoftObjectPath.h"
#include "Misc/PackageName.h"
#include "Misc/Paths.h"
#include "Rendering/DrawElements.h"
#include "Rendering/SlateRenderer.h"
#include "Serialization/JsonSerializer.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Input/SComboBox.h"
#include "Widgets/Input/SEditableTextBox.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/SCompoundWidget.h"
#include "Widgets/SLeafWidget.h"
#include "Widgets/SWindow.h"
#include "Widgets/Text/STextBlock.h"
#include <filesystem>
#include <numeric>

#if WITH_DEV_AUTOMATION_TESTS
#include "Misc/AutomationTest.h"
#include "UnrealClient.h"
#endif

#define LOCTEXT_NAMESPACE "STLiveLayoutSketch"

namespace
{
enum class ESketchTool { Pen, Rectangle, Polygon, Select };
enum class ELayoutDrag { Move, Rotate, ScaleX, ScaleY };

struct FSketchShape
{
    ESketchTool Tool = ESketchTool::Pen;
    TArray<FVector2D> Points;
    // 钢笔的出柄为从锚点出发的世界坐标偏移，入柄取对称值，单位厘米。
    TArray<FVector2D> Handles;
};

const FLinearColor SketchInk = FLinearColor::FromSRGBColor(FColor(205, 82, 16));
const FLinearColor SelectionInk(0.01f, 0.28f, 0.69f);
constexpr int32 SnapChoicesCm[] = {10, 20, 50, 100, 200, 400, 1200};
constexpr int32 AngleChoices[] = {1, 5, 15, 30, 60, 90};
constexpr int32 DefaultSnapCm = 100;
constexpr double GridCellCm = 1000;
constexpr double MinimumZoom = 0.01;
constexpr int32 MaxShapes = 512;
constexpr int32 MaxPoints = 256;

const TCHAR* SketchKind(ESketchTool Tool)
{
    switch (Tool)
    {
    case ESketchTool::Rectangle: return TEXT("rectangle");
    case ESketchTool::Polygon: return TEXT("polygon");
    default: return TEXT("pen");
    }
}

TArray<TSharedPtr<FJsonValue>> EncodePoints(const TArray<FVector2D>& Points)
{
    TArray<TSharedPtr<FJsonValue>> Values;
    for (const FVector2D& Point : Points)
    {
        Values.Add(MakeShared<FJsonValueArray>(TArray<TSharedPtr<FJsonValue>>{
            MakeShared<FJsonValueNumber>(Point.X), MakeShared<FJsonValueNumber>(Point.Y)}));
    }
    return Values;
}

bool DecodePoints(const FJsonObject& Object, const TCHAR* Field, TArray<FVector2D>& Points)
{
    const TArray<TSharedPtr<FJsonValue>>* Values = nullptr;
    if (!Object.TryGetArrayField(Field, Values) || !Values || Values->Num() > MaxPoints) return false;
    for (const TSharedPtr<FJsonValue>& Value : *Values)
    {
        const TArray<TSharedPtr<FJsonValue>>* Pair;
        double X, Y;
        if (!Value->TryGetArray(Pair) || Pair->Num() != 2 || !(*Pair)[0]->TryGetNumber(X) || !(*Pair)[1]->TryGetNumber(Y)
            || !FMath::IsFinite(X) || !FMath::IsFinite(Y) || FMath::Abs(X) > 1e7 || FMath::Abs(Y) > 1e7) return false;
        Points.Emplace(X, Y);
    }
    return true;
}

// 沿玩家位置的水平面与网格包围盒相交，脚下构件则保留投影作为平面上下文。
TArray<FVector2D> MeshSection(const UStaticMeshComponent& Component, double CutZ, double FloorZ, int32& Layer)
{
    const UStaticMesh* Mesh = Component.GetStaticMesh();
    if (!Mesh || !Component.IsRegistered() || !Component.IsVisible()) return {};
    const FBox Bounds = Mesh->GetBoundingBox();
    FVector WorldCorners[8];
    FBox WorldBounds(ForceInit);
    for (int32 Mask = 0; Mask < 8; ++Mask)
    {
        const FVector Corner((Mask & 1) ? Bounds.Max.X : Bounds.Min.X, (Mask & 2) ? Bounds.Max.Y : Bounds.Min.Y,
            (Mask & 4) ? Bounds.Max.Z : Bounds.Min.Z);
        WorldCorners[Mask] = Component.GetComponentTransform().TransformPosition(Corner);
        WorldBounds += WorldCorners[Mask];
    }
    if (WorldBounds.Min.Z > CutZ + UE_KINDA_SMALL_NUMBER || WorldBounds.Max.Z < FloorZ - 45) return {};
    const bool bCut = WorldBounds.Max.Z >= CutZ - UE_KINDA_SMALL_NUMBER;
    Layer = bCut ? 3 : WorldBounds.Max.Z <= FloorZ + 24 ? 1 : 2;
    TArray<FVector2D> Corners;
    for (int32 Mask = 0; Mask < 8; ++Mask)
    {
        const FVector& A = WorldCorners[Mask];
        if (!bCut || FMath::IsNearlyEqual(A.Z, CutZ, UE_KINDA_SMALL_NUMBER)) Corners.AddUnique(FVector2D(A));
        if (!bCut) continue;
        for (int32 Axis = 0; Axis < 3; ++Axis)
        {
            const int32 Bit = 1 << Axis;
            if (Mask & Bit) continue;
            const FVector& B = WorldCorners[Mask | Bit];
            if ((A.Z < CutZ && B.Z > CutZ) || (A.Z > CutZ && B.Z < CutZ))
                Corners.AddUnique(FVector2D(FMath::Lerp(A, B, (CutZ - A.Z) / (B.Z - A.Z))));
        }
    }
    if (Corners.Num() < 3) return {};
    Corners.Sort([](const FVector2D& A, const FVector2D& B) { return A.X == B.X ? A.Y < B.Y : A.X < B.X; });
    TArray<FVector2D> Hull;
    auto Append = [&Hull](const FVector2D& Point, int32 Minimum)
    {
        while (Hull.Num() >= Minimum && FVector2D::CrossProduct(Hull.Last() - Hull[Hull.Num() - 2], Point - Hull.Last()) <= 0)
            Hull.Pop();
        Hull.Add(Point);
    };
    for (const FVector2D& Corner : Corners) Append(Corner, 2);
    const int32 Lower = Hull.Num() + 1;
    for (int32 Index = Corners.Num() - 2; Index >= 0; --Index) Append(Corners[Index], Lower);
    Hull.Pop();
    if (Hull.Num() < 3) return {};
    return Hull;
}

struct FPlanFootprint
{
    TArray<FVector2D> Outline;
    int32 Layer = 1;
    bool bGenerated = false;
    FString ComponentId;
};

bool HitsOutline(const TArray<FVector2D>& Points, bool bClosed, const FVector2D& Hit, double Radius)
{
    bool bInside = false;
    const int32 Segments = Points.Num() - (bClosed ? 0 : 1);
    for (int32 Index = 0; Index < Segments; ++Index)
    {
        const FVector2D& A = Points[Index];
        const FVector2D& B = Points[(Index + 1) % Points.Num()];
        const FVector2D Edge = B - A;
        const double SizeSquared = Edge.SizeSquared();
        const double Along = SizeSquared > UE_SMALL_NUMBER
            ? FMath::Clamp(FVector2D::DotProduct(Hit - A, Edge) / SizeSquared, 0.0, 1.0) : 0;
        if (FVector2D::DistSquared(Hit, A + Along * Edge) <= FMath::Square(Radius)) return true;
        if (bClosed && ((A.Y > Hit.Y) != (B.Y > Hit.Y)) && Hit.X < A.X + (Hit.Y - A.Y) * Edge.X / Edge.Y)
            bInside = !bInside;
    }
    return bInside;
}

TArray<FVector2D> SketchOutline(const FSketchShape& Shape)
{
    if (Shape.Tool == ESketchTool::Rectangle)
    {
        const FVector2D A = Shape.Points[0], B = Shape.Points[1];
        return {A, {B.X, A.Y}, B, {A.X, B.Y}};
    }
    if (Shape.Tool == ESketchTool::Polygon) return Shape.Points;
    TArray<FVector2D> Result{Shape.Points[0]};
    for (int32 Index = 1; Index < Shape.Points.Num(); ++Index)
    {
        const FVector2D A = Shape.Points[Index - 1], B = Shape.Points[Index];
        for (int32 Step = 1; Step <= 16; ++Step)
            Result.Add(FMath::CubicInterp(A, 3 * Shape.Handles[Index - 1], B, 3 * Shape.Handles[Index], Step / 16.0));
    }
    return Result;
}

/** 左侧工具栏向平面图传递参数构件的类型，坐标在放下时由画布换算。 */
class FLayoutPaletteDrag : public FDragDropOperation
{
public:
    DRAG_DROP_OPERATOR_TYPE(FLayoutPaletteDrag, FDragDropOperation)
    using FDragDropOperation::Construct;
    FString Kind;
    FText Label;
    TSharedPtr<SWidget> GetDefaultDecorator() const override
    {
        return SNew(SBorder).Padding(7)[SNew(STextBlock).Text(Label)];
    }
};

/** 通过 Slate 的拖放捕获把预设构件从工具栏拖进画布。 */
class SLayoutPaletteItem : public SCompoundWidget
{
public:
    SLATE_BEGIN_ARGS(SLayoutPaletteItem) {}
        SLATE_ARGUMENT(FString, Kind)
        SLATE_ARGUMENT(FText, Label)
    SLATE_END_ARGS()

    void Construct(const FArguments& Args)
    {
        Kind = Args._Kind;
        Label = Args._Label;
        ChildSlot[SNew(SBorder).Padding(7)[SNew(STextBlock).Text(Label)]];
    }

    FReply OnMouseButtonDown(const FGeometry&, const FPointerEvent& Event) override
    {
        return Event.GetEffectingButton() == EKeys::LeftMouseButton
            ? FReply::Handled().DetectDrag(SharedThis(this), EKeys::LeftMouseButton) : FReply::Unhandled();
    }

    FReply OnDragDetected(const FGeometry&, const FPointerEvent&) override
    {
        const TSharedRef<FLayoutPaletteDrag> Drag = MakeShared<FLayoutPaletteDrag>();
        Drag->Kind = Kind;
        Drag->Label = Label;
        Drag->Construct();
        return FReply::Handled().BeginDragDrop(Drag);
    }

private:
    FString Kind;
    FText Label;
};
}

/** 可缩放的草图画布。实体剖切和用户矢量使用同一坐标换算，保存时写入世界厘米。 */
class SSTLayoutCanvas : public SLeafWidget
{
public:
    ~SSTLayoutCanvas() override
    {
        if (const TSharedPtr<SWindow> Dialog = ParameterDialog.Pin()) Dialog->RequestDestroyWindow();
    }

    SLATE_BEGIN_ARGS(SSTLayoutCanvas) {}
        SLATE_ARGUMENT(TWeakObjectPtr<UWorld>, World)
        SLATE_ARGUMENT(FString, SketchPath)
        SLATE_ARGUMENT(FString, PlacementDirectory)
    SLATE_END_ARGS()

    void Construct(const FArguments& Args)
    {
        World = Args._World;
        SketchPath = Args._SketchPath;
        Placement.SetDirectory(Args._PlacementDirectory);
        EditClient.SetDirectory(Args._PlacementDirectory);
        LoadSketch();
    }

    void Choose(ESketchTool InTool)
    {
        Draft = {};
        Tool = InTool;
        Draft.Tool = Tool;
        bDragging = false;
        DragDelta = FVector2D::ZeroVector;
        DragAngle = 0;
        DragScale = FVector2D(1, 1);
        SelectedShape = INDEX_NONE;
        SelectedComponent.Reset();
        Invalidate(EInvalidateWidgetReason::Paint);
    }

    int32 GetSnap() const { return SnapCm; }
    int32 GetAngleSnap() const { return AngleSnap; }

    void SetSnap(int32 Value)
    {
        if (Value == SnapCm) return;
        const int32 Previous = SnapCm;
        SnapCm = Value;
        if (!SaveSketch()) SnapCm = Previous;
    }

    void SetAngleSnap(int32 Value)
    {
        if (Value == AngleSnap) return;
        const int32 Previous = AngleSnap;
        AngleSnap = Value;
        if (!SaveSketch()) AngleSnap = Previous;
    }

    void Rebuild()
    {
        if (EditClient.IsPending()) return;
        if (bLastWasSketch && !Undo.IsEmpty()) UndoSketch();
        else StartEdit(TEXT("undo"), false);
    }

    void DeleteSelection()
    {
        if (EditClient.IsPending() || bDragging) return;
        if (!SelectedComponent.IsEmpty()) { StartEdit(TEXT("delete")); return; }
        if (!Shapes.IsValidIndex(SelectedShape)) return;
        const int32 Index = SelectedShape;
        FSketchShape Previous = Shapes[Index];
        Shapes.RemoveAt(Index);
        if (SaveSketch())
        {
            PushUndo(Index, MoveTemp(Previous), true);
            SelectedShape = INDEX_NONE;
        }
        else Shapes.Insert(MoveTemp(Previous), Index);
    }

    void Fit() { bFitPending = true; }
    FText Status() const
    {
        if (!Message.IsEmpty()) return Message;
        if (!SelectedComponent.IsEmpty()) return FText::FromString(SelectedComponent);
        const FText ToolLabel = Tool == ESketchTool::Pen ? LOCTEXT("PenMode", "钢笔")
            : Tool == ESketchTool::Rectangle ? LOCTEXT("RectangleMode", "矩形")
            : Tool == ESketchTool::Polygon ? LOCTEXT("PolygonMode", "多边形") : LOCTEXT("SelectMode", "选择／移动");
        FNumberFormattingOptions NumberFormat;
        NumberFormat.SetMaximumFractionalDigits(2);
        return FText::Format(LOCTEXT("Status", "{0}  ·  Z {1} m  ·  {2} 个剖面  ·  {3} 条参考"),
            ToolLabel, FText::AsNumber(CutHeight / 100, &NumberFormat), Footprints.Num(), Shapes.Num());
    }

    FReply HandleKey(const FKeyEvent& Event)
    {
        if (Event.GetKey() == EKeys::Delete) { DeleteSelection(); return FReply::Handled(); }
        if (Event.GetKey() == EKeys::Enter && Tool != ESketchTool::Select) { Commit(); return FReply::Handled(); }
        if (Event.GetKey() == EKeys::Escape) { Choose(Tool); return FReply::Handled().ReleaseMouseCapture(); }
        if (Event.IsControlDown() && Event.GetKey() == EKeys::Z)
        {
            if (!Draft.Points.IsEmpty()) Choose(Tool);
            else if (!bDragging) Rebuild();
            return FReply::Handled();
        }
        return FReply::Unhandled();
    }

    virtual FVector2D ComputeDesiredSize(float) const override { return FVector2D(800, 480); }
    virtual bool SupportsKeyboardFocus() const override { return true; }

    virtual void Tick(const FGeometry& Geometry, double Now, float DeltaTime) override
    {
        bool bSucceeded = false;
        FString EditedId;
        if (EditClient.Poll(Message, bSucceeded, EditedId) && bSucceeded)
        {
            bLastWasSketch = false;
            RefreshScene();
            FVector2D Position;
            SelectedComponent = Placement.GetPosition(EditedId, Position) ? EditedId : FString();
            SelectedShape = INDEX_NONE;
            Tool = ESketchTool::Select;
        }
        if (Now >= NextRefresh)
        {
            RefreshScene();
            NextRefresh = Now + 0.2;
            Invalidate(EInvalidateWidgetReason::Paint);
        }
        if (bPlayerCenterPending && bHasPlayer && Geometry.GetLocalSize().GetMin() > 1)
        {
            Center = PlayerPoint;
            Zoom = FMath::Clamp((Geometry.GetLocalSize() / FVector2D(4000, 2500)).GetMin(), MinimumZoom, 1.0);
            bPlayerCenterPending = false;
        }
        if (bFitPending && Geometry.GetLocalSize().GetMin() > 1)
        {
            FBox2D Bounds(ForceInit);
            for (const FPlanFootprint& Footprint : Footprints)
                if (Footprint.bGenerated) for (const FVector2D& Point : Footprint.Outline) Bounds += Point;
            if (!Bounds.bIsValid)
                for (const FPlanFootprint& Footprint : Footprints) for (const FVector2D& Point : Footprint.Outline) Bounds += Point;
            for (const FSketchShape& Shape : Shapes) for (const FVector2D& Point : Shape.Points) Bounds += Point;
            if (Bounds.bIsValid)
            {
                Center = Bounds.GetCenter();
                const FVector2D Size = Bounds.GetSize().ComponentMax(FVector2D(500));
                Zoom = FMath::Clamp((Geometry.GetLocalSize() / Size).GetMin() * 0.84, MinimumZoom, 4.0);
            }
            bFitPending = false;
        }
    }

    virtual FReply OnMouseButtonDown(const FGeometry& Geometry, const FPointerEvent& Event) override
    {
        const FKey Button = Event.GetEffectingButton();
        if (Button == EKeys::MiddleMouseButton)
        {
            bPanning = true;
            return FReply::Handled().CaptureMouse(SharedThis(this));
        }
        if (Button != EKeys::LeftMouseButton) return FReply::Unhandled();
        if (Draft.Points.Num() >= MaxPoints) return FReply::Handled();
        const FVector2D Point = ToWorld(Geometry, Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition()));
        if (Tool == ESketchTool::Select)
        {
            if (EditClient.IsPending()) return FReply::Handled();
            if (!BeginGizmo(Point)) SelectAt(Point);
            return FReply::Handled().SetUserFocus(SharedThis(this), EFocusCause::Mouse).CaptureMouse(SharedThis(this));
        }
        Hover = Snap(Point);
        if (Tool != ESketchTool::Rectangle && !Draft.Points.IsEmpty() && Draft.Points.Last().Equals(Hover))
            return FReply::Handled();
        Draft.Points.Add(Hover);
        if (Tool == ESketchTool::Rectangle) Draft.Points.Add(Hover);
        if (Tool == ESketchTool::Pen) Draft.Handles.Add(FVector2D::ZeroVector);
        bDrawing = true;
        Invalidate(EInvalidateWidgetReason::Paint);
        return FReply::Handled().SetUserFocus(SharedThis(this), EFocusCause::Mouse).CaptureMouse(SharedThis(this));
    }

    virtual FReply OnMouseButtonDoubleClick(const FGeometry& Geometry, const FPointerEvent& Event) override
    {
        if (Event.GetEffectingButton() == EKeys::LeftMouseButton && Tool == ESketchTool::Select)
        {
            if (!EditClient.IsPending())
            {
                SelectAt(ToWorld(Geometry, Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition())));
                bDragging = false;
                OpenParameters();
            }
            return FReply::Handled().ReleaseMouseCapture();
        }
        if (Event.GetEffectingButton() == EKeys::LeftMouseButton && Tool == ESketchTool::Polygon && !Draft.Points.IsEmpty())
        {
            Commit();
            return FReply::Handled().ReleaseMouseCapture();
        }
        return OnMouseButtonDown(Geometry, Event);
    }

    virtual FReply OnMouseMove(const FGeometry& Geometry, const FPointerEvent& Event) override
    {
        if (bPanning)
        {
            const FVector2D Delta = Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition())
                - Geometry.AbsoluteToLocal(Event.GetLastScreenSpacePosition());
            Center -= FVector2D(Delta.X, -Delta.Y) / Zoom;
        }
        const FVector2D Point = ToWorld(Geometry, Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition()));
        Hover = Snap(Point);
        if (bDragging)
        {
            const FVector2D Offset = Point - DragStart;
            if (Offset.Size() * Zoom >= 3) UpdateDrag(Point, Offset);
            else { DragDelta = FVector2D::ZeroVector; DragAngle = 0; DragScale = FVector2D(1, 1); }
        }
        if (bDrawing && !Draft.Points.IsEmpty())
        {
            if (Tool == ESketchTool::Rectangle) Draft.Points.Last() = Hover;
            if (Tool == ESketchTool::Pen)
            {
                // 只吸附锚点，曲线切线保留自由方向和长度。
                const FVector2D Delta = Point - Draft.Points.Last();
                Draft.Handles.Last() = Delta.Size() * Zoom >= 4 ? Delta : FVector2D::ZeroVector;
            }
        }
        Invalidate(EInvalidateWidgetReason::Paint);
        return FReply::Handled();
    }

    virtual FReply OnMouseButtonUp(const FGeometry& Geometry, const FPointerEvent& Event) override
    {
        if (Event.GetEffectingButton() == EKeys::MiddleMouseButton) bPanning = false;
        else if (Event.GetEffectingButton() == EKeys::LeftMouseButton)
        {
            if (bDragging)
            {
                OnMouseMove(Geometry, Event);
                CommitDrag();
            }
            if (bDrawing) OnMouseMove(Geometry, Event);
            bDrawing = false;
            if (Tool == ESketchTool::Rectangle) Commit();
        }
        else return FReply::Unhandled();
        return FReply::Handled().ReleaseMouseCapture();
    }

    virtual void OnMouseCaptureLost(const FCaptureLostEvent&) override
    {
        bPanning = false;
        bDrawing = false;
        bDragging = false;
        DragDelta = FVector2D::ZeroVector;
        DragAngle = 0;
        DragScale = FVector2D(1, 1);
        if (Tool == ESketchTool::Rectangle) Choose(Tool);
    }

    virtual FReply OnMouseWheel(const FGeometry& Geometry, const FPointerEvent& Event) override
    {
        const FVector2D Local = Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition());
        const FVector2D Anchor = ToWorld(Geometry, Local);
        Zoom = FMath::Clamp(Zoom * FMath::Pow(1.22, Event.GetWheelDelta()), MinimumZoom, 4.0);
        Center += Anchor - ToWorld(Geometry, Local);
        Invalidate(EInvalidateWidgetReason::Paint);
        return FReply::Handled();
    }

    FReply OnDragOver(const FGeometry& Geometry, const FDragDropEvent& Event) override
    {
        const TSharedPtr<FLayoutPaletteDrag> Drag = Event.GetOperationAs<FLayoutPaletteDrag>();
        if (!Drag || EditClient.IsPending()) return FReply::Unhandled();
        DropPoint = Snap(ToWorld(Geometry, Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition())));
        DropKind = Drag->Kind;
        Invalidate(EInvalidateWidgetReason::Paint);
        return FReply::Handled();
    }

    void OnDragLeave(const FDragDropEvent&) override
    {
        DropKind.Reset();
        Invalidate(EInvalidateWidgetReason::Paint);
    }

    FReply OnDrop(const FGeometry& Geometry, const FDragDropEvent& Event) override
    {
        const TSharedPtr<FLayoutPaletteDrag> Drag = Event.GetOperationAs<FLayoutPaletteDrag>();
        DropKind.Reset();
        if (!Drag || EditClient.IsPending() || !bHasPlayer) return FReply::Unhandled();
        const FVector2D Point = Snap(ToWorld(Geometry, Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition())));
        Place(Drag->Kind, Point);
        return FReply::Handled().SetUserFocus(SharedThis(this), EFocusCause::Mouse);
    }

    virtual int32 OnPaint(const FPaintArgs&, const FGeometry& Geometry, const FSlateRect&, FSlateWindowElementList& Out,
        int32 Layer, const FWidgetStyle&, bool) const override
    {
        const FPaintGeometry Paint = Geometry.ToPaintGeometry();
        const FSlateBrush* White = FCoreStyle::Get().GetBrush("WhiteBrush");
        const FLinearColor Background(0.88f, 0.89f, 0.90f);
        FSlateDrawElement::MakeBox(Out, Layer, Paint, White, ESlateDrawEffect::None, Background);
        Out.PushClip(FSlateClippingZone(Geometry));
        auto Line = [&](int32 Offset, const TArray<FVector2D>& WorldPoints, const FLinearColor& Color, float Width, bool bClosed = false)
        {
            TArray<FVector2D> Local;
            Local.Reserve(WorldPoints.Num() + (bClosed ? 1 : 0));
            for (const FVector2D& Point : WorldPoints) Local.Add(ToScreen(Geometry, Point));
            if (bClosed) Local.Add(ToScreen(Geometry, WorldPoints[0]));
            FSlateDrawElement::MakeLines(Out, Layer + Offset, Paint, Local, ESlateDrawEffect::None, Color, true, Width);
        };
        // 以世界原点对齐，每 1000 厘米画一条共享边，格内透出统一底色。
        const FVector2D Low = ToWorld(Geometry, FVector2D(0, Geometry.GetLocalSize().Y));
        const FVector2D High = ToWorld(Geometry, FVector2D(Geometry.GetLocalSize().X, 0));
        const FLinearColor GridInk(0.66f, 0.69f, 0.72f);
        for (double X = FMath::CeilToDouble(Low.X / GridCellCm) * GridCellCm; X < High.X; X += GridCellCm)
            Line(0, {{X, Low.Y}, {X, High.Y}}, GridInk, 1);
        for (double Y = FMath::CeilToDouble(Low.Y / GridCellCm) * GridCellCm; Y < High.Y; Y += GridCellCm)
            Line(0, {{Low.X, Y}, {High.X, Y}}, GridInk, 1);
        const FSlateResourceHandle BrushHandle = FSlateApplication::Get().GetRenderer()->GetResourceHandle(*White);
        auto Fill = [&](int32 Offset, const TArray<FVector2D>& WorldPoints, const FLinearColor& Color)
        {
            TArray<FSlateVertex> Vertices;
            TArray<SlateIndex> Triangles;
            for (const FVector2D& Point : WorldPoints)
                Vertices.Add(FSlateVertex::Make<ESlateVertexRounding::Disabled>(Geometry.GetAccumulatedRenderTransform(),
                    FVector2f(ToScreen(Geometry, Point)), FVector2f(0.5f, 0.5f), Color.ToFColorSRGB()));
            for (int32 Index = 2; Index < Vertices.Num(); ++Index)
                Triangles.Append({0, static_cast<SlateIndex>(Index - 1), static_cast<SlateIndex>(Index)});
            FSlateDrawElement::MakeCustomVerts(Out, Layer + Offset, BrushHandle, Vertices, Triangles, nullptr, 0, 0);
        };
        for (const FPlanFootprint& Footprint : Footprints)
        {
            if (!SelectedComponent.IsEmpty() && Footprint.ComponentId == SelectedComponent)
            {
                TArray<FVector2D> Outline = Footprint.Outline;
                if (bDragging) for (FVector2D& Point : Outline) Point = TransformDragPoint(Point);
                if (Footprint.Layer == 3) Fill(3, Outline, FLinearColor::Black);
                Line(4, Outline, SelectionInk, 2, true);
                continue;
            }
            if (Footprint.Layer == 3) Fill(3, Footprint.Outline, FLinearColor::Black);
            else Line(Footprint.Layer, Footprint.Outline, FLinearColor::Black, 1.25f, true);
        }
        if (bHasPlayer)
        {
            const FVector2D Left(-PlayerForward.Y, PlayerForward.X);
            const double Radius = 9 / Zoom;
            const FVector2D Tip = PlayerPoint + PlayerForward * Radius;
            const FVector2D Tail = PlayerPoint - PlayerForward * Radius;
            const FVector2D Wing = Left * Radius * 0.65;
            Fill(4, {Tip, Tail + Wing, Tail - Wing}, FLinearColor(0.38f, 0.94f, 0.12f));
            Line(5, {Tip, Tail + Wing, Tail - Wing, Tip}, FLinearColor::Black, 1.5);
        }

        auto DrawShape = [&](const FSketchShape& Shape, bool bCommitted, const FLinearColor& Color)
        {
            if (Shape.Points.Num() < 2) return;
            if (Shape.Tool == ESketchTool::Pen)
            {
                for (int32 Index = 1; Index < Shape.Points.Num(); ++Index)
                {
                    const FVector2D A = Shape.Points[Index - 1], B = Shape.Points[Index];
                    FSlateDrawElement::MakeCubicBezierSpline(Out, Layer + 5, Paint, ToScreen(Geometry, A),
                        ToScreen(Geometry, A + Shape.Handles[Index - 1]), ToScreen(Geometry, B - Shape.Handles[Index]),
                        ToScreen(Geometry, B), 2.5, ESlateDrawEffect::None, Color);
                }
            }
            else if (Shape.Tool == ESketchTool::Rectangle)
            {
                const FVector2D A = Shape.Points[0], B = Shape.Points[1];
                Line(5, {A, {B.X, A.Y}, B, {A.X, B.Y}, A}, Color, 2.5);
            }
            else
            {
                Line(5, Shape.Points, Color, 2.5, bCommitted);
            }
        };
        for (int32 Index = 0; Index < Shapes.Num(); ++Index)
        {
            if (Index == SelectedShape)
            {
                const FSketchShape Selected = bDragging ? TransformSketch(Shapes[Index]) : Shapes[Index];
                DrawShape(Selected, true, SelectionInk);
            }
            else DrawShape(Shapes[Index], true, SketchInk);
        }
        DrawShape(Draft, false, SketchInk);
        if (!Draft.Points.IsEmpty() && Tool != ESketchTool::Rectangle)
        {
            if (!bDrawing) Line(6, {Draft.Points.Last(), Hover}, SketchInk.CopyWithNewOpacity(0.45f), 1);
            for (int32 Index = 0; Index < Draft.Points.Num(); ++Index)
            {
                const FVector2D Point = Draft.Points[Index];
                if (Tool == ESketchTool::Pen && !Draft.Handles[Index].IsNearlyZero())
                    Line(6, {Point - Draft.Handles[Index], Point + Draft.Handles[Index]}, SketchInk.CopyWithNewOpacity(0.55f), 1);
                FSlateDrawElement::MakeBox(Out, Layer + 7,
                    Geometry.ToPaintGeometry(FVector2f(6, 6), FSlateLayoutTransform(ToScreen(Geometry, Point) - FVector2D(3))),
                    White, ESlateDrawEffect::None, SketchInk);
            }
        }
        if (!DropKind.IsEmpty())
        {
            const FVector2D Extent(200, DropKind == TEXT("door_wall") || DropKind == TEXT("window_wall") ? 15 : 100);
            const FVector2D A = DropPoint - Extent, B = DropPoint + Extent;
            Line(8, {A, {B.X, A.Y}, B, {A.X, B.Y}}, SelectionInk, 2, true);
        }
        FVector2D Anchor, Extents;
        double Yaw;
        if (Tool == ESketchTool::Select && SelectedState(Anchor, Extents, Yaw))
        {
            Anchor += DragDelta;
            Yaw += DragAngle;
            TArray<FVector2D> Ring;
            for (int32 Index = 0; Index < 48; ++Index)
                Ring.Add(Anchor + FVector2D(53 / Zoom, 0).GetRotated(Index * 7.5));
            const FLinearColor XInk(0.78f, 0.05f, 0.06f), YInk(0.03f, 0.52f, 0.13f);
            const FVector2D X = Anchor + FVector2D(35 / Zoom, 0).GetRotated(Yaw);
            const FVector2D Y = Anchor + FVector2D(0, 35 / Zoom).GetRotated(Yaw);
            Line(8, Ring, SelectionInk, 1.8f, true);
            Line(9, {Anchor, X}, XInk, 2);
            Line(9, {Anchor, Y}, YInk, 2);
            auto Handle = [&](const FVector2D& WorldPoint, const FLinearColor& Ink)
            {
                const FVector2D Pixel = ToScreen(Geometry, WorldPoint) - FVector2D(5);
                FSlateDrawElement::MakeBox(Out, Layer + 10, Geometry.ToPaintGeometry(FVector2f(10, 10), FSlateLayoutTransform(Pixel)),
                    White, ESlateDrawEffect::None, Ink);
            };
            Handle(Anchor, SelectionInk);
            Handle(X, XInk);
            Handle(Y, YInk);
        }
        Out.PopClip();
        return Layer + 10;
    }

private:
#if WITH_DEV_AUTOMATION_TESTS
    friend class FSTLiveLayoutSketchRuntimeTest;
#endif
    FVector2D ToScreen(const FGeometry& Geometry, const FVector2D& Point) const
    {
        const FVector2D Delta = Point - Center;
        return Geometry.GetLocalSize() * 0.5 + FVector2D(Delta.X, -Delta.Y) * Zoom;
    }

    FVector2D ToWorld(const FGeometry& Geometry, const FVector2D& Local) const
    {
        const FVector2D Delta = (Local - Geometry.GetLocalSize() * 0.5) / Zoom;
        return Center + FVector2D(Delta.X, -Delta.Y);
    }

    FVector2D Snap(const FVector2D& Point) const
    {
        return FVector2D(FMath::RoundHalfFromZero(Point.X / SnapCm), FMath::RoundHalfFromZero(Point.Y / SnapCm)) * SnapCm;
    }

    bool StartEdit(const TCHAR* Action, bool bUseSelection = true, TSharedPtr<FJsonObject> Fields = nullptr)
    {
        const TSharedRef<FJsonObject> Request = Fields ? Fields.ToSharedRef() : MakeShared<FJsonObject>();
        Request->SetStringField(TEXT("action"), Action);
        if (bUseSelection) Request->SetStringField(TEXT("id"), SelectedComponent);
        return EditClient.Start(Request, Message);
    }

    void Place(const FString& Kind, const FVector2D& Point)
    {
        const TSharedRef<FJsonObject> Fields = MakeShared<FJsonObject>();
        Fields->SetStringField(TEXT("kind"), Kind);
        Fields->SetNumberField(TEXT("snapCm"), SnapCm);
        Fields->SetArrayField(TEXT("positionCm"), {MakeShared<FJsonValueNumber>(Point.X),
            MakeShared<FJsonValueNumber>(Point.Y), MakeShared<FJsonValueNumber>(FMath::RoundToDouble(PlayerFloorZ))});
        StartEdit(TEXT("place"), false, Fields);
    }

    void OpenParameters()
    {
        if (const TSharedPtr<SWindow> Existing = ParameterDialog.Pin())
        {
            Existing->BringToFront();
            return;
        }
        FVector2D Size;
        double Yaw;
        const TSharedPtr<const FJsonObject> Definition = Placement.GetDefinition(SelectedComponent, Size, Yaw);
        if (!Definition) return;
        FString Kind;
        Definition->TryGetStringField(TEXT("kind"), Kind);
        if (Kind != TEXT("door_wall") && Kind != TEXT("window_wall") && Kind != TEXT("stairs") && Kind != TEXT("ramp")) return;
        double Height = 100;
        const TArray<TSharedPtr<FJsonValue>>* Dimensions;
        if (Definition->TryGetArrayField(TEXT("sizeCm"), Dimensions) && Dimensions->Num() == 3)
            (*Dimensions)[2]->TryGetNumber(Height);
        else if (Kind == TEXT("door_wall") || Kind == TEXT("window_wall") || Kind == TEXT("stairs")) Height = 400;
        Definition->TryGetNumberField(TEXT("heightCm"), Height);
        if (Kind == TEXT("floor") || Kind == TEXT("platform")) Definition->TryGetNumberField(TEXT("thicknessCm"), Height);
        struct FField
        {
            FString Name;
            TSharedRef<SEditableTextBox> Input;
            bool bInteger;
        };
        TArray<FField> Fields;
        const TSharedRef<SVerticalBox> Content = SNew(SVerticalBox);
        auto Field = [&](const TCHAR* Name, const FText& Label, double Default, bool bInteger = false)
        {
            double Value = Default;
            Definition->TryGetNumberField(Name, Value);
            const TSharedRef<SEditableTextBox> Input = SNew(SEditableTextBox).Text(FText::FromString(FString::SanitizeFloat(Value)));
            Content->AddSlot().AutoHeight().Padding(0, 3)
            [SNew(SHorizontalBox)
                + SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center)[SNew(STextBlock).Text(Label)]
                + SHorizontalBox::Slot().FillWidth(1)[Input]];
            Fields.Add({Name, Input, bInteger});
        };
        Field(TEXT("lengthCm"), LOCTEXT("ParamLength", "长度 X（cm）"), Size.X);
        Field(TEXT("widthCm"), LOCTEXT("ParamWidth", "宽度 Y（cm）"), Size.Y);
        Field(TEXT("heightCm"), LOCTEXT("ParamHeight", "高度／升高（cm）"), Height);
        if (Kind == TEXT("door_wall") || Kind == TEXT("window_wall"))
        {
            const bool bDoor = Kind == TEXT("door_wall");
            Field(TEXT("openingWidthCm"), LOCTEXT("ParamOpeningWidth", "洞口净宽（cm）"), bDoor ? 320 : 200);
            Field(TEXT("openingHeightCm"), LOCTEXT("ParamOpeningHeight", "洞口净高（cm）"), bDoor ? 300 : 180);
            if (!bDoor) Field(TEXT("sillHeightCm"), LOCTEXT("ParamSill", "窗台高（cm）"), 95);
        }
        else if (Kind == TEXT("stairs")) Field(TEXT("stepCount"), LOCTEXT("ParamSteps", "踏步级数"), FMath::CeilToDouble(Height / 18), true);
        else if (Kind == TEXT("ramp")) Field(TEXT("thicknessCm"), LOCTEXT("ParamRampThickness", "坡板厚（cm）"), 20);
        const TSharedRef<SWindow> Window = SNew(SWindow).Title(FText::FromString(SelectedComponent))
            .ClientSize(FVector2D(380, 315)).SupportsMaximize(false).SupportsMinimize(false);
        ParameterDialog = Window;
        const TWeakPtr<SWindow> WeakWindow = Window;
        const TWeakPtr<SSTLayoutCanvas> WeakCanvas = SharedThis(this);
        const FString Id = SelectedComponent;
        const TSharedRef<FText> Error = MakeShared<FText>();
        Content->AddSlot().AutoHeight().Padding(0, 10)[SNew(STextBlock).Text_Lambda([Error]() { return *Error; })];
        Content->AddSlot().AutoHeight().HAlign(HAlign_Right)
        [SNew(SButton).Text(LOCTEXT("ParamApply", "应用参数")).OnClicked_Lambda([WeakWindow, WeakCanvas, Fields, Id, Error]()
        {
            const TSharedPtr<SSTLayoutCanvas> Canvas = WeakCanvas.Pin();
            if (!Canvas || Canvas->SelectedComponent != Id || Canvas->EditClient.IsPending())
            {
                *Error = LOCTEXT("ParamSelectionChanged", "当前选择已变更，请重新打开参数");
                return FReply::Handled();
            }
            const TSharedRef<FJsonObject> Values = MakeShared<FJsonObject>();
            for (const FField& Item : Fields)
            {
                double Value;
                const FString Text = Item.Input->GetText().ToString().TrimStartAndEnd();
                if (!LexTryParseString(Value, *Text) || !FMath::IsFinite(Value) || Value <= 0 || (Item.bInteger && Value != FMath::FloorToDouble(Value)))
                {
                    *Error = LOCTEXT("ParamInvalid", "请输入正数，级数使用整数");
                    return FReply::Handled();
                }
                Values->SetNumberField(Item.Name, Value);
            }
            const TSharedRef<FJsonObject> FieldsObject = MakeShared<FJsonObject>();
            FieldsObject->SetObjectField(TEXT("values"), Values);
            if (Canvas->StartEdit(TEXT("parameters"), true, FieldsObject))
            {
                if (const TSharedPtr<SWindow> Dialog = WeakWindow.Pin()) Dialog->RequestDestroyWindow();
            }
            else *Error = Canvas->Message;
            return FReply::Handled();
        })];
        Window->SetContent(SNew(SBorder).Padding(14)[Content]);
        if (const TSharedPtr<SWindow> Parent = FSlateApplication::Get().FindWidgetWindow(SharedThis(this)))
            FSlateApplication::Get().AddWindowAsNativeChild(Window, Parent.ToSharedRef());
        else FSlateApplication::Get().AddWindow(Window);
    }

    bool SelectedState(FVector2D& Anchor, FVector2D& Size, double& Yaw) const
    {
        if (!SelectedComponent.IsEmpty())
            return Placement.GetPosition(SelectedComponent, Anchor) && Placement.GetDefinition(SelectedComponent, Size, Yaw).IsValid();
        if (!Shapes.IsValidIndex(SelectedShape)) return false;
        const FSketchShape& Shape = Shapes[SelectedShape];
        FBox2D Bounds(ForceInit);
        for (const FVector2D& Vertex : SketchOutline(Shape)) Bounds += Vertex;
        Anchor = Shape.Points[0];
        Size = Bounds.GetSize().ComponentMax(FVector2D(1));
        Yaw = 0;
        return true;
    }

    bool BeginGizmo(const FVector2D& Point)
    {
        if (!SelectedState(DragAnchor, DragSize, DragYaw)) return false;
        const FVector2D Offset = (Point - DragAnchor).GetRotated(-DragYaw) * Zoom;
        if (Offset.SizeSquared() <= FMath::Square(11.0)) DragMode = ELayoutDrag::Move;
        else if (FVector2D::DistSquared(Offset, FVector2D(35, 0)) <= FMath::Square(9.0)) DragMode = ELayoutDrag::ScaleX;
        else if (FVector2D::DistSquared(Offset, FVector2D(0, 35)) <= FMath::Square(9.0)) DragMode = ELayoutDrag::ScaleY;
        else if (FMath::Abs(Offset.Size() - 53) <= 7) DragMode = ELayoutDrag::Rotate;
        else return false;
        DragStart = Point;
        bDragging = true;
        Message = FText::GetEmpty();
        return true;
    }

    void UpdateDrag(const FVector2D& Point, const FVector2D& Offset)
    {
        if (DragMode == ELayoutDrag::Move)
        {
            DragDelta = Snap(DragAnchor + Offset) - DragAnchor;
            return;
        }
        if (DragMode == ELayoutDrag::Rotate)
        {
            const FVector2D A = DragStart - DragAnchor, B = Point - DragAnchor;
            if (B.IsNearlyZero()) return;
            const double Relative = FMath::RadiansToDegrees(FMath::Atan2(FVector2D::CrossProduct(A, B), FVector2D::DotProduct(A, B)));
            DragAngle = FMath::RoundHalfFromZero((DragYaw + Relative) / AngleSnap) * AngleSnap - DragYaw;
            return;
        }
        const FVector2D Local = Offset.GetRotated(-DragYaw);
        const bool bX = DragMode == ELayoutDrag::ScaleX;
        int32 Step = SnapCm;
        bool bUniform = false;
        if (!SelectedComponent.IsEmpty())
        {
            FVector2D Size;
            double Yaw;
            if (const TSharedPtr<const FJsonObject> Definition = Placement.GetDefinition(SelectedComponent, Size, Yaw))
            {
                FString Kind;
                Definition->TryGetStringField(TEXT("kind"), Kind);
                bUniform = Kind == TEXT("round_pillar") || Kind == TEXT("oculus_dome");
                const bool bBothAxes = Kind == TEXT("floor") || Kind == TEXT("platform") || Kind == TEXT("box")
                    || Kind == TEXT("dome") || Kind == TEXT("oculus_dome");
                int32 Module = 0;
                if ((bBothAxes || (bX && Kind != TEXT("pillar") && Kind != TEXT("round_pillar")))
                    && Definition->TryGetNumberField(TEXT("moduleCm"), Module) && Module > 0)
                    Step = std::lcm(SnapCm, Module);
            }
        }
        const double Base = FMath::Max(1.0, bX ? DragSize.X : DragSize.Y);
        const double Size = FMath::Max(static_cast<double>(Step),
            FMath::RoundHalfFromZero((Base + 2 * (bX ? Local.X : Local.Y)) / Step) * Step);
        if (bUniform) DragScale = FVector2D(Size / Base);
        else if (bX) DragScale.X = Size / Base;
        else DragScale.Y = Size / Base;
    }

    FVector2D TransformDragVector(const FVector2D& Value) const
    {
        return (Value.GetRotated(-DragYaw) * DragScale).GetRotated(DragYaw + DragAngle);
    }

    FVector2D TransformDragPoint(const FVector2D& Point) const
    {
        return DragAnchor + DragDelta + TransformDragVector(Point - DragAnchor);
    }

    FSketchShape TransformSketch(const FSketchShape& Shape) const
    {
        FSketchShape Result = Shape;
        if (Result.Tool == ESketchTool::Rectangle && !FMath::IsNearlyZero(DragAngle))
        {
            Result.Points = SketchOutline(Shape);
            Result.Tool = ESketchTool::Polygon;
        }
        for (FVector2D& Point : Result.Points) Point = TransformDragPoint(Point);
        for (FVector2D& Handle : Result.Handles) Handle = TransformDragVector(Handle);
        return Result;
    }

    void SelectAt(const FVector2D& Point)
    {
        Message = FText::GetEmpty();
        SelectedShape = INDEX_NONE;
        SelectedComponent.Reset();
        DragStart = Point;
        DragDelta = FVector2D::ZeroVector;
        DragAngle = 0;
        DragScale = FVector2D(1, 1);
        DragMode = ELayoutDrag::Move;
        const double Radius = 7 / Zoom;
        for (int32 Index = Shapes.Num() - 1; Index >= 0; --Index)
        {
            const FSketchShape& Shape = Shapes[Index];
            if (HitsOutline(SketchOutline(Shape), Shape.Tool != ESketchTool::Pen, Point, Radius))
            {
                SelectedShape = Index;
                DragAnchor = Shape.Points[0];
                DragYaw = 0;
                bDragging = true;
                return;
            }
        }
        const FPlanFootprint* Selected = nullptr;
        double BestArea = 0;
        for (const FPlanFootprint& Footprint : Footprints)
        {
            if (Footprint.ComponentId.IsEmpty() || (Selected && Footprint.Layer < Selected->Layer)
                || !HitsOutline(Footprint.Outline, true, Point, Radius)) continue;
            FBox2D Bounds(ForceInit);
            for (const FVector2D& Vertex : Footprint.Outline) Bounds += Vertex;
            const FVector2D Size = Bounds.GetSize();
            const double Area = Size.X * Size.Y;
            if (!Selected || Footprint.Layer > Selected->Layer || Area < BestArea)
            {
                Selected = &Footprint;
                BestArea = Area;
            }
        }
        bDragging = Selected && Placement.GetPosition(Selected->ComponentId, DragAnchor);
        if (bDragging) SelectedComponent = Selected->ComponentId;
    }

    void CommitDrag()
    {
        bDragging = false;
        if (DragDelta.IsNearlyZero() && FMath::IsNearlyZero(DragAngle) && DragScale.Equals(FVector2D(1, 1))) return;
        if (Shapes.IsValidIndex(SelectedShape))
        {
            FSketchShape& Shape = Shapes[SelectedShape];
            FSketchShape Previous = Shape;
            Shape = TransformSketch(Previous);
            if (SaveSketch()) PushUndo(SelectedShape, MoveTemp(Previous));
            else Shape = MoveTemp(Previous);
        }
        else if (!SelectedComponent.IsEmpty() && DragMode == ELayoutDrag::Move)
        {
            if (Placement.Move(SelectedComponent, DragAnchor + DragDelta, Message))
            {
                bLastWasSketch = false;
                RefreshScene();
            }
        }
        else if (!SelectedComponent.IsEmpty())
        {
            const TSharedRef<FJsonObject> Fields = MakeShared<FJsonObject>();
            if (DragMode == ELayoutDrag::Rotate)
            {
                Fields->SetNumberField(TEXT("yawDegrees"), DragYaw + DragAngle);
                Fields->SetNumberField(TEXT("angleStep"), AngleSnap);
                StartEdit(TEXT("rotate"), true, Fields);
            }
            else
            {
                TArray<TSharedPtr<FJsonValue>> Size{MakeShared<FJsonValueNull>(), MakeShared<FJsonValueNull>()};
                const int32 Axis = DragMode == ELayoutDrag::ScaleX ? 0 : 1;
                Size[Axis] = MakeShared<FJsonValueNumber>(Axis == 0 ? DragSize.X * DragScale.X : DragSize.Y * DragScale.Y);
                Fields->SetArrayField(TEXT("sizeCm"), Size);
                Fields->SetNumberField(TEXT("snapCm"), SnapCm);
                StartEdit(TEXT("resize"), true, Fields);
            }
        }
        DragDelta = FVector2D::ZeroVector;
        DragAngle = 0;
        DragScale = FVector2D(1, 1);
    }

    // 历史只记录修改前的一条草图，避免每次操作都复制整张平面图。
    void PushUndo(int32 Index, TOptional<FSketchShape> Previous = {}, bool bWasDeleted = false)
    {
        if (Undo.Num() == MaxShapes) Undo.RemoveAt(0);
        Undo.Add({Index, MoveTemp(Previous), bWasDeleted});
        bLastWasSketch = true;
    }

    void UndoSketch()
    {
        if (Undo.IsEmpty()) return;
        const int32 Index = Undo.Last().Index;
        if (Undo.Last().bWasDeleted)
        {
            Shapes.Insert(Undo.Last().Previous.GetValue(), Index);
            if (SaveSketch()) Undo.Pop();
            else Shapes.RemoveAt(Index);
            bLastWasSketch = !Undo.IsEmpty();
            Invalidate(EInvalidateWidgetReason::Paint);
            return;
        }
        if (!Shapes.IsValidIndex(Index)) return;
        const bool bRestore = Undo.Last().Previous.IsSet();
        FSketchShape Current = Shapes[Index];
        if (bRestore) Shapes[Index] = Undo.Last().Previous.GetValue();
        else Shapes.RemoveAt(Index);
        if (SaveSketch())
        {
            Undo.Pop();
            bLastWasSketch = !Undo.IsEmpty();
            SelectedShape = INDEX_NONE;
        }
        else if (bRestore) Shapes[Index] = MoveTemp(Current);
        else Shapes.Insert(MoveTemp(Current), Index);
        Invalidate(EInvalidateWidgetReason::Paint);
    }

    void RefreshScene()
    {
        Footprints.Reset();
        if (!World.IsValid()) return;
        const APlayerController* Player = World->GetFirstPlayerController();
        const APawn* Pawn = Player ? Player->GetPawn() : nullptr;
        bHasPlayer = Pawn != nullptr;
        if (!Pawn) return;
        const FVector Position = Pawn->GetActorLocation();
        PlayerPoint = FVector2D(Position);
        const double Yaw = FMath::DegreesToRadians(Player->GetControlRotation().Yaw);
        PlayerForward = FVector2D(FMath::Cos(Yaw), FMath::Sin(Yaw));
        CutHeight = Position.Z;
        const ACharacter* Character = Cast<ACharacter>(Pawn);
        const double FloorZ = CutHeight - (Character ? Character->GetCapsuleComponent()->GetScaledCapsuleHalfHeight() : 88.0);
        PlayerFloorZ = FloorZ;
        static const FName TemplateFloorPackage(TEXT("/Engine/MapTemplates/SM_Template_Map_Floor"));
        static const FName SkySpherePackage(TEXT("/Engine/EngineSky/SM_SkySphere"));
        auto Add = [this, FloorZ](const UStaticMeshComponent* Mesh, bool bGenerated)
        {
            if (!IsValid(Mesh)) return;
            // 模板地面与天空球只承载背景，其包围盒会覆盖底图和真实建筑剖面。
            if (!bGenerated)
            {
                const UStaticMesh* Asset = Mesh->GetStaticMesh();
                if (!Asset) return;
                const FName Package = Asset->GetOutermost()->GetFName();
                if (Package == TemplateFloorPackage || Package == SkySpherePackage) return;
            }
            int32 Layer;
            TArray<FVector2D> Outline = MeshSection(*Mesh, CutHeight, FloorZ, Layer);
            if (!Outline.IsEmpty()) Footprints.Add({MoveTemp(Outline), Layer, bGenerated, Placement.FindId(Mesh)});
        };
        TArray<UStaticMeshComponent*> Generated;
        for (TActorIterator<AActor> Actor(World.Get()); Actor; ++Actor)
        {
            if (Actor->IsHidden()) continue;
            if (const AStaticMeshActor* StaticMesh = Cast<AStaticMeshActor>(*Actor)) Add(StaticMesh->GetStaticMeshComponent(), false);
            const FArrayProperty* Array = FindFProperty<FArrayProperty>(Actor->GetClass(), TEXT("SolidBuilt"));
            const FObjectPropertyBase* Inner = Array ? CastField<FObjectPropertyBase>(Array->Inner) : nullptr;
            if (!Inner) continue;
            FScriptArrayHelper Components(Array, Array->ContainerPtrToValuePtr<void>(*Actor));
            for (int32 Index = 0; Index < Components.Num(); ++Index)
                Generated.Add(Cast<UStaticMeshComponent>(Inner->GetObjectPropertyValue(Components.GetRawPtr(Index))));
        }
        Placement.Refresh(Generated);
        for (const UStaticMeshComponent* Mesh : Generated) Add(Mesh, true);
    }

    void Commit()
    {
        const int32 Minimum = Tool == ESketchTool::Polygon ? 3 : 2;
        if (Draft.Points.Num() < Minimum) return;
        if (Tool == ESketchTool::Polygon)
        {
            TArray<FVector2D> Vertices;
            for (const FVector2D& Point : Draft.Points) Vertices.AddUnique(Point);
            if (Vertices.Num() < Minimum) return;
        }
        if (Tool == ESketchTool::Rectangle && (Draft.Points[0] - Draft.Points[1]).GetAbs().GetMin() < UE_SMALL_NUMBER)
        {
            Choose(Tool);
            return;
        }
        if (Shapes.Num() >= MaxShapes)
        {
            Message = LOCTEXT("MaxShapes", "草图已达 512 条，请撤销不需要的参考线");
            return;
        }
        Shapes.Add(Draft);
        if (SaveSketch())
        {
            PushUndo(Shapes.Num() - 1);
            Choose(Tool);
        }
        else Shapes.Pop();
        Invalidate(EInvalidateWidgetReason::Paint);
    }

    void LoadSketch()
    {
        IFileManager& Files = IFileManager::Get();
        LoadedStamp = Files.GetTimeStamp(*SketchPath);
        if (!Files.FileExists(*SketchPath)) return;
        FString Json;
        TSharedPtr<FJsonObject> Data;
        const TArray<TSharedPtr<FJsonValue>>* Values = nullptr;
        if (FFileHelper::LoadFileToString(Json, *SketchPath)
            && FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Json), Data) && Data
            && Data->TryGetArrayField(TEXT("shapes"), Values) && Values && Values->Num() <= MaxShapes)
        {
            for (const TSharedPtr<FJsonValue>& Value : *Values)
            {
                const TSharedPtr<FJsonObject>* Item;
                FString Kind;
                FSketchShape Shape;
                if (!Value->TryGetObject(Item) || !(*Item)->TryGetStringField(TEXT("kind"), Kind)
                    || !DecodePoints(**Item, TEXT("pointsCm"), Shape.Points)) break;
                if (Kind == TEXT("rectangle") && Shape.Points.Num() == 2) Shape.Tool = ESketchTool::Rectangle;
                else if (Kind == TEXT("polygon") && Shape.Points.Num() >= 3) Shape.Tool = ESketchTool::Polygon;
                else if (Kind != TEXT("pen") || Shape.Points.Num() < 2 || !DecodePoints(**Item, TEXT("handlesCm"), Shape.Handles)
                    || Shape.Handles.Num() != Shape.Points.Num()) break;
                Shapes.Add(MoveTemp(Shape));
            }
            if (Shapes.Num() == Values->Num())
            {
                double StoredSnap;
                if (Data->TryGetNumberField(TEXT("snapCm"), StoredSnap))
                    for (int32 Choice : SnapChoicesCm) if (StoredSnap == Choice) SnapCm = Choice;
                double StoredAngle;
                if (Data->TryGetNumberField(TEXT("angleSnapDegrees"), StoredAngle))
                    for (int32 Choice : AngleChoices) if (StoredAngle == Choice) AngleSnap = Choice;
                return;
            }
        }
        Shapes.Reset();
        bReadFailed = true;
        Message = LOCTEXT("ReadFailed", "草图文件无法读取，原文件已保留");
    }

    bool SaveSketch()
    {
        if (bReadFailed) return false;
        IFileManager& Files = IFileManager::Get();
        if (Files.GetTimeStamp(*SketchPath) != LoadedStamp)
        {
            Message = LOCTEXT("SketchChanged", "草图已由其他窗口更新，请重新打开平面图");
            return false;
        }
        TSharedRef<FJsonObject> Data = MakeShared<FJsonObject>();
        Data->SetNumberField(TEXT("version"), 1);
        Data->SetStringField(TEXT("units"), TEXT("cm"));
        Data->SetNumberField(TEXT("snapCm"), SnapCm);
        Data->SetNumberField(TEXT("angleSnapDegrees"), AngleSnap);
        TArray<TSharedPtr<FJsonValue>> Values;
        for (const FSketchShape& Shape : Shapes)
        {
            TSharedRef<FJsonObject> Item = MakeShared<FJsonObject>();
            Item->SetStringField(TEXT("kind"), SketchKind(Shape.Tool));
            Item->SetArrayField(TEXT("pointsCm"), EncodePoints(Shape.Points));
            if (Shape.Tool == ESketchTool::Pen) Item->SetArrayField(TEXT("handlesCm"), EncodePoints(Shape.Handles));
            Values.Add(MakeShared<FJsonValueObject>(Item));
        }
        Data->SetArrayField(TEXT("shapes"), Values);
        FString Json;
        FJsonSerializer::Serialize(Data, TJsonWriterFactory<>::Create(&Json));
        Files.MakeDirectory(*FPaths::GetPath(SketchPath), true);
        const FString Temporary = SketchPath + TEXT(".") + FGuid::NewGuid().ToString(EGuidFormats::Digits) + TEXT(".tmp");
        std::error_code RenameError;
        const bool bWrote = FFileHelper::SaveStringToFile(Json, *Temporary, FFileHelper::EEncodingOptions::ForceUTF8WithoutBOM);
        if (bWrote) std::filesystem::rename(*Temporary, *SketchPath, RenameError);
        if (!bWrote || RenameError)
        {
            Files.Delete(*Temporary, false, false, true);
            Message = LOCTEXT("SaveFailed", "草图未能保存，请检查工作台文件目录");
            return false;
        }
        LoadedStamp = Files.GetTimeStamp(*SketchPath);
        Message = FText::GetEmpty();
        return true;
    }

    TWeakObjectPtr<UWorld> World;
    FString SketchPath;
    FDateTime LoadedStamp;
    TArray<FPlanFootprint> Footprints;
    TArray<FSketchShape> Shapes;
    struct FUndo
    {
        int32 Index;
        TOptional<FSketchShape> Previous;
        bool bWasDeleted;
    };
    TArray<FUndo> Undo;
    FSTLayoutPlacement Placement;
    FSTLayoutEditClient EditClient;
    TWeakPtr<SWindow> ParameterDialog;
    FSketchShape Draft;
    ESketchTool Tool = ESketchTool::Pen;
    FVector2D Center = FVector2D::ZeroVector;
    FVector2D Hover = FVector2D::ZeroVector;
    FVector2D PlayerPoint = FVector2D::ZeroVector;
    FVector2D PlayerForward = FVector2D(1, 0);
    FVector2D DragStart = FVector2D::ZeroVector;
    FVector2D DragAnchor = FVector2D::ZeroVector;
    FVector2D DragDelta = FVector2D::ZeroVector;
    FVector2D DragSize = FVector2D(100, 100);
    FVector2D DragScale = FVector2D(1, 1);
    FVector2D DropPoint = FVector2D::ZeroVector;
    FString DropKind;
    FString SelectedComponent;
    int32 SelectedShape = INDEX_NONE;
    int32 SnapCm = DefaultSnapCm;
    int32 AngleSnap = 15;
    ELayoutDrag DragMode = ELayoutDrag::Move;
    FText Message;
    double Zoom = 0.1;
    double NextRefresh = 0;
    double CutHeight = 0;
    double PlayerFloorZ = 0;
    double DragYaw = 0;
    double DragAngle = 0;
    bool bFitPending = false;
    bool bPlayerCenterPending = true;
    bool bHasPlayer = false;
    bool bPanning = false;
    bool bDrawing = false;
    bool bDragging = false;
    bool bReadFailed = false;
    bool bLastWasSketch = false;
};

/** 包含工具栏、快捷键说明和画布，接管打开期间的键盘输入。 */
class SSTLiveLayoutPanel : public SCompoundWidget
{
public:
    SLATE_BEGIN_ARGS(SSTLiveLayoutPanel) {}
        SLATE_ARGUMENT(TWeakObjectPtr<UWorld>, World)
        SLATE_ARGUMENT(FString, SketchPath)
        SLATE_ARGUMENT(FString, PlacementDirectory)
        SLATE_EVENT(FSimpleDelegate, OnClose)
    SLATE_END_ARGS()

    void Construct(const FArguments& Args)
    {
        OnClose = Args._OnClose;
        SAssignNew(Canvas, SSTLayoutCanvas).World(Args._World).SketchPath(Args._SketchPath).PlacementDirectory(Args._PlacementDirectory);
        TSharedPtr<int32> SelectedSnap;
        for (int32 Choice : SnapChoicesCm)
        {
            SnapOptions.Add(MakeShared<int32>(Choice));
            if (Choice == Canvas->GetSnap()) SelectedSnap = SnapOptions.Last();
        }
        TSharedPtr<int32> SelectedAngle;
        for (int32 Choice : AngleChoices)
        {
            AngleOptions.Add(MakeShared<int32>(Choice));
            if (Choice == Canvas->GetAngleSnap()) SelectedAngle = AngleOptions.Last();
        }
        auto ToolButton = [this](const FText& Text, ESketchTool Tool)
        {
            return SNew(SButton).Text(Text).OnClicked_Lambda([this, Tool]() { Canvas->Choose(Tool); return FReply::Handled(); });
        };
        ChildSlot
        [
            SNew(SBorder).BorderImage(FCoreStyle::Get().GetBrush("WhiteBrush"))
            .BorderBackgroundColor(FLinearColor(0.025f, 0.044f, 0.062f)).Padding(12)
            [
                SNew(SVerticalBox)
                + SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 8)
                [
                    SNew(SHorizontalBox)
                    + SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0, 0, 16, 0)
                    [SNew(STextBlock).Text(LOCTEXT("Title", "LAYOUT  ·  实时平面图"))]
                    + SHorizontalBox::Slot().AutoWidth().Padding(0, 0, 4, 0)[ToolButton(LOCTEXT("Select", "选择／移动"), ESketchTool::Select)]
                    + SHorizontalBox::Slot().AutoWidth().Padding(0, 0, 4, 0)[ToolButton(LOCTEXT("Pen", "钢笔"), ESketchTool::Pen)]
                    + SHorizontalBox::Slot().AutoWidth().Padding(0, 0, 4, 0)[ToolButton(LOCTEXT("Rectangle", "矩形"), ESketchTool::Rectangle)]
                    + SHorizontalBox::Slot().AutoWidth().Padding(0, 0, 4, 0)[ToolButton(LOCTEXT("Polygon", "多边形"), ESketchTool::Polygon)]
                    + SHorizontalBox::Slot().AutoWidth()
                    [SNew(SButton).Text(LOCTEXT("Fit", "适配视图")).OnClicked_Lambda([this]() { Canvas->Fit(); return FReply::Handled(); })]
                    + SHorizontalBox::Slot().AutoWidth().Padding(8, 0, 0, 0)
                    [
                        SNew(SComboBox<TSharedPtr<int32>>).OptionsSource(&SnapOptions).InitiallySelectedItem(SelectedSnap)
                        .OnGenerateWidget_Lambda([](TSharedPtr<int32> Item)
                            { return SNew(STextBlock).Text(SnapLabel(*Item)); })
                        .OnSelectionChanged_Lambda([this](TSharedPtr<int32> Item, ESelectInfo::Type)
                            { if (Item) Canvas->SetSnap(*Item); })
                        [SNew(STextBlock).Text_Lambda([this]()
                            { return FText::Format(LOCTEXT("SnapCurrent", "吸附 {0}"), SnapLabel(Canvas->GetSnap())); })]
                    ]
                    + SHorizontalBox::Slot().AutoWidth().Padding(4, 0, 0, 0)
                    [
                        SNew(SComboBox<TSharedPtr<int32>>).OptionsSource(&AngleOptions).InitiallySelectedItem(SelectedAngle)
                        .OnGenerateWidget_Lambda([](TSharedPtr<int32> Item)
                            { return SNew(STextBlock).Text(AngleLabel(*Item)); })
                        .OnSelectionChanged_Lambda([this](TSharedPtr<int32> Item, ESelectInfo::Type)
                            { if (Item) Canvas->SetAngleSnap(*Item); })
                        [SNew(STextBlock).Text_Lambda([this]()
                            { return FText::Format(LOCTEXT("AngleCurrent", "旋转 {0}"), AngleLabel(Canvas->GetAngleSnap())); })]
                    ]
                    + SHorizontalBox::Slot().AutoWidth().Padding(6, 0, 0, 0)
                    [SNew(SButton).Text(LOCTEXT("Rebuild", "Rebuild"))
                        .ToolTipText(LOCTEXT("RebuildTip", "撤销最近一次已提交的 Layout 操作"))
                        .OnClicked_Lambda([this]() { Canvas->Rebuild(); return FReply::Handled(); })]
                    + SHorizontalBox::Slot().AutoWidth().Padding(4, 0, 0, 0)
                    [SNew(SButton).Text(LOCTEXT("Delete", "删除"))
                        .OnClicked_Lambda([this]() { Canvas->DeleteSelection(); return FReply::Handled(); })]
                    + SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center).Padding(12, 0)
                    [SNew(STextBlock).Text_Lambda([this]() { return Canvas->Status(); })]
                    + SHorizontalBox::Slot().AutoWidth()
                    [SNew(SButton).Text(LOCTEXT("Close", "关闭 [P]")).OnClicked_Lambda([this]() { OnClose.ExecuteIfBound(); return FReply::Handled(); })]
                ]
                + SVerticalBox::Slot().FillHeight(1)
                [SNew(SHorizontalBox)
                    + SHorizontalBox::Slot().AutoWidth().Padding(0, 0, 8, 0)
                    [SNew(SBox).WidthOverride(113)
                        [SNew(SVerticalBox)
                            + SVerticalBox::Slot().AutoHeight().Padding(0, 3, 0, 6)
                            [SNew(STextBlock).Text(LOCTEXT("Palette", "参数构件 · 拖入"))]
                            + SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 4)
                            [SNew(SLayoutPaletteItem).Kind(TEXT("door_wall")).Label(LOCTEXT("Door", "门"))]
                            + SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 4)
                            [SNew(SLayoutPaletteItem).Kind(TEXT("stairs")).Label(LOCTEXT("Stairs", "楼梯"))]
                            + SVerticalBox::Slot().AutoHeight().Padding(0, 0, 0, 4)
                            [SNew(SLayoutPaletteItem).Kind(TEXT("ramp")).Label(LOCTEXT("Ramp", "斜坡"))]
                            + SVerticalBox::Slot().AutoHeight()
                            [SNew(SLayoutPaletteItem).Kind(TEXT("window_wall")).Label(LOCTEXT("Window", "窗户"))]]]
                    + SHorizontalBox::Slot().FillWidth(1)[Canvas.ToSharedRef()]]
                + SVerticalBox::Slot().AutoHeight().Padding(0, 8, 0, 0)
                [SNew(STextBlock).Text(LOCTEXT("Help", "中心移动 · 圆环旋转 · 红／绿方块缩放 X／Y · 双击编辑参数 · Delete 删除 · Ctrl+Z 重置 · 中键平移"))]
            ]
        ];
    }

    virtual bool SupportsKeyboardFocus() const override { return true; }
    virtual FReply OnKeyDown(const FGeometry&, const FKeyEvent& Event) override
    {
        if (Event.GetKey() == EKeys::P)
        {
            if (!Event.IsRepeat()) OnClose.ExecuteIfBound();
            return FReply::Handled();
        }
        return Canvas->HandleKey(Event);
    }

private:
    static FText SnapLabel(int32 Value)
    {
        return FText::Format(LOCTEXT("SnapMeters", "{0} m"), FText::AsNumber(Value / 100.0));
    }
    static FText AngleLabel(int32 Value)
    {
        return FText::Format(LOCTEXT("AngleDegrees", "{0}°"), FText::AsNumber(Value));
    }
#if WITH_DEV_AUTOMATION_TESTS
    friend class FSTLiveLayoutSketchRuntimeTest;
#endif
    FSimpleDelegate OnClose;
    TSharedPtr<SSTLayoutCanvas> Canvas;
    TArray<TSharedPtr<int32>> SnapOptions;
    TArray<TSharedPtr<int32>> AngleOptions;
};

bool USTLiveLayoutSketchSubsystem::DoesSupportWorldType(EWorldType::Type WorldType) const
{
    return WorldType == EWorldType::Game || WorldType == EWorldType::PIE;
}

void USTLiveLayoutSketchSubsystem::OnWorldBeginPlay(UWorld& World)
{
    Super::OnWorldBeginPlay(World);
    const FString Package = UWorld::RemovePIEPrefix(World.GetOutermost()->GetName());
    // 只为独立工作台绑定平面图，保证编辑器菜单、蓝图与手工位移共用相同的参数目录。
    if (Package == TEXT("/Game/AI_layout/level/NewMap"))
    {
#if WITH_EDITOR
        // 白盒入口不安装城市文件桥。返回 UE 后直接 Play，旧执行器仍会在 BeginPlay 轮询空路径。
        // 只跳过这次 PIE 中未绑定的副本，编辑世界、城市启动入口和已接通的执行器都保持原样。
        if (World.WorldType == EWorldType::PIE && FParse::Param(FCommandLine::Get(), TEXT("LiveLayoutStudio")))
        {
            for (TActorIterator<AActor> It(&World); It; ++It)
            {
                if (It->GetClass()->GetPathName() != TEXT("/Game/AI_layout/level/BP_NewMapLayoutExecutor.BP_NewMapLayoutExecutor_C")) continue;
                const FStructProperty* Command = FindFProperty<FStructProperty>(It->GetClass(), TEXT("CommandFile"));
                if (Command && Command->Struct == FFilePath::StaticStruct() &&
                    Command->ContainerPtrToValuePtr<FFilePath>(*It)->FilePath.IsEmpty() &&
                    World.DestroyActor(*It, false, false))
                {
                    UE_LOG(LogTemp, Display, TEXT("LiveLayout NewMap PIE skipped unbound city executor"));
                }
            }
        }
#endif
        PlacementDirectory = FPaths::ProjectSavedDir() / TEXT("LiveLayout/NewMap");
    }
    if (!PlacementDirectory.IsEmpty()) SketchPath = PlacementDirectory / TEXT("sketch.json");
}

void USTLiveLayoutSketchSubsystem::Tick(float DeltaTime)
{
    if (SketchPath.IsEmpty()) return;
    APlayerController* Local = GetWorld()->GetFirstPlayerController();
    if (Local == Controller.Get() || !Local || !Local->IsLocalController()) return;
    UnbindPlayer();
    Controller = Local;
    Input = NewObject<UInputComponent>(this);
    Input->BindKey(EKeys::P, IE_Pressed, this, &USTLiveLayoutSketchSubsystem::TogglePanel);
    Local->PushInputComponent(Input);
}

TStatId USTLiveLayoutSketchSubsystem::GetStatId() const
{
    RETURN_QUICK_DECLARE_CYCLE_STAT(USTLiveLayoutSketchSubsystem, STATGROUP_Tickables);
}

void USTLiveLayoutSketchSubsystem::TogglePanel()
{
    if (Panel) { ClosePanel(); return; }
    UGameViewportClient* Viewport = GetWorld()->GetGameViewport();
    APlayerController* Local = Controller.Get();
    if (!Viewport || !Local) return;
    SAssignNew(Panel, SSTLiveLayoutPanel).World(GetWorld()).SketchPath(SketchPath).PlacementDirectory(PlacementDirectory)
        .OnClose(FSimpleDelegate::CreateUObject(this, &USTLiveLayoutSketchSubsystem::ClosePanel));
    Viewport->AddViewportWidgetContent(Panel.ToSharedRef(), 100);
    bPreviousMouseCursor = Local->bShowMouseCursor;
    Local->bShowMouseCursor = true;
    Local->SetInputMode(FInputModeUIOnly().SetWidgetToFocus(Panel).SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock));
}

void USTLiveLayoutSketchSubsystem::ClosePanel()
{
    if (!Panel) return;
    if (UGameViewportClient* Viewport = GetWorld()->GetGameViewport()) Viewport->RemoveViewportWidgetContent(Panel.ToSharedRef());
    if (APlayerController* Local = Controller.Get())
    {
        Local->bShowMouseCursor = bPreviousMouseCursor;
        Local->SetInputMode(FInputModeGameOnly());
    }
    Panel.Reset();
}

void USTLiveLayoutSketchSubsystem::UnbindPlayer()
{
    ClosePanel();
    if (Controller.IsValid() && Input) Controller->PopInputComponent(Input);
    Input = nullptr;
    Controller.Reset();
}

void USTLiveLayoutSketchSubsystem::OnWorldEndPlay(UWorld& World)
{
    UnbindPlayer();
    SketchPath.Reset();
    PlacementDirectory.Reset();
    Super::OnWorldEndPlay(World);
}

void USTLiveLayoutSketchSubsystem::Deinitialize()
{
    UnbindPlayer();
    Super::Deinitialize();
}

#if WITH_DEV_AUTOMATION_TESTS
/** 用 Slate 测试动作验证异步编译器回执，运行期间不阻塞游戏线程。 */
class FLayoutActionsLatent : public IAutomationLatentCommand
{
public:
    explicit FLayoutActionsLatent(TFunction<bool()> InTick) : Tick(MoveTemp(InTick)) {}
    bool Update() override { return Tick(); }
private:
    TFunction<bool()> Tick;
};

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FSTLiveLayoutSketchRuntimeTest, "ST.LiveLayout.Sketch",
    EAutomationTestFlags::ClientContext | EAutomationTestFlags::EditorContext | EAutomationTestFlags::EngineFilter)

bool FSTLiveLayoutSketchRuntimeTest::RunTest(const FString& Parameters)
{
    USTLiveLayoutSketchSubsystem* Subsystem = nullptr;
    for (const FWorldContext& Context : GEngine->GetWorldContexts())
    {
        UWorld* World = Context.World();
        USTLiveLayoutSketchSubsystem* Candidate = World ? World->GetSubsystem<USTLiveLayoutSketchSubsystem>() : nullptr;
        if (Candidate && Candidate->Input) { Subsystem = Candidate; break; }
    }
    if (!TestNotNull(TEXT("工作台本地输入已绑定"), Subsystem)) return false;
    const FInputKeyBinding* Binding = Subsystem->Input->KeyBindings.FindByPredicate([](const FInputKeyBinding& Entry)
    {
        return Entry.Chord.Key == EKeys::P && Entry.KeyEvent == IE_Pressed && Entry.KeyDelegate.IsBound();
    });
    if (!TestNotNull(TEXT("P 键委托"), Binding)) return false;
    const FString Report = FPaths::ConvertRelativePathToFull(FPaths::ProjectSavedDir() / TEXT("LiveLayout/SketchVerification"));
    IFileManager::Get().MakeDirectory(*Report, true);
    const FString TestSketch = Report / (FGuid::NewGuid().ToString(EGuidFormats::Digits) + TEXT(".json"));
    const FString Original = Subsystem->SketchPath;
    const FString OriginalDirectory = Subsystem->PlacementDirectory;
    const FString Fixture = FPlatformMisc::GetEnvironmentVariable(TEXT("ST_LAYOUT_TEST_PLACEMENT"));
    Subsystem->SketchPath = TestSketch;
    Subsystem->PlacementDirectory = Fixture;
    Binding->KeyDelegate.Execute(EKeys::P);
    Subsystem->SketchPath = Original;
    Subsystem->PlacementDirectory = OriginalDirectory;
    if (!TestTrue(TEXT("P 键显示平面图"), Subsystem->Panel.IsValid())) return false;
    const FGeometry Geometry = FGeometry::MakeRoot(FVector2D(1256, 630), FSlateLayoutTransform());
    const TSharedPtr<SSTLayoutCanvas> Canvas = Subsystem->Panel->Canvas;
    Canvas->Tick(Geometry, FPlatformTime::Seconds(), 0);
    TestTrue(TEXT("打开时中心等于玩家 XY"), Canvas->bHasPlayer && Canvas->Center.Equals(Canvas->PlayerPoint));
    TestTrue(TEXT("生成构件参与玩家高度的剖面"), Canvas->Footprints.ContainsByPredicate([](const FPlanFootprint& Item)
        { return Item.bGenerated && Item.Layer == 3; }));
    const int32 Before = Canvas->Footprints.Num();
    UStaticMesh* Cube = LoadObject<UStaticMesh>(nullptr, TEXT("/Engine/BasicShapes/Cube.Cube"));
    AStaticMeshActor* Probe = Subsystem->GetWorld()->SpawnActor<AStaticMeshActor>();
    if (TestNotNull(TEXT("动态剖切测试构件"), Probe) && TestNotNull(TEXT("基础方块网格"), Cube))
    {
        UStaticMeshComponent* Mesh = Probe->GetStaticMeshComponent();
        Mesh->SetMobility(EComponentMobility::Movable);
        Mesh->SetStaticMesh(Cube);
        Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        const FVector Location(Canvas->PlayerPoint.X + 500, Canvas->PlayerPoint.Y, Canvas->CutHeight);
        Probe->SetActorLocation(Location + FVector(0, 0, 400));
        Canvas->Tick(Geometry, Canvas->NextRefresh, 0);
        TestEqual(TEXT("忽略当前楼层上方构件"), Canvas->Footprints.Num(), Before);
        Probe->SetActorLocation(Location);
        Canvas->Tick(Geometry, Canvas->NextRefresh, 0);
        TestEqual(TEXT("打开期间构件移动后刷新剖面"), Canvas->Footprints.Num(), Before + 1);
    }
    if (Probe) Probe->Destroy();
    Canvas->RefreshScene();

    const TSet<FKey> Held{EKeys::LeftMouseButton};
    const TSet<FKey> Released;
    auto Stroke = [Canvas, Geometry, Held, Released](const FVector2D& From, const FVector2D& To)
    {
        Canvas->OnMouseButtonDown(Geometry, FPointerEvent(0, From, From, Held, EKeys::LeftMouseButton, 0, FModifierKeysState()));
        Canvas->OnMouseMove(Geometry, FPointerEvent(0, To, From, Held, EKeys::Invalid, 0, FModifierKeysState()));
        Canvas->OnMouseButtonUp(Geometry, FPointerEvent(0, To, From, Released, EKeys::LeftMouseButton, 0, FModifierKeysState()));
    };
    const FKeyEvent Enter(EKeys::Enter, FModifierKeysState(), 0, false, 0, 0);
    TestEqual(TEXT("缺省吸附为一米"), Canvas->GetSnap(), 100);
    for (int32 Choice : SnapChoicesCm)
    {
        Canvas->SetSnap(Choice);
        TestTrue(TEXT("七档吸附在正负坐标保持对称"), Canvas->Snap(FVector2D(Choice * 1.5, -Choice * 1.5))
            .Equals(FVector2D(Choice * 2, -Choice * 2)));
    }
    Canvas->SetSnap(100);
    if (!Fixture.IsEmpty())
    {
        const FString Id(TEXT("verify-moving"));
        FVector2D Initial;
        if (TestTrue(TEXT("模数墙的真实网格绑定到同一构件 ID"), Canvas->Placement.GetPosition(Id, Initial)))
        {
            Canvas->Choose(ESketchTool::Select);
            const auto Screen = [&](const FVector2D& Point) { return Canvas->ToScreen(Geometry, Point); };
            Stroke(Screen(Initial), Screen(Initial + FVector2D(207, 0)));
            const FVector2D Target = Initial + FVector2D(200, 0);
            FVector2D Moved;
            TestTrue(TEXT("拖动建筑落位吸附到一米"), Canvas->Placement.GetPosition(Id, Moved) && Moved.Equals(Target));
            TestTrue(TEXT("手工移动写入规划记录"), IFileManager::Get().FileExists(*(Fixture / TEXT("placement-edits.json"))));
            const int32 VisiblePieces = Canvas->Footprints.FilterByPredicate([&Id](const FPlanFootprint& Item)
                { return Item.ComponentId == Id; }).Num();
            TestEqual(TEXT("模数墙两块剖面跟随移动"), VisiblePieces, 2);
            if (AStaticMeshActor* Obstacle = Subsystem->GetWorld()->SpawnActor<AStaticMeshActor>())
            {
                UStaticMeshComponent* Mesh = Obstacle->GetStaticMeshComponent();
                Mesh->SetMobility(EComponentMobility::Movable);
                Mesh->SetStaticMesh(Cube);
                Mesh->SetCollisionProfileName(TEXT("BlockAll"));
                Obstacle->SetActorLocation(FVector(Target + FVector2D(200, 0), Canvas->CutHeight));
                Stroke(Screen(Target), Screen(Target + FVector2D(207, 0)));
                TestTrue(TEXT("阻挡碰撞时回退到最后一次位置"), Canvas->Placement.GetPosition(Id, Moved) && Moved.Equals(Target));
                Obstacle->Destroy();
            }
        }
    }
    Canvas->Choose(ESketchTool::Pen);
    Stroke({430, 260}, {470, 220});
    Stroke({605, 236}, {633, 264});
    Canvas->HandleKey(Enter);
    Canvas->Choose(ESketchTool::Rectangle);
    Stroke({465, 330}, {622, 438});
    Canvas->Choose(ESketchTool::Polygon);
    Stroke({680, 316}, {680, 316});
    Stroke({815, 330}, {815, 330});
    Stroke({756, 462}, {756, 462});
    Canvas->HandleKey(Enter);
    if (TestEqual(TEXT("三个绘图工具可在吸附模式下建图"), Canvas->Shapes.Num(), 3))
    {
        const FVector2D First = Canvas->Shapes[1].Points[0];
        const FVector2D Second = Canvas->Shapes[1].Points[1];
        TestTrue(TEXT("矩形角点吸附到一米"), Canvas->Snap(First).Equals(First) && Canvas->Snap(Second).Equals(Second));
        Canvas->Choose(ESketchTool::Select);
        const FVector2D Interior = Canvas->ToScreen(Geometry, (First + Second) * 0.5);
        Stroke(Interior, Interior + FVector2D(200 * Canvas->Zoom, 0));
        TestTrue(TEXT("草图拖动保留形状并按网格平移"), Canvas->Shapes[1].Points[0].Equals(First + FVector2D(200, 0))
            && Canvas->Shapes[1].Points[1].Equals(Second + FVector2D(200, 0)));
        const FKeyEvent UndoKey(EKeys::Z, FModifierKeysState(false, false, true, false, false, false, false, false, false), 0, false, 0, 0);
        Canvas->HandleKey(UndoKey);
        TestTrue(TEXT("撤销草图移动保留原图"), Canvas->Shapes[1].Points[0].Equals(First));
    }
    Canvas->SetSnap(20);
    const TSharedRef<SSTLayoutCanvas> Loaded = SNew(SSTLayoutCanvas).World(Subsystem->GetWorld()).SketchPath(TestSketch);
    TestEqual(TEXT("重新打开保留所选尺度"), Loaded->GetSnap(), 20);
    if (TestEqual(TEXT("重开后读取三个矢量"), Loaded->Shapes.Num(), 3))
    {
        TestTrue(TEXT("钢笔保留非零切线"), !Loaded->Shapes[0].Handles[0].IsNearlyZero());
        TestTrue(TEXT("矩形保留对角"), Loaded->Shapes[1].Tool == ESketchTool::Rectangle && Loaded->Shapes[1].Points.Num() == 2);
        TestTrue(TEXT("多边形保留顶点"), Loaded->Shapes[2].Tool == ESketchTool::Polygon && Loaded->Shapes[2].Points.Num() == 3);
    }
    if (Fixture.IsEmpty())
    {
        FScreenshotRequest::RequestScreenshot(Report / TEXT("section.png"), true, false);
        return true;
    }
    for (TActorIterator<AActor> Actor(Subsystem->GetWorld()); Actor; ++Actor)
    {
        const FStructProperty* Command = FindFProperty<FStructProperty>(Actor->GetClass(), TEXT("CommandFile"));
        const FStructProperty* Receipt = FindFProperty<FStructProperty>(Actor->GetClass(), TEXT("ReceiptFile"));
        if (!Command || !Receipt || Command->Struct != FFilePath::StaticStruct() || Receipt->Struct != FFilePath::StaticStruct()) continue;
        Command->ContainerPtrToValuePtr<FFilePath>(*Actor)->FilePath = Fixture / TEXT("command.json");
        Receipt->ContainerPtrToValuePtr<FFilePath>(*Actor)->FilePath = Fixture / TEXT("receipt.json");
    }
    const double Deadline = FPlatformTime::Seconds() + 55;
    ADD_LATENT_AUTOMATION_COMMAND(FLayoutActionsLatent([this, Canvas, Geometry, Stroke, Fixture, Report, Deadline,
        Step = 0, PlacedId = FString()]() mutable
    {
        if (FPlatformTime::Seconds() > Deadline)
        {
            AddError(TEXT("等待 Layout 重建超时：") + Canvas->Message.ToString());
            return true;
        }
        if (Canvas->EditClient.IsPending()) return false;
        Canvas->RefreshScene();
        const FString Wall(TEXT("verify-moving"));
        FVector2D Position, Size;
        double Yaw;
        if (Step == 0)
        {
            Canvas->SetSnap(100);
            Canvas->SetAngleSnap(15);
            Canvas->bLastWasSketch = false;
            Canvas->Rebuild();
        }
        else if (Step == 1)
        {
            if (!TestTrue(TEXT("Rebuild 撤销手工移动并重建实体"), Canvas->Placement.GetPosition(Wall, Position)
                && Position.Equals(FVector2D(40900, 6800)))) return true;
            Canvas->Choose(ESketchTool::Select);
            Canvas->SelectedComponent = Wall;
            const FVector2D Handle(53 / Canvas->Zoom, 0);
            Stroke(Canvas->ToScreen(Geometry, Position + Handle), Canvas->ToScreen(Geometry, Position + Handle.GetRotated(43)));
        }
        else if (Step == 2)
        {
            if (!TestTrue(TEXT("旋转圆环对齐 45 度且蓝图已回执"), Canvas->Placement.GetDefinition(Wall, Size, Yaw).IsValid()
                && FMath::IsNearlyEqual(Yaw, 45.0))) return true;
            Canvas->Placement.GetPosition(Wall, Position);
            const FVector2D Handle = FVector2D(35 / Canvas->Zoom, 0).GetRotated(Yaw);
            const FVector2D Offset = FVector2D(107, 0).GetRotated(Yaw);
            Stroke(Canvas->ToScreen(Geometry, Position + Handle), Canvas->ToScreen(Geometry, Position + Handle + Offset));
        }
        else if (Step == 3)
        {
            if (!TestTrue(TEXT("X 缩放对齐并保持 Y 尺寸"), Canvas->Placement.GetDefinition(Wall, Size, Yaw).IsValid()
                && Size.Equals(FVector2D(400, 30)))) return true;
            const TSharedRef<FLayoutPaletteDrag> Drag = MakeShared<FLayoutPaletteDrag>();
            Drag->Kind = TEXT("ramp");
            const FVector2D Pixel = Canvas->ToScreen(Geometry, FVector2D(42153, 6670));
            const TSet<FKey> Buttons;
            const FPointerEvent Pointer(0, Pixel, Pixel, Buttons, EKeys::LeftMouseButton, 0, FModifierKeysState());
            Canvas->OnDrop(Geometry, FDragDropEvent(Pointer, Drag));
        }
        else if (Step == 4)
        {
            PlacedId = Canvas->SelectedComponent;
            if (!TestTrue(TEXT("斜坡拖入后以网格落位"), PlacedId.StartsWith(TEXT("layout-"))
                && Canvas->Placement.GetPosition(PlacedId, Position) && Position.Equals(FVector2D(42200, 6700)))) return true;
            const FPlanFootprint* Slope = Canvas->Footprints.FindByPredicate([&PlacedId](const FPlanFootprint& Item)
                { return Item.ComponentId == PlacedId; });
            if (!TestNotNull(TEXT("斜坡参与当前层剖面"), Slope)) return true;
            FVector2D Hit = FVector2D::ZeroVector;
            for (const FVector2D& Vertex : Slope->Outline) Hit += Vertex;
            const FVector2D Pixel = Canvas->ToScreen(Geometry, Hit / Slope->Outline.Num());
            const TSet<FKey> Buttons{EKeys::LeftMouseButton};
            Canvas->OnMouseButtonDoubleClick(Geometry, FPointerEvent(0, Pixel, Pixel, Buttons, EKeys::LeftMouseButton, 0, FModifierKeysState()));
            const TSharedPtr<SWindow> Dialog = Canvas->ParameterDialog.Pin();
            if (!TestTrue(TEXT("双击斜坡显示构件参数窗口"), Dialog && Dialog->GetTitle().ToString() == PlacedId)) return true;
            Dialog->RequestDestroyWindow();
            const TSharedRef<FJsonObject> Fields = MakeShared<FJsonObject>();
            const TSharedRef<FJsonObject> Values = MakeShared<FJsonObject>();
            Values->SetNumberField(TEXT("heightCm"), 130);
            Fields->SetObjectField(TEXT("values"), Values);
            Canvas->StartEdit(TEXT("parameters"), true, Fields);
        }
        else if (Step == 5)
        {
            const TSharedPtr<const FJsonObject> Definition = Canvas->Placement.GetDefinition(PlacedId, Size, Yaw);
            const TArray<TSharedPtr<FJsonValue>>* Stored;
            if (!TestTrue(TEXT("斜坡参数修改持久化并重建"), Definition && Definition->TryGetArrayField(TEXT("sizeCm"), Stored)
                && (*Stored)[2]->AsNumber() == 130)) return true;
            Canvas->DeleteSelection();
        }
        else if (Step == 6)
        {
            if (!TestFalse(TEXT("删除后清除实体"), Canvas->Placement.GetPosition(PlacedId, Position))) return true;
            Canvas->Rebuild();
        }
        else
        {
            TestTrue(TEXT("Rebuild 恢复刚删除的斜坡"), Canvas->Placement.GetPosition(PlacedId, Position));
            FScreenshotRequest::RequestScreenshot(Report / TEXT("gizmo.png"), true, false);
            return true;
        }
        if (!Canvas->EditClient.IsPending())
        {
            AddError(TEXT("Layout 动作未提交：") + Canvas->Message.ToString());
            return true;
        }
        ++Step;
        return false;
    }));
    return true;
}
#endif

#undef LOCTEXT_NAMESPACE


bool USTLayoutProjectLibrary::VerifySketchInPlay()
{
#if WITH_DEV_AUTOMATION_TESTS
    // 编辑器的自动化会先结束 PIE，直接在当前播放世界运行已有的同步检查。
    class FStandaloneSketchCheck : public FSTLiveLayoutSketchRuntimeTest
    {
    public:
        FStandaloneSketchCheck() : FSTLiveLayoutSketchRuntimeTest(TEXT("LiveLayout59SketchVerification")) {}
        using FSTLiveLayoutSketchRuntimeTest::RunTest;
    };
    FStandaloneSketchCheck Test;
    const bool bCompleted = Test.RunTest(FString());
    FAutomationTestExecutionInfo Result;
    Test.GetExecutionInfo(Result);
    for (const FAutomationExecutionEntry& Entry : Result.GetEntries())
    {
        UE_LOG(LogTemp, Display, TEXT("LevelLayout sketch verification: %s"), *Entry.Event.Message);
    }
    return bCompleted && !Test.HasAnyErrors();
#else
    return false;
#endif
}
