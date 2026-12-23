#include "LLUI.h"
#include "Brushes/SlateImageBrush.h"
#include "Brushes/SlateRoundedBoxBrush.h"
#include "Brushes/SlateColorBrush.h"
#include "Interfaces/IPluginManager.h"
#include "Widgets/Images/SImage.h"

namespace LLUI
{
    FSlateFontInfo Font(float Size,bool Bold,int Spacing)
    {
        const FName Family(Bold?TEXT("Bold"):TEXT("Regular"));
        auto Info=FCoreStyle::GetDefaultFontStyle(Family,Size);
#if PLATFORM_WINDOWS
        // 与旧版一致地优先使用本机的微软雅黑。字体仅在本机读取，不复制或随插件分发。
        static const auto Local=[]() -> TSharedPtr<const FCompositeFont>
        {
            const FString System=FPlatformMisc::GetEnvironmentVariable(TEXT("WINDIR"));
            if(System.IsEmpty())return {};
            const FString Normal=System/TEXT("Fonts/msyh.ttc"),Strong=System/TEXT("Fonts/msyhbd.ttc");
            if(!FPaths::FileExists(Normal) || !FPaths::FileExists(Strong))return {};
            auto Face=MakeShared<FCompositeFont>();
            Face->DefaultTypeface.AppendFont(TEXT("Regular"),Normal,EFontHinting::Default,EFontLoadingPolicy::LazyLoad);
            Face->DefaultTypeface.AppendFont(TEXT("Bold"),Strong,EFontHinting::Default,EFontLoadingPolicy::LazyLoad);
            return Face;
        }();
        if(Local && Size>=9.f)Info=FSlateFontInfo(Local,Size,Family);
#endif
        Info.LetterSpacing=Spacing;
        return Info;
    }

    const FScrollBarStyle* ScrollStyle()
    {
        static const FScrollBarStyle Style=FScrollBarStyle()
            .SetNormalThumbImage(FSlateColorBrush(RGB(TEXT("828282"))))
            .SetHoveredThumbImage(FSlateColorBrush(Muted)).SetDraggedThumbImage(FSlateColorBrush(Ink))
            .SetThickness(5);
        return &Style;
    }

    const FEditableTextBoxStyle* EntryStyle()
    {
        static const FEditableTextBoxStyle Style=FEditableTextBoxStyle()
            .SetBackgroundImageNormal(FSlateRoundedBoxBrush(Paper,0.f,RGB(TEXT("525252")),1.f))
            .SetBackgroundImageHovered(FSlateRoundedBoxBrush(Paper,0.f,Mid,1.f))
            .SetBackgroundImageFocused(FSlateRoundedBoxBrush(Paper,0.f,Ink,1.5f))
            .SetBackgroundImageReadOnly(FSlateRoundedBoxBrush(Well,0.f,Rule,1.f))
            .SetTextStyle(FTextBlockStyle().SetFont(Font(10,false)).SetColorAndOpacity(Ink).SetHighlightColor(Signal))
            .SetBackgroundColor(FLinearColor::White).SetForegroundColor(Ink).SetFocusedForegroundColor(Ink).SetReadOnlyForegroundColor(Muted)
            .SetScrollBarStyle(*ScrollStyle()).SetPadding(FMargin(7,7));
        return &Style;
    }

    FLLWidget Label(FString Str,float Size,FLinearColor Color,bool Bold,int Spacing)
    {
        return SNew(STextBlock).Font(Font(Size,Bold,Spacing)).Text(FText::FromString(Str)).ColorAndOpacity(Color);
    }

    FLLWidget Dynamic(FTextValue Str,float Size,FLinearColor Color,bool Bold)
    {
        return SNew(STextBlock).Font(Font(Size,Bold)).Clipping(EWidgetClipping::ClipToBounds)
            .OverflowPolicy(ETextOverflowPolicy::Ellipsis).Text_Lambda([Str]{return FText::FromString(Str());}).ColorAndOpacity(Color);
    }

    FLLWidget Hint(FTextValue Str,FLinearColor Color)
    {
        return SNew(STextBlock).Font(Font(9.5f,false)).AutoWrapText(true).LineHeightPercentage(1.25f)
            .Text_Lambda([Str]{return FText::FromString(Str());}).ColorAndOpacity(Color);
    }

