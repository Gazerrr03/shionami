#include "LLUI.h"
#include "PropertyCustomizationHelpers.h"
#include "Materials/MaterialInterface.h"
#include "Misc/PackageName.h"

/** 交付面板只在编辑世界开放。先出来源清单，第二次显式操作才写入资产。 */
TSharedRef<SWidget> FLLSession::FinishTools()
{
    using namespace LLUI;
    auto L=SNew(SVerticalBox);
    auto Add=[&](FLLWidget Widget,int Gap=4)
    {
        L->AddSlot().AutoHeight().Padding(0,Gap,0,0)[Widget];
    };
    auto Words=[](TFunction<FString()> Value)
    {
        return SNew(STextBlock).Font(FCoreStyle::GetDefaultFontStyle("Regular",10))
            .AutoWrapText(true).WrappingPolicy(ETextWrappingPolicy::AllowPerCharacterWrapping)
            .Text_Lambda([Value]{return FText::FromString(Value());}).ColorAndOpacity(LLUI::Ink);
    };
    Add(Section(TEXT("交给 UE 深化"),TEXT("NATIVE")),0);
    Add(Tile(Ink,Dynamic([this]{return FString::Printf(TEXT("已选  %d  件    /    当前关卡"),Native.Selection.Num());},10,Signal,true),FMargin(9)),12);
    Add(Label(TEXT("点击选取  ·  Ctrl 加选或移除"),9,Muted,false),7);
    Add(Pair(Button(TEXT("全选白盒"),[this]{Native.SelectAll(*this);}),Button(TEXT("取消选择"),[this]{Native.Clear();Native.Selection.Reset();Chosen.Invalidate();})));
    Add(Section(TEXT("静态网格目录"),TEXT("PATH")),16);
    Add(SNew(SEditableTextBox).Style(EntryStyle()).Text_Lambda([this]{return FText::FromString(Native.Directory);})
        .OnTextCommitted_Lambda([this](const FText& V,ETextCommit::Type Type)
        {
            if(Type!=ETextCommit::OnCleared && Native.Directory!=V.ToString().TrimStartAndEnd())
            {Native.Clear();Native.Directory=V.ToString().TrimStartAndEnd();}
        }),8);
    Add(Section(TEXT("覆盖材质"),TEXT("OPTION")),16);
    Add(SNew(SObjectPropertyEntryBox).AllowedClass(UMaterialInterface::StaticClass()).AllowClear(true)
        .DisplayThumbnail(false).DisplayBrowse(false).DisplayUseSelected(true)
        .ObjectPath_Lambda([this]{return Native.Material.ToSoftObjectPath().ToString();})
        .OnObjectChanged_Lambda([this](const FAssetData& Asset)
        {
            Native.Clear();
            Native.Material=Asset.IsValid()?Cast<UMaterialInterface>(Asset.GetAsset()):nullptr;
        }),8);
    Add(Label(TEXT("留空会沿用每一件的原始材质"),9,Muted,false),5);
    Add(Button(TEXT("预览发布清单"),[this]
    {
        Native.Prepare(*this,Native.Selection);
        Report(Native.Message);
    },Dark),12);
    Add(Tile(Well,Words([this]{return Native.Description();}),FMargin(10)),7);
    Add(Pair(Button(TEXT("上一件"),[this]{Native.Move(-1);}),Button(TEXT("下一件"),[this]{Native.Move(1);})));
    Add(Button(TEXT("并排对照"),[this]{Native.Compare(*this);},White,[this]{return Native.bCompare;}));
    Add(SNew(SBox).Visibility_Lambda([this]{return Native.bFromTool?EVisibility::Visible:EVisibility::Collapsed;})
        [Button(TEXT("授权本次 MCP 发布"),[this]
        {
            if(Native.Ticket.IsEmpty() || !Native.bFromTool || Native.bDone)return;
            Native.bApproved=true;Report(TEXT("仅授权已预览清单，等待 MCP 提交"));
        },Primary)]);
    Add(SNew(SBox).Visibility_Lambda([this]{return !Native.bFromTool?EVisibility::Visible:EVisibility::Collapsed;})
        [Button(TEXT("确认创建资产并替换"),[this]{Native.Publish(*this,Native.Ticket);Report(Native.Message);},Primary)]);
    Add(Button(TEXT("从原生件恢复白盒"),[this]{Native.Restore(*this);Report(Native.Message);}));
    Add(Words([]{return FString(TEXT("资产写入 Content。撤销只还原场景，保留磁盘资产。\n确认后仍需保存关卡。未转换的白盒继续依赖插件。"));}),12);
    return L;
}
