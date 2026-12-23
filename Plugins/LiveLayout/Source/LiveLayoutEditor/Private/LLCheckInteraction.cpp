#include "LLSession.h"
#include "AssetCompilingManager.h"
#include "Components/DynamicMeshComponent.h"
#include "Editor.h"
#include "EditorViewportClient.h"
#include "Engine/World.h"
#include "Framework/Application/SlateApplication.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Layout/WidgetPath.h"
#include "SceneView.h"
#include "Widgets/Input/SEditableTextBox.h"

namespace
{
    /** 仅测试副本查询本插件的可见控件。输入交给离屏窗口自己的 Slate 路由，不操作系统桌面。 */
    TSharedPtr<SWidget> LocateLLControl(TSharedRef<SWidget> Parent,FName Label)
    {
        if(!Parent->GetVisibility().IsVisible())return {};
        if(Parent->GetTag()==Label)return Parent;
        auto* Children=Parent->GetChildren();
        for(int I=0;I<Children->Num();++I)
            if(auto Found=LocateLLControl(Children->GetChildAt(I),Label))return Found;
        return {};
    }
}

void FLLSession::CheckInteraction()
{
    if(!bQA || !FApp::IsUnattended() || !FParse::Param(FCommandLine::Get(),TEXT("RenderOffscreen")) ||
        !FPaths::ConvertRelativePathToFull(FPaths::ProjectDir()).Contains(TEXT("/Saved/Temp/LLStudioQA/")) ||
        (!Panel && Suite!=TEXT("ReturnUE")) || QAFrames<5)return;
    const bool bTestingMarkers=Suite==TEXT("CourseTools") && Stage>=16 && Stage<=18;
    if(Timer<(bTestingMarkers?.075f:.35f))return;
    auto& App=FSlateApplication::Get();
    auto* P=Walker.Get();
    auto Fail=[&](FString Why)
    {
        Capture(TEXT("ui-failure"));
        TestExit(false,FString::Printf(TEXT("Slate stage %d %s %s"),Stage,*Why,*Notice));
    };
    auto Advance=[&](int To){Stage=To;QAFrames=0;Timer=0;};
    auto Label=[](const TCHAR* Text){return FName(Text);};
    auto Mouse=[&](FVector2D Point,int Phase,FVector2D Prior=FVector2D::ZeroVector,FKey Pressed=EKeys::LeftMouseButton)
    {
        auto Path=App.LocateWindowUnderMouse(Point,App.GetInteractiveTopLevelWindows(),true);
        if(!Path.IsValid()){UE_LOG(LogTemp,Warning,TEXT("LLQA no widget at %s"),*Point.ToString());return false;}
        auto Hit=Path.GetLastWidget();
        UE_LOG(LogTemp,Display,TEXT("LLQA pointer %d %s %s"),Phase,*Point.ToString(),*Hit->GetTypeAsString());
        TSet<FKey> Down;
        if(Phase!=2)Down.Add(Pressed);
        FPointerEvent E(FSlateApplication::CursorPointerIndex,Point,Prior.IsZero()?Point:Prior,Down,
            Phase==1?EKeys::Invalid:Pressed,0.f,FModifierKeysState());
        if(Phase==0)return App.RoutePointerDownEvent(Path,E).IsEventHandled();
        if(Phase==1)return App.RoutePointerMoveEvent(Path,E,false);
        return App.RoutePointerUpEvent(Path,E).IsEventHandled();
    };
    auto Click=[&](const TCHAR* Text)
    {
        auto Top=bField?FieldPanel:Panel;
        if(!Top)return false;
        auto Control=LocateLLControl(Top.ToSharedRef(),Label(Text));
        if(!Control)return false;
        const auto& Rect=Control->GetCachedGeometry();
        FVector2D Mid=Rect.LocalToAbsolute(Rect.GetLocalSize()*.5);
        Mouse(Mid,1);
        if(!Mouse(Mid,0))return false;
        return Mouse(Mid,2);
    };
    if(Suite==TEXT("ReturnUE")) {CheckReturnUE(Click);return;}
    auto Screen=[&](FVector Point)->FVector2D
    {
        auto& Client=ClientForTools();
        auto* VP=ViewportForTools();
        FSceneViewFamilyContext Family(FSceneViewFamily::ConstructionValues(VP,Client.GetScene(),Client.EngineShowFlags).SetRealtimeUpdate(true));
        auto* Scene=Client.CalcSceneView(&Family);
        FVector2D XY;
        if(!Scene || !Scene->WorldToPixel(Point,XY))return FVector2D::ZeroVector;
        const auto& G=EditSurface.Pin()->GetCachedGeometry();
        return G.LocalToAbsolute(G.GetLocalSize()*XY/FVector2D(VP->GetSizeXY()));
    };
    auto Key=[&](FKey K)
    {
        const FKeyEvent E(K,FModifierKeysState(),uint32(0),false,0,0);
        bool bHandled=App.ProcessKeyDownEvent(E);
        App.ProcessKeyUpEvent(E);
        return bHandled;
    };
    if(Suite==TEXT("Course") || Suite==TEXT("Branches") || Suite==TEXT("CourseTools"))
    {
        switch(Stage)
        {
        case 0:
            if(Timer<1.)return;
            if(Suite==TEXT("Course"))
            {
                if(!IsDraft() || !Course.Active() || !bSpawnMarked || Course.Names.Num()!=Design().Num() ||
                   bDraftDirty || bStartupCourse || !FLLCommands::Snapshot(Level.Get()).IsEmpty())
                    return Fail(TEXT("direct draft startup"));
                QABaseline=Design();
                Advance(2);return;
            }
            if(!FLLCommands::Snapshot(Level.Get()).IsEmpty() || !Click(TEXT("文件")))return Fail(TEXT("course menu"));
            Advance(1);break;
        case 1:
            if(!Click(TEXT("LL.File.打开双环高堡")) || !IsDraft() || !Course.Active() ||
               !bSpawnMarked || Course.Names.Num()!=Design().Num())return Fail(TEXT("open isolated course"));
            QABaseline=Design();
            Advance(2);break;
        case 2:
            Capture(TEXT("60-fort"));
            if(Suite==TEXT("CourseTools"))
            {
                // 出生点单独显示，余下分段都应可见、能独立点选，且不会落在浮动工具条后面。
                if(!Course.bOverview || Course.OverviewPixels.X<=0 || PlanMarkers.Num()+1!=Course.Stops.Num())
                    return Fail(FString::Printf(TEXT("course fit markers=%d expected=%d"),PlanMarkers.Num(),Course.Stops.Num()-1));
                UE_LOG(LogTemp,Display,TEXT("LLQA clickable route labels visible=%d"),PlanMarkers.Num());
                if(!Key(EKeys::F4) || !Desk.bSolo)return Fail(TEXT("expand course"));
                Advance(16);return;
            }
            if(!Click(TEXT("下一段")) || Course.Index!=1 || Chosen!=Course.Active()->Support)return Fail(TEXT("focus next stop"));
            Advance(3);break;
        case 16:
            if(!Course.bOverview || Course.OverviewWindow.X>30. || PlanMarkers.Num()+1!=Course.Stops.Num())
                return Fail(TEXT("course fit without rails"));
            if(!Key(EKeys::F4) || Desk.bSolo)return Fail(TEXT("restore course rails"));
            Advance(17);break;
        case 17:
        {
            // 每次回到全图后重新读取投影，逐个通过 Slate 鼠标路由点击，绝不复用上一次的坐标。
            const int32 Step=Course.Index+2;
            if(!Course.bOverview || Course.OverviewWindow.X<100. || PlanMarkers.Num()+1!=Course.Stops.Num())
                return Fail(FString::Printf(TEXT("overview at %d missing labels=%d"),Step,PlanMarkers.Num()));
            const auto* At=PlanMarkers.FindByPredicate([Step](const auto& Mark){return Mark.bStop && Mark.Step==Step;});
            if(!At || !EditSurface.IsValid())return Fail(TEXT("no course projection"));
            const auto& Geometry=EditSurface.Pin()->GetCachedGeometry();
            const auto Where=Geometry.LocalToAbsolute(At->UV*Geometry.GetLocalSize());
            Mouse(Where,1);
            if(!Mouse(Where,0) || !Mouse(Where,2) || Course.Index!=Step-1 || !Course.Active() ||
               Chosen!=Course.Active()->Support || !Spawn.IsNearlyZero(1.) || bPressed || Course.bOverview)
                return Fail(FString::Printf(TEXT("marker click %d / spawn changed"),Step));
            UE_LOG(LogTemp,Display,TEXT("LLQA selected course marker=%d at=%s"),Step,*Where.ToString());
            Advance(18);break;
        }
        case 18:
            if(Course.Index+1<Course.Stops.Num())
            {
                if(!Click(TEXT("查看全图")))return Fail(TEXT("reopen overview"));
                Advance(17);return;
            }
            if(!SelectStop(-Course.Index,false))return Fail(TEXT("marker reset"));
            if(!Click(TEXT("下一段")) || Course.Index!=1 || Chosen!=Course.Active()->Support)return Fail(TEXT("focus next stop"));
            Advance(3);break;
        case 3:
            Capture(TEXT("61-focus"));
            if(!Click(TEXT("设为试跑起点")) || StartAnchor.Id!=Course.Active()->Support)return Fail(TEXT("choose stop"));
            if(!Click(TEXT("上一段")) || !Click(TEXT("设为试跑起点")) || !Spawn.IsNearlyZero(1.))return Fail(TEXT("reset start"));
            Advance(4);break;
        case 4:
            if(!FLLCommands::Snapshot(Level.Get()).IsEmpty())return Fail(TEXT("course touched host"));
            Preset(3);
            if(Suite==TEXT("CourseTools"))
            {
                if(!Course.SelectedRoute() || !Course.SelectedRoute()->bThrough || !Click(TEXT("LL.PathMenu")) || !Course.bRouteList)return Fail(TEXT("line menu"));
                Advance(12);return;
            }
            CourseQA.Routes=Course.Routes;
            if(Suite==TEXT("Branches"))CourseQA.Routes.RemoveAll([](const auto& Path){return Path.bThrough;});
            else CourseQA.Routes.RemoveAll([](const auto& Path){return !Path.bThrough;});
            if(CourseQA.Routes.IsEmpty() || !Course.UseRoute(CourseQA.Routes[0].Name))return Fail(TEXT("missing route"));
            FocusCanvas();
            if(!Key(EKeys::F6) || !bPlaying)return Fail(TEXT("course F6"));
            Advance(5);break;
        case 12:
            Capture(TEXT("73-lines"));
            if(!Click(TEXT("LL.Path.5")) || Course.bRouteList || Course.SelectedRoute()->Stop!=TEXT("高台回落") || !Spawn.IsNearlyZero(1.))
                return Fail(TEXT("line choice changed spawn"));
            Advance(13);break;
        case 13:
            if(!Click(TEXT("本线起点")) || Course.Active()->Name!=TEXT("高台回落") || !Spawn.Equals(Course.SelectedRoute()->Origin,1.))
                return Fail(TEXT("line start"));
            if(!Click(TEXT("LL.PathMenu")))return Fail(TEXT("reopen lines"));
            Advance(14);break;
        case 14:
            if(!Click(TEXT("LL.Path.0")) || !Course.SelectedRoute()->bThrough)return Fail(TEXT("restore main path"));
            Advance(15);break;
        case 15:
            if(!Click(TEXT("本线起点")) || !Spawn.IsNearlyZero(1.))return Fail(TEXT("restore main origin"));
            if(!Click(TEXT("LL.StopMenu")) || !Course.bCatalog)return Fail(TEXT("route catalog"));
            Advance(10);break;
        case 10:
            Capture(TEXT("72-catalog"));
            if(!Click(TEXT("LL.Stop.3")) || Course.bCatalog || Course.Index!=3 || !Spawn.IsNearlyZero(1.))return Fail(TEXT("catalog changed start"));
            if(!SelectStop(-3,false))return Fail(TEXT("catalog reset"));
            Advance(20);break;
        case 11:
            if(!bField || !Click(TEXT("定位卡点")) || Chosen!=CourseQA.Edited)return Fail(TEXT("activate problem in field"));
            Advance(36);break;
        }
        return;
    }
    if(Suite==TEXT("Workspace"))
    {
        using EPopup=FLLWorkspace::EPopup;
        using EDock=FLLWorkspace::EDock;
        const auto WorldClean=[this]{return FLLCommands::Snapshot(Level.Get()).IsEmpty();};
        const auto Control=[&](const TCHAR* Id){return LocateLLControl(Panel.ToSharedRef(),Label(Id));};
        auto Drag=[&](const TCHAR* Id,float Dx)
        {
            auto Handle=Control(Id);
            if(!Handle)return false;
            const auto& Geo=Handle->GetCachedGeometry();
            auto A=Geo.LocalToAbsolute(Geo.GetLocalSize()*.5);
            auto B=Geo.LocalToAbsolute(Geo.GetLocalSize()*.5+FVector2D(Dx,0));
            Mouse(A,1);
            return Mouse(A,0) && Mouse(B,1,A) && Mouse(B,2);
        };
        switch(Stage)
        {
        case 0:
            if(Timer<1.f)return;
            if(!WorldClean() || !Desk.Visible(false))return Fail(TEXT("unexpected initial world"));
            Capture(TEXT("41-shell"));
            if(!Click(TEXT("文件")) || Desk.Popup!=EPopup::File)return Fail(TEXT("file menu"));
            Advance(1);break;
        case 1:
            Capture(TEXT("42-file"));
            if(!Click(TEXT("LL.File.空白草案")) || !IsDraft() || Desk.Popup!=EPopup::None)return Fail(TEXT("new draft via menu"));
            Advance(2);break;
        case 2:
            Capture(TEXT("43-blank"));
            if(!Click(TEXT("LL.Snap")) || Desk.Popup!=EPopup::Snap)return Fail(TEXT("step selector"));
            Advance(3);break;
        case 3:
            if(!Click(TEXT("LL.Snap.50")) || Grid!=50 || Desk.Popup!=EPopup::None)return Fail(TEXT("step"));
            Advance(4);break;
        case 4:
            if(!Click(TEXT("LL.Draw.Path")) || Mode!=ELLTool::Path)return Fail(TEXT("draw strip"));
            if(!Key(EKeys::Escape) || Mode!=ELLTool::Pick)return Fail(TEXT("escape"));
            if(!Click(TEXT("+   插入跑图样例")) || !Selected() || Design().Num()!=9)return Fail(TEXT("course"));
            QABlock=Chosen;QABaseline=Design();Advance(5);break;
        case 5:
            Capture(TEXT("44-course"));
            if(Desk.Center()>460 && (!Click(TEXT("LL.Edges")) || Desk.bEdges || !Click(TEXT("LL.Edges")) || !Desk.bEdges))return Fail(TEXT("edge toggle"));
            if(!Click(TEXT("LL.View.Top")) || ViewAngle().Pitch>-89.)return Fail(TEXT("plan"));
            Advance(6);break;
        case 6:
            Capture(TEXT("45-overhead"));
            if(!Click(TEXT("三维")) || ViewAngle().Pitch<-88.)return Fail(TEXT("orbit"));
            if(!Click(TEXT("场景")) || Desk.Left!=EDock::Scene)return Fail(TEXT("outliner"));
            Advance(7);break;
        case 7:
        {
            Capture(TEXT("46-outliner"));
            if(Desk.Matches.Num()!=9 || !Click(TEXT("LL.Search")))return Fail(TEXT("find box"));
            auto Input=StaticCastSharedPtr<SEditableTextBox>(Control(TEXT("LL.Search")));
            if(!Input || (!Input->HasFocusedDescendants() && !Input->HasKeyboardFocus()))return Fail(TEXT("search focus"));
            for(auto Symbol:QABlock.ToString())App.ProcessKeyCharEvent(FCharacterEvent(Symbol,FModifierKeysState(),uint32(0),false));
            Advance(8);break;
        }
        case 8:
            if(Desk.Matches.Num()!=1 || Desk.Matches[0].Id!=QABlock)return Fail(TEXT("filter"));
            Chosen.Invalidate();
            if(!Click(TEXT("LL.Object.0")) || Chosen!=QABlock)return Fail(TEXT("stable selection"));
            Advance(9);break;
        case 9:
            if(!Click(TEXT("LL.ClearSearch")) || !Desk.Query.IsEmpty())return Fail(TEXT("clear search"));
            if(!Click(TEXT("LL.Side.Left")) || Desk.Visible(false))return Fail(TEXT("fold left"));
            Advance(10);break;
        case 10:
            if(!Click(TEXT("LL.Side.Left")) || !Desk.Visible(false))return Fail(TEXT("restore left"));
            Advance(11);break;
        case 11:
            if(!StaticCastSharedPtr<SEditableTextBox>(Control(TEXT("LL.Search")))->GetText().IsEmpty())return Fail(TEXT("search field not cleared"));
            QAStart.X=Desk.Size(false);
            if(!Drag(TEXT("LL.Grip.Left"),26.f) || Desk.Size(false)<=QAStart.X+10)return Fail(TEXT("drag left"));
            Advance(12);break;
        case 12:
            if(!Desk.Visible(true) && !Click(TEXT("LL.Side.Right")))return Fail(TEXT("show right"));
            Advance(13);break;
        case 13:
            QAStart.Y=Desk.Size(true);
            if(!Drag(TEXT("LL.Grip.Right"),-24.f) || Desk.Size(true)<=QAStart.Y+8)return Fail(TEXT("drag right"));
            Advance(14);break;
        case 14:
            Capture(TEXT("47-resize"));
            if(!Click(TEXT("LL.Expand")) || !Desk.bSolo || Desk.Visible(true) || Desk.Visible(false))return Fail(TEXT("isolate"));
            Advance(15);break;
        case 15:
            Capture(TEXT("48-expand"));
            if(!Key(EKeys::F4) || Desk.bSolo || !Desk.Visible(true))return Fail(TEXT("restore"));
            if(!Click(TEXT("快捷键")) || Desk.Popup!=EPopup::Keys)return Fail(TEXT("help"));
            Advance(16);break;
        case 16:
            Capture(TEXT("49-keys"));
            if(!Key(EKeys::Escape) || Desk.Popup!=EPopup::None || Chosen!=QABlock)return Fail(TEXT("escape dismiss only"));
            // Esc 关闭后等 Slate 重绘并重建命中网格，下一帧再测文件按钮。
            Advance(29);break;
        case 29:
            if(!Click(TEXT("文件")) || Desk.Popup!=EPopup::File)return Fail(TEXT("file menu reopen"));
            Advance(17);break;
        case 17:
            if(!Click(TEXT("LL.File.恢复默认布局")) || Desk.LeftSize || Desk.RightSize)return Fail(TEXT("reset widths"));
            Advance(18);break;
        case 18:
            if(!Click(TEXT("建模")) || Page!=ELLPage::Model || Desk.Left!=EDock::Tools)return Fail(TEXT("model mode"));
            Advance(19);break;
        case 19:
            if(!Click(TEXT("LL.Quick.Pull")) || Mode!=ELLTool::Pull)return Fail(TEXT("model strip"));
            Capture(TEXT("50-model"));
            if(!Click(TEXT("地形")) || Page!=ELLPage::Terrain)return Fail(TEXT("terrain mode"));
            Advance(20);break;
        case 20:
            Capture(TEXT("51-terrain"));
            if(!Click(TEXT("跑图")) || !Desk.bRunTab)return Fail(TEXT("run mode"));
            Advance(21);break;
        case 21:
            Capture(TEXT("52-run"));
            if(!Click(TEXT("助手")) || !Codex.bOpen)return Fail(TEXT("agent"));
            Advance(22);break;
        case 22:
            Capture(TEXT("53-assistant"));
            if(!Click(TEXT("助手")) || Codex.bOpen || !Click(TEXT("搭建")) || !Key(EKeys::Home))return Fail(TEXT("build"));
            if(!FLLCommands::Changes(Design(),QABaseline).IsEmpty() || !WorldClean())return Fail(TEXT("UI changed the scene"));
            Advance(23);break;
        case 23:
            if(!Click(TEXT("撤销")) || !Design().IsEmpty())return Fail(TEXT("toolbar undo"));
            Advance(24);break;
        case 24:
            if(!Click(TEXT("重做")) || !FLLCommands::Changes(Design(),QABaseline).IsEmpty())return Fail(TEXT("toolbar redo"));
            Advance(25);break;
        case 25:
            if(!Click(TEXT("取消草案")) || !IsDraft() || DiscardDeadline<=0.)return Fail(TEXT("discard prompt"));
            Advance(26);break;
        case 26:
            if(!Click(TEXT("取消草案")) || IsDraft() || !WorldClean())return Fail(TEXT("discard"));
            Advance(27);break;
        case 27:
            if(!Click(TEXT("深化")) || Page!=ELLPage::Finish)return Fail(TEXT("handoff"));
            Advance(28);break;
        case 28:
            Capture(TEXT("54-finish"));
            return TestExit(!bQABadImage && WorldClean(),TEXT("Native workspace / menu / snap / strip / camera / filtered ID / folds / resize / solo / keyboard / tabs / untouched design / undo and redo"));
        }
        return;
    }
    switch(Stage)
    {
    case 0:
        if(!Click(TEXT("空白草案")) || !IsDraft())return Fail(TEXT("draft button"));
        Advance(18);break;
    case 18:
    {
        const auto& G=EditSurface.Pin()->GetCachedGeometry();
        const auto Mid=G.LocalToAbsolute(G.GetLocalSize()*.5);
        QAStart=ClientForTools().GetViewLocation();QAPeak=Height;
        if(!Mouse(Mid,0,Mid,EKeys::RightMouseButton) ||
           !App.ProcessKeyDownEvent(FKeyEvent(EKeys::E,FModifierKeysState(),uint32(0),false,0,0)))return Fail(TEXT("flight begin"));
        Advance(19);break;
    }
    case 19:
    {
        const auto& G=EditSurface.Pin()->GetCachedGeometry();
        const auto Mid=G.LocalToAbsolute(G.GetLocalSize()*.5);
        const auto Travel=ClientForTools().GetViewLocation()-QAStart;
        App.ProcessKeyUpEvent(FKeyEvent(EKeys::E,FModifierKeysState(),uint32(0),false,0,0));
        if(!Mouse(Mid,2,Mid,EKeys::RightMouseButton) || Travel.Z<30. || Travel.Size2D()>1. ||
            Height!=QAPeak || bPressed || Design().Num())return Fail(TEXT("flight moved geometry or failed"));
        Home();
        Advance(1);break;
    }
    case 1:
    {
        Capture(TEXT("34-workspace"));
        const auto A=Screen({-400,-350,0});
        const auto B=Screen({600,350,0});
        if(!Mouse(A,0) || !bPressed || !Mouse(B,1,A) || !bMoved)return Fail(TEXT("drag capture"));
        Advance(2);break;
    }
    case 2:
        Capture(TEXT("35-draw"));
        if(!Mouse(Screen({600,350,0}),2) || bPressed || !Selected() || !Metrics(Selected()).Equals({1000,700,150},.1))
            return Fail(TEXT("drag dimensions"));
        QABlock=Chosen;Advance(3);break;
    case 3:
        if(!Click(TEXT("位置与旋转")) || !bTransformOpen)return Fail(TEXT("inspector"));
        Advance(4);break;
    case 4:
    {
        const TCHAR* Name=TEXT("LL.Measure.0.2");
        if(!Click(Name))return Fail(TEXT("height input"));
        auto Input=StaticCastSharedPtr<SEditableTextBox>(LocateLLControl(Panel.ToSharedRef(),Label(Name)));
        if(!Input || !Input->HasKeyboardFocus() && !Input->HasFocusedDescendants())return Fail(TEXT("focus"));
        Input->SetText(FText::FromString(TEXT("175")));
        Key(EKeys::Enter);
        if(!Selected() || !FMath::IsNearlyEqual(Metrics(Selected()).Z,175.,.1))return Fail(TEXT("height commit"));
        ApplyMeasure(0,0,1200.);
        ApplyMeasure(1,1,150.);
        ApplyMeasure(2,2,20.);
        if(!Metrics(Selected()).Equals({1200,700,175},.1) || FMath::Abs(Selected()->GetActorLocation().Y-150.)>.1 ||
            FMath::Abs(Selected()->GetActorRotation().Yaw-20.)>.1)return Fail(TEXT("precise pose"));
        Advance(20);break;
    }
    case 20:
    {
        if(!Click(TEXT("保护选中")) || !Selected() || !Selected()->Shape.bProtected)return Fail(TEXT("local protection"));
        const auto Locked=Design();
        auto Moved=Locked;
        Moved[Chosen].Shape.bProtected=false;
        Moved[Chosen].Pose.AddToTranslation(FVector(10,0,0));
        FString Problem;
        if(FLLCommands::Commit(Current(),Locked,Moved,Problem,nullptr,true))return Fail(TEXT("mixed unlock and move"));
        Moved[Chosen]=Locked[Chosen];
        Moved[Chosen].Shape.bProtected=false;
        if(FLLCommands::Commit(Current(),Locked,Moved,Problem))return Fail(TEXT("nonlocal unlock"));
        ApplyMeasure(0,2,300.);
        if(!FLLCommands::Changes(Design(),Locked).IsEmpty())return Fail(TEXT("protected edit"));
        Edit(TEXT("undo"));
        if(!Selected() || Selected()->Shape.bProtected)return Fail(TEXT("undo protection"));
        Edit(TEXT("redo"));
        if(!Selected() || !Selected()->Shape.bProtected)return Fail(TEXT("redo protection"));
        if(!Click(TEXT("保护选中")) || !Selected() || Selected()->Shape.bProtected)return Fail(TEXT("explicit unlock"));
        Advance(10);break;
    }
    case 10:
        Capture(TEXT("36-measures"));
        if(!Click(TEXT("试跑起点")) || Mode!=ELLTool::Spawn)return Fail(TEXT("spawn tool"));
        Advance(11);break;
    case 11:
    {
        auto A=Screen({75,-25,175}),B=Screen({75,260,175});
        if(!Mouse(A,0) || !Mouse(B,1,A) || !Mouse(B,2) || !bSpawnMarked || FMath::Abs(SpawnLook.Yaw-90.)>2.)
            return Fail(TEXT("spawn direction"));
        Advance(12);break;
    }
    case 12:
        Capture(TEXT("37-spawn"));
        if(StartAnchor.Id!=QABlock)return Fail(TEXT("missing start binding"));
        Chosen=QABlock;
        {
            const auto Before=Spawn;
            ApplyMeasure(0,1,300.);
            ApplyMeasure(2,0,250.);
            FollowStart(Current());
            if(!Spawn.Equals(Before+FVector(200,0,75),.5))return Fail(TEXT("start attachment"));
            Edit(TEXT("undo"));Edit(TEXT("undo"));
            FollowStart(Current());
            if(!Spawn.Equals(Before,.1))return Fail(TEXT("undo start attachment"));
        }
        if(!Key(EKeys::F6) || !bPlaying)return Fail(TEXT("F6 keyboard"));
        Advance(5);break;
    case 5:
        if(!P || !P->GetCharacterMovement()->IsMovingOnGround())return;
        if(FMath::Abs(P->GetController()->GetControlRotation().Yaw-90.)>2.)return Fail(TEXT("runner heading"));
        QARunner=P;FieldEdit();Advance(6);break;
    case 6:
        if(!bField || !Click(TEXT("跑图")) || Page!=ELLPage::Play)return Fail(TEXT("PIE picker"));
        Advance(7);break;
    case 7:
        if(!Click(TEXT("步行观察")) || RunConfig.PresetIndex()!=0)return Fail(TEXT("PIE profile"));
        Advance(8);break;
    case 8:
        Capture(TEXT("38-field-settings"));
        if(!Click(TEXT("继续试跑    Tab")) || bField || P!=QARunner.Get())return Fail(TEXT("resume"));
        GEditor->RequestEndPlayMap();Advance(9);break;
    case 9:
        if(bPlaying || GEditor->PlayWorld)return;
        if(!IsDraft() || bPending || !Click(TEXT("取消草案")) || !IsDraft() || DiscardDeadline<=0.)
            return Fail(TEXT("unconfirmed drop"));
        Advance(17);break;
    case 17:
        if(!Click(TEXT("取消草案")) || IsDraft())return Fail(TEXT("confirmed drop"));
        Advance(13);break;
    case 13:
        if(!Click(TEXT("空白草案")))return Fail(TEXT("second draft"));
        Advance(14);break;
    case 14:
        // PIE 刚关闭时，UE 的短时通知可能覆盖底栏。等待真实命中路径恢复。
        if(Timer<8. && Panel)
        {
            if(auto Submit=LocateLLControl(Panel.ToSharedRef(),TEXT("对话")))
            {
                const auto& Rect=Submit->GetCachedGeometry();
                auto Path=App.LocateWindowUnderMouse(Rect.LocalToAbsolute(Rect.GetLocalSize()*.5),App.GetInteractiveTopLevelWindows(),true);
                if(Path.IsValid() && Path.GetLastWidget()->GetTypeAsString().Contains(TEXT("Notification")))return;
            }
        }
        Agent.Input=TEXT("搭 4 个跳台，间隔 1.4 米");
        if(!Click(TEXT("对话")) || !Agent.Viewed(*this) || !Design().IsEmpty() || !Codex.bOpen || Page!=ELLPage::Build)return Fail(TEXT("quick prompt"));
        Advance(15);break;
    case 15:
        Capture(TEXT("39-prompt"));
        // 从系统实际命中路径检查工具条两端和材质栏，避免按钮存在但被侧栏或清单覆盖。
        for(const TCHAR* Tag:{TEXT("LL.Draw.Pick"),TEXT("LL.Quick.Delete"),TEXT("白盒"),TEXT("分类分色")})
        {
            auto Control=LocateLLControl(Panel.ToSharedRef(),Tag);
            if(!Control)return Fail(FString(TEXT("missing control "))+Tag);
            const auto& Rect=Control->GetCachedGeometry();
            const auto Mid=Rect.LocalToAbsolute(Rect.GetLocalSize()*.5);
            auto Path=App.LocateWindowUnderMouse(Mid,App.GetInteractiveTopLevelWindows(),true);
            if(!Path.IsValid() || !Path.ContainsWidget(Control.Get()))return Fail(FString(TEXT("covered button "))+Tag);
        }
        if(!Click(TEXT("LL.ConfirmAll")) || !Flow.Running())return Fail(TEXT("approve button"));
        Advance(16);break;
    case 16:
        if(Flow.Running())return;
        if(Design().Num()!=5 || !FLLCommands::Snapshot(Level.Get()).IsEmpty())return Fail(TEXT("quick build"));
        if(!Click(TEXT("LL.Pick.Model")) || Codex.Picker!=FLLCodex::EPicker::Model)return Fail(TEXT("inline model"));
        Advance(31);break;
    case 31:
        Capture(TEXT("39-model"));
        if(!Codex.Choices.IsEmpty() && (!Click(*Codex.Choices[0]) || Codex.Model!=Codex.Choices[0]))return Fail(TEXT("model choice"));
        if(!Click(TEXT("LL.Pick.Effort")))return Fail(TEXT("effort menu"));
        Advance(32);break;
    case 32:
        Capture(TEXT("39-effort"));
        if(!Click(TEXT("medium")) || Codex.Effort!=TEXT("medium"))return Fail(TEXT("model effort"));
        if(!Click(TEXT("LL.Pick.Time")))return Fail(TEXT("limit menu"));
        Advance(81);break;
    case 81:
        Capture(TEXT("39-time"));
        if(!Click(TEXT("10 秒")) || Codex.Budget!=10 || !Click(TEXT("LL.Pick.Time")))return Fail(TEXT("10s"));
        Advance(82);break;
    case 82:
        if(!Click(TEXT("2 分钟")) || Codex.Budget!=120 || !Click(TEXT("LL.Pick.Time")))return Fail(TEXT("2min"));
        Advance(83);break;
    case 83:
        if(!Click(TEXT("30 秒")) || Codex.Budget!=30 || !Click(TEXT("LL.Pick.Model")))return Fail(TEXT("30s"));
        Advance(84);break;
    case 84:
        if(!Click(TEXT("跟随 CLI 默认")) || !Codex.Model.IsEmpty() || Codex.Picking())return Fail(TEXT("model auto"));
        Advance(33);break;
    case 33:
        if(!Key(EKeys::Escape) || Codex.bOpen || !Key(EKeys::Enter) || !Codex.bOpen)return Fail(TEXT("inline shortcut"));
        Advance(34);break;
    case 34:
        if(!Codex.EditorEntry.IsValid() || (!Codex.EditorEntry.Pin()->HasKeyboardFocus() && !Codex.EditorEntry.Pin()->HasFocusedDescendants()))return Fail(TEXT("inline keyboard focus"));
        DropDraft();BeginDraft();Agent.Close();Codex.Question.Reset();Codex.Show(*this);
        Advance(35);break;
    case 35:
        Preset(3);
        Capture(TEXT("39-quick"));
        Codex.EditorEntry.Pin()->SetText(FText::FromString(TEXT("[{\"op\":\"box\",\"baseCenterCm\":[0,0,-100],\"sizeCm\":[500,500,100]},{\"op\":\"box\",\"baseCenterCm\":[620,0,-100],\"sizeCm\":[500,500,100]},{\"op\":\"box\",\"baseCenterCm\":[1120,0,0],\"sizeCm\":[500,500,150]}]")));
        if(!Click(TEXT("搭建并跑图")) || !Quick.bQueued)return Fail(TEXT("direct input ")+Codex.Note);
        Advance(85);break;
    case 85:
        if(Design().Num() || !Click(TEXT("LL.ConfirmAll")))return Fail(TEXT("confirm before autorun"));
        Advance(36);break;
    case 36:
        if(Quick.bQueued || (bPlaying && !Walker.IsValid()))return;
        if(!bPlaying || !Pilot.bActive || Agent.Waiting() || Live.Num()!=3)return Fail(TEXT("desktop run ")+Codex.Note);
        Advance(37);break;
    case 37:
        if(Pilot.bActive)return;
        if(Pilot.Status!=TEXT("passed") || Pilot.Jumps!=1 || Pilot.Climbs!=1)return Fail(TEXT("automatic traversal ")+Pilot.Message);
        Capture(TEXT("39-autopass"));GEditor->RequestEndPlayMap();Advance(38);break;
    case 38:
        if(bPlaying || GEditor->PlayWorld)return;
        if(!FLLCommands::Snapshot(Level.Get()).IsEmpty() || bPending)return Fail(TEXT("autorun changed host"));
        Preset(0);
        Advance(39);break;
    case 39:
        if(!Key(EKeys::F7) || !Pilot.bActive)return Fail(TEXT("autorun F7"));
        Advance(40);break;
    case 40:
        if(Pilot.bActive)return;
        if(Pilot.Status!=TEXT("blocked") || !Pilot.Message.Contains(TEXT("关闭了跳跃")) ||
            Pilot.Distance>1. || RunConfig.bJump)return Fail(TEXT("disabled jump ")+Pilot.Message);
        GEditor->RequestEndPlayMap();Advance(41);break;
    case 41:
        if(bPlaying || GEditor->PlayWorld)return;
        Preset(3);Codex.Hide(*this);
        DropDraft();BeginDraft();Sample();
        QABaseline=Design();QABlock=Chosen;
        if(!QABaseline.Contains(QABlock))return Fail(TEXT("missing fixture"));
        Advance(86);break;
    case 86:
        Capture(TEXT("39-white"));
        if(!Click(TEXT("尺寸网格")) || MaterialStage!=1)return Fail(TEXT("surface grid"));
        FAssetCompilingManager::Get().FinishAllCompilation();Advance(87);break;
    case 87:
        if(Timer<1.2)return;
        if(!Selected() || !Selected()->Mesh()->HasOverrideRenderMaterial(0))return Fail(TEXT("render material"));
        Capture(TEXT("39-grid"));
        for(int32 Expected:{200,25,50,100})
            if(!Click(TEXT("LL.Material.Pitch")) || MajorCm!=Expected || MaterialStage!=1)return Fail(TEXT("surface grid scale"));
        if(!Click(TEXT("分类分色")) || MaterialStage!=2)return Fail(TEXT("surface groups"));
        Advance(88);break;
    case 88:
        Capture(TEXT("39-groups"));
        if(!Click(TEXT("白盒")) || MaterialStage!=0 || !Selected() || Selected()->Mesh()->HasOverrideRenderMaterial(0) ||
            !FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("restore original"));
        Advance(89);break;
    case 89:
        if(!Click(TEXT("LL.Quick.Delete")) || Design().Contains(QABlock))return Fail(TEXT("toolbar delete"));
        Edit(TEXT("undo"));Chosen=QABlock;
        if(!FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("toolbar undo"));
        Codex.Show(*this);Advance(90);break;
    case 90:
        if(!Click(TEXT("LL.DeletePreview")) || !Design().Contains(QABlock))return Fail(TEXT("delete preview"));
        Advance(91);break;
    case 91:
        Capture(TEXT("39-delete"));
        if(!Click(TEXT("LL.ConfirmAll")))return Fail(TEXT("delete approval"));
        Advance(92);break;
    case 92:
        if(Flow.Running())return;
        if(Design().Contains(QABlock))return Fail(TEXT("delete result"));
        Edit(TEXT("undo"));
        if(!FLLCommands::Changes(QABaseline,Design()).IsEmpty())return Fail(TEXT("restore deleted"));
        Codex.Hide(*this);DropDraft();
        return TestExit(!bQABadImage,TEXT("material stages / toolbar delete / preview and confirm / flight / numeric input / undo / F6 / field / prompt / model settings / keyboard focus / JSON input and autorun / jump and climb / F7 / disabled jump"));
    }
}