    FLLWidget Tile(FLinearColor Color,FLLWidget Body,FMargin Inset)
    {
        return SNew(SBorder).BorderImage(Brush()).BorderBackgroundColor(Color).Padding(Inset)[Body];
    }

    FLLWidget When(FState Visible,FLLWidget Content)
    {
        return SNew(SBox).Visibility_Lambda([Visible]{return Visible()?EVisibility::SelfHitTestInvisible:EVisibility::Collapsed;})[Content];
    }

    FLLWidget Bar(float W,float H,FLinearColor Color)
    {
        return SNew(SBox).WidthOverride(W).HeightOverride(H)[Tile(Color,SNew(SSpacer))];
    }

    FLLWidget HorizontalRule(FLinearColor Color)
    {
        return SNew(SBox).HeightOverride(1)[Tile(Color,SNew(SSpacer))];
    }

    FLLWidget Note(FLLWidget Content)
    {
        return Tile(Ink,Tile(Signal,Content,FMargin(10,9)),FMargin(1));
    }

    FLLWidget Pair(FLLWidget A,FLLWidget B)
    {
        return SNew(SHorizontalBox)
            +SHorizontalBox::Slot().FillWidth(1).Padding(0,2,2.5f,2)[A]
            +SHorizontalBox::Slot().FillWidth(1).Padding(2.5f,2,0,2)[B];
    }

    FLLWidget Scroll(FLLWidget Content,FMargin Inset)
    {
        return SNew(SScrollBox).ScrollBarStyle(ScrollStyle()).ScrollBarThickness(FVector2f(5,5)).ScrollBarPadding(FMargin(0,1,1,1))
            .ConsumeMouseWheel(EConsumeMouseWheel::Always)
            +SScrollBox::Slot().Padding(Inset)[Content];
    }

    // 图形来自工作台自己的标志、导航和白盒工具。以插件相对路径装载，按 DPI 栅格化。
    static const FSlateBrush* Vector(const FString& Name,float W,float H)
    {
        static const FString Folder=IPluginManager::Get().FindPlugin(TEXT("LiveLayout"))->GetBaseDir()/TEXT("Resources/Workbench");
        static TMap<FString,TUniquePtr<FSlateVectorImageBrush>> Icons;
        auto& Item=Icons.FindOrAdd(FString::Printf(TEXT("%s-%g-%g"),*Name,W,H));
        if(!Item)Item=MakeUnique<FSlateVectorImageBrush>(Folder/(Name+TEXT(".svg")),FVector2f(W,H));
        return Item.Get();
    }

    FLLWidget LiveIcon(FTextValue Name,float Size,FLinearColor Tint)
    {
        return SNew(SImage).Image_Lambda([Name,Size]{return Vector(Name(),Size,Size);}).ColorAndOpacity(Tint);
    }

    FLLWidget Icon(FString Name,float Size,FLinearColor Tint)
    {
        return SNew(SImage).Image(Vector(Name,Size,Size)).ColorAndOpacity(Tint);
    }

    // 共用直角矩形面板，避免与分栏的细线网格断开。
    static FLLWidget ClippedPlate(TAttribute<FSlateColor> Tint,FLLWidget Body,FMargin Inset)
    {
        return SNew(SBorder).BorderImage(Brush()).BorderBackgroundColor(Tint).Padding(Inset)[Body];
    }

    FLLWidget Bevel(FLinearColor Color,FLLWidget Body,FMargin Inset)
    {
        return ClippedPlate(FSlateColor(Color),Body,Inset);
    }

