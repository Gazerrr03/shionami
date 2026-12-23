#pragma once

#include "LLSession.h"
#include "Editor.h"
#include "Engine/World.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Input/SEditableTextBox.h"
#include "Widgets/Text/STextBlock.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SScrollBox.h"
#include "Widgets/SOverlay.h"
#include "Styling/CoreStyle.h"
#include "Rendering/DrawElements.h"

/** 观察边界的原生 Slate 主题。只作用于插件控件，不改引擎或宿主的全局样式。 */
namespace LLUI
{
    using FLLWidget = TSharedRef<SWidget>;
    using FState = TFunction<bool()>;
    using FAction = TFunction<void()>;
    using FTextValue = TFunction<FString()>;
    inline FLinearColor RGB(const TCHAR* Code) { return FLinearColor::FromSRGBColor(FColor::FromHex(Code)); }
    // GD/01 的混凝土灰、黑色结构线和荧光黄绿只用于界面，预览框使用独立的操作色。
    inline const FLinearColor Ink=RGB(TEXT("0A0A0A")), Coal=RGB(TEXT("212121")), Signal=RGB(TEXT("D9FF00")),
        Muted=RGB(TEXT("454545")), Rule=Ink, Well=RGB(TEXT("C7C7C7")), Paper=RGB(TEXT("D8D8D8")),
        Shell=Paper, Soft=RGB(TEXT("E5E5E5")), Pale=Paper, Steel=RGB(TEXT("C8C8C8")),
        Divider=RGB(TEXT("333333")), Mid=RGB(TEXT("707070")), Hover=RGB(TEXT("F7F7F7")), Hot=RGB(TEXT("E8FF61")),
        Olive=RGB(TEXT("E9FA8D")), On=Ink, Clear=FLinearColor::Transparent;
    inline const FSlateBrush* Brush() { return FCoreStyle::Get().GetBrush("WhiteBrush"); }

    FSlateFontInfo Font(float Size,bool Bold=true,int Spacing=0);
    const FEditableTextBoxStyle* EntryStyle();
    const FScrollBarStyle* ScrollStyle();
    FLLWidget Label(FString Str,float Size=10,FLinearColor Color=Ink,bool Bold=true,int Spacing=0);
    FLLWidget Dynamic(FTextValue Str,float Size=10,FLinearColor Color=Ink,bool Bold=false);
    FLLWidget Hint(FTextValue Str,FLinearColor Color=Muted);
    FLLWidget Tile(FLinearColor Color,FLLWidget Body,FMargin Inset=FMargin(0));
    FLLWidget Bevel(FLinearColor Color,FLLWidget Body,FMargin Inset=FMargin(0));
    FLLWidget Bar(float W,float H,FLinearColor Color);
    FLLWidget HorizontalRule(FLinearColor Color=Rule);
    FLLWidget LiveIcon(FTextValue Name,float Size=16,FLinearColor Tint=Ink);
    FLLWidget Icon(FString Name,float Size=16,FLinearColor Tint=Ink);
    FLLWidget Section(FString Name,FString Tag);
    FLLWidget Note(FLLWidget Content);
    FLLWidget Brand();
    FLLWidget BrandStripe();
    FLLWidget Pair(FLLWidget A,FLLWidget B);
    FLLWidget When(FState Visible,FLLWidget Content);
    FLLWidget Scroll(FLLWidget Content,FMargin Inset=FMargin(15,15,12,18));

    // 顶栏、分栏标签、画布与属性操作共用悬停、按下、选中和提示行为。
    enum EFace { White, Dark, Primary, ToolTile, ToolIcon, Nav, Dock, Header, AgentEntry, RunEntry,
        Flat, Ribbon, Segment, DropItem, Compact, Minor, Flag, TreeItem, DarkIcon };
    FLLWidget Button(FString Name,FAction Action,EFace Face=White,FState Active=[]{return false;},
        FString Art={},FString Key={},FString Tip={},FString Id={});
    FLLWidget Pin(FString Id,FString Art,FString Tip,FAction Action,EFace Face=Flat,FState Active=[]{return false;});
}