    FLLWidget Section(FString Name,FString Tag)
    {
        return SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(0,0,6,0)
                [Bar(7,7,Ink)]
            +SHorizontalBox::Slot().FillWidth(1).VAlign(VAlign_Center)[Label(Name,11.5f,Ink,true,-15)]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)[SNew(STextBlock).Font(FCoreStyle::GetDefaultFontStyle(TEXT("Mono"),8)).Text(FText::FromString(Tag)).ColorAndOpacity(Ink)];
    }

    FLLWidget Brand()
    {
        return SNew(SHorizontalBox)
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center)
                [SNew(SImage).Image(Vector(TEXT("Target"),30,30)).ColorAndOpacity(Ink)]
            +SHorizontalBox::Slot().AutoWidth().VAlign(VAlign_Center).Padding(10,0,9,0)
            [SNew(SVerticalBox)
                +SVerticalBox::Slot().AutoHeight()[Label(TEXT("观察边界"),14,Ink,true,-20)]
                +SVerticalBox::Slot().AutoHeight().Padding(1,1,0,0)[Label(TEXT("LL / 01     STUDIO"),7.5f,Ink,true,80)]];
    }

    FLLWidget BrandStripe()
    {
        return Bar(138,3,Ink);
    }

    FLLWidget Button(FString Name,FAction Action,EFace Face,FState Active,FString Art,FString Key,FString Tip,FString Id)
    {
        auto B=SNew(SButton).ButtonStyle(FCoreStyle::Get(),"NoBorder").ContentPadding(0).IsFocusable(false)
            .HAlign(HAlign_Fill).VAlign(VAlign_Fill).Cursor(EMouseCursor::Hand)
            .OnClicked_Lambda([Action]{Action();return FReply::Handled();});
        B->SetTag(FName(*(Id.IsEmpty()?Name:Id)));
        if(!Tip.IsEmpty()) B->SetToolTipText(FText::FromString(Tip));
        const TWeakPtr<SButton> Weak=B;
        auto Over=[Weak]{auto W=Weak.Pin();return W && W->IsHovered();};
        auto Bg=[Face,Active,Over,Weak]() -> FSlateColor
        {
            const bool Selected=Active(), Hovered=Over();
            const auto W=Weak.Pin();
            const bool Down=W && W->IsPressed();
            if(Face==Nav || Face==Header || Face==DarkIcon || Face==Dock)
                return Selected?Ink:Hovered?Hover:Paper;
            if(Face==AgentEntry) return Selected?On:Hovered?Divider:Ink;
            if(Face==ToolIcon) return Selected?Signal:Hovered?Divider:Ink;
            if(Face==Dark) return Hovered?Divider:Coal;
            if(Face==Primary || Face==RunEntry) return Down?Olive:Hovered?Hot:Signal;
            if(Face==Minor) return Hovered?Divider:Coal;
            if(Face==TreeItem) return Selected?Olive:Hovered?Hover:Soft;
            if(Face==Flag) return Selected?Down?Hot:Signal:Hovered?Hover:Soft;
            if(Selected)return Hovered?Coal:Ink;
            if(Down)return Well;
            if(Hovered)return Hover;
            if(Face==ToolTile) return Soft;
            if(Face==Segment) return Well;
            return Paper;
        };
        auto Fg=[Face,Active,Over]() -> FSlateColor
        {
            if(Face==Dock || Face==Nav || Face==Header || Face==DarkIcon)return Active()?Signal:Ink;
            if(Face==ToolIcon)return Active()?Ink:Paper;
            if(Face==Flag || Face==TreeItem || Face==Primary || Face==RunEntry)return Ink;
            if(Active())return Signal;
            if(Face==AgentEntry || Face==Dark || Face==Minor)return Paper;
            if(Face==Flat || Face==Segment)return Over()?Ink:Muted;
            return Ink;
        };
        const bool TileItem=Face==ToolTile || Face==TreeItem;
        const bool AlignLeft=TileItem || Face==DropItem;
        const bool IconOnly=Name.IsEmpty();
        const float ArtSize=Face==Nav || Face==DarkIcon || Face==Flat?18.f:Face==ToolTile?17.f:16.f;
        float Height=32;
        float Pad=7;
        float Size=10;
        switch(Face)
        {
        case Nav: Height=58;Pad=9;Size=11;break;
        case Dock:Height=43;Pad=1;Size=10.5f;break;
        case DropItem:Height=36;Pad=9;break;
        case ToolTile:Height=36;Pad=7;Size=9.5f;break;
        case ToolIcon:Height=33;Pad=0;break;
        case Compact:Height=26;Pad=6;Size=9;break;
        case Minor:Height=20;Pad=8;Size=8.5f;break;
        case Flat:case Ribbon:case Segment:case DarkIcon:Height=30;Pad=6;Size=9.5f;break;
        case AgentEntry:Height=32;Pad=10;Size=9;break;
        case Header:Height=32;Pad=9;break;
        case RunEntry:Height=32;Pad=10;break;
        default:break;
        }
        auto Row=SNew(SHorizontalBox);
        const bool Trailing=Art==TEXT("Down");
        auto AddIcon=[&]
        {
            if(Art.IsEmpty())return;
            Row->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(Trailing?7:0,0,IconOnly||Trailing?0:Face==Nav?8:6,0)
            [SNew(SImage).Image(Vector(Art,Trailing?12.f:ArtSize,Trailing?12.f:ArtSize)).ColorAndOpacity_Lambda([Face,Fg]
            {
                return Face==AgentEntry?FSlateColor(Signal):Fg();
            })];
        };
        if(!Trailing)AddIcon();
        if(!IconOnly)
        {
            auto Text=SNew(STextBlock).Text(FText::FromString(Name)).Font(Font(Size,Face!=White && Face!=Compact && Face!=DropItem && Face!=Ribbon,Face==AgentEntry?60:0))
                .Clipping(EWidgetClipping::ClipToBounds).OverflowPolicy(ETextOverflowPolicy::Ellipsis).ColorAndOpacity_Lambda(Fg);
            if(AlignLeft)Row->AddSlot().FillWidth(1).VAlign(VAlign_Center)[Text];
            else Row->AddSlot().AutoWidth().VAlign(VAlign_Center)[Text];
        }
        if(Trailing)AddIcon();
        if(!Key.IsEmpty() && !(Face==ToolTile && Name.Len()==4))
            Row->AddSlot().AutoWidth().VAlign(VAlign_Center).Padding(6,0,0,0)
                [SNew(STextBlock).Font(Font(8.5f)).Text(FText::FromString(Key)).ColorAndOpacity_Lambda([Active,Face]{
                    return FSlateColor(Face==RunEntry?Coal:Active() && Face!=TreeItem?Signal:Muted);})];

        auto Content=SNew(SBox).HAlign(AlignLeft?HAlign_Fill:HAlign_Center).VAlign(VAlign_Center)
            .Padding(FMargin(Pad,0))[Row];
        auto FaceBox=SNew(SBorder).BorderImage(Brush()).BorderBackgroundColor_Lambda(Bg).Padding(0)[Content];
        FLLWidget Body=FaceBox;
        if(Face==RunEntry)Body=ClippedPlate(TAttribute<FSlateColor>::CreateLambda(Bg),Content,FMargin(0));
        if(Face==White || Face==Ribbon || Face==Compact || Face==AgentEntry || Face==RunEntry)
        {
            Body=SNew(SBorder).BorderImage(Brush()).Padding(1).BorderBackgroundColor_Lambda([Active,Over,Face]{
                if(Face==AgentEntry)return Active()?Signal:Over()?Steel:Muted;
                return Active()?Ink:Over()?Mid:Rule;
            })[FaceBox];
        }
        if(TileItem || Face==Nav || Face==Dock)
        {
            auto Layers=SNew(SOverlay)+SOverlay::Slot()[Body];
            auto Marker=When(Active,TileItem?FLLWidget(SNew(SBox).WidthOverride(3)[Tile(Signal,SNew(SSpacer))]):
                FLLWidget(SNew(SBox).HeightOverride(3)[Tile(Signal,SNew(SSpacer))]));
            if(TileItem)Layers->AddSlot().HAlign(HAlign_Left)[Marker];
            else Layers->AddSlot().VAlign(VAlign_Bottom)[Marker];
            Body=Layers;
        }
        B->SetContent(Body);
        return SNew(SBox).MinDesiredHeight(Height).Clipping(EWidgetClipping::ClipToBounds)[B];
    }

    FLLWidget Pin(FString Id,FString Art,FString Tip,FAction Action,EFace Face,FState Active)
    {
        return SNew(SBox).WidthOverride(Face==ToolIcon?37:32)[Button({},Action,Face,Active,Art,{},Tip,Id)];
    }
}
