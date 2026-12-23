#include "CityFrontagePcg.h"

#include "AssetCompilingManager.h"
#include "PCGComponent.h"
#include "PCGContext.h"
#include "PCGGraph.h"
#include "PCGNode.h"
#include "Data/PCGBasePointData.h"
#include "Elements/PCGCreatePoints.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/Actor.h"
#include "Materials/Material.h"
#include "Materials/MaterialInstanceDynamic.h"

namespace CityFrontage
{
    static constexpr int32 MaxBuildings = 240;
    // 最高 240 栋 × 12 层 × 4 面 × 6 开间。对整批实件另设上限，防止大量悬挑件耗尽显存。
    static constexpr int32 MaxParts = 720000;
    static constexpr int32 Stride = 32;
    // 种子低 13 位沿用楼栋序号与材质，额外记录招牌、开间、楼层和单品子件的实际来源。
    static constexpr int32 FeatureUnit = 8192;
    // 高位 0..2583 为精修与室内，4096 起为原版模型批次，16384 起为立面模块。
    static constexpr int32 AuthorBase = 4096;
    static constexpr int32 ModuleBase = 16384;
    static constexpr int32 RoomSlot = Stride;
    static constexpr int32 MaxBatches = 4096;
    static int32 SlotFor(int32 Key)
    {
        const int32 Code = Key/FeatureUnit;
        return Code >= AuthorBase && Code < ModuleBase ? Code-AuthorBase : Key%Stride;
    }
    static_assert(MaxBuildings*Stride <= FeatureUnit);
    // 地面中心的相对高度。铺装厚 0.8 cm，最高的界线仍低于 -5.6 cm 路面。
    static constexpr double GroundHeights[] = {-10.,-9.,-8.9,-8.,-7.2,-6.6};
    static const FLinearColor Palette[] = {
        {.89f,.72f,.50f}, {.73f,.37f,.24f}, {.92f,.88f,.74f}, {.48f,.64f,.60f},
        {.19f,.22f,.24f}, {.95f,.87f,.68f}, {.038f,.11f,.15f}, {.12f,.28f,.33f},
        {.12f,.095f,.075f}, {.79f,.17f,.065f}, {.02f,.32f,.32f}, {.51f,.26f,.16f},
        {.60f,.56f,.48f}, {.86f,.57f,.28f},
        {.83f,.68f,.49f}, {.59f,.21f,.13f}, {.79f,.75f,.64f}, {.18f,.34f,.41f},
        {.90f,.90f,.90f}, {.94f,.54f,.13f}, {.018f,.095f,.14f}, {.20f,.28f,.28f},
        {.97f,.53f,.10f}, {.17f,.58f,.53f}, {.37f,.41f,.43f}, {.63f,.68f,.69f},
        {.29f,.42f,.43f}, {.56f,.28f,.11f}, {.93f,.86f,.71f}, {.27f,.45f,.48f},
        {.30f,.25f,.20f}, {.69f,.67f,.58f}
    };
    // 角色同时用于按材质合批及回读。新增角色时同步 phase1_ue_bridge.detail_readback。
    enum EDetailRole : int32
    {
        FacadeAuto=14, WhiteBox=18, PriorityTrim=19, MainDoor=20, ServiceDoor=21,
        PassageFront=22, PassageRear=23, FlatDeck=24, Plant=25, JointDeck=26,
        Shop=27, Home=28, Office=29, Transom=30, AutoPlant=31
    };
    static_assert(UE_ARRAY_COUNT(Palette) == Stride);

    static bool IsPreview(AActor* Host)
    {
        return IsInGameThread() && IsValid(Host) && Host->HasAnyFlags(RF_Transient)
            && Host->ActorHasTag(TEXT("CityPhase1Temporary")) && Host->GetWorld()
            && Host->GetWorld()->WorldType == EWorldType::Editor
            && Host->GetWorld()->GetOutermost()->GetName() == TEXT("/Game/AI_layout/level/CityPhase1Test")
            && Host->GetActorTransform().Equals(FTransform::Identity);
    }

    static bool ValidFrame(const FTransform& Frame)
    {
        const FVector S = Frame.GetScale3D();
        return Frame.IsValid() && Frame.GetLocation().GetAbsMax() <= 1100000.
            && Frame.GetRotation().GetAxisZ().Equals(FVector::UpVector, .00001)
            && S.X >= 80 && S.X <= 100000 && S.Y >= 80 && S.Y <= 100000
            && S.Z >= 1 && S.Z <= 12 && S.Z == FMath::RoundToDouble(S.Z);
    }

    /** 局部正 Y 指向地块内部，所有装饰均收在包络内，不越过临街线。
     *  输出点的种子编码建筑序号和材质类别，回读时核对每个逻辑件和实例变换。 */
    static void Expand(const FTransform& Frame, int32 Index, int32 Seed, TArray<FPCGPoint>& Out)
    {
        const FVector Dim = Frame.GetScale3D();
        const double W = Dim.X, D = Dim.Y, H = Dim.Z * 330.;
        const int32 Floors = int32(Dim.Z), Bays = FMath::Clamp(FMath::RoundToInt(W/290.), 1, 5);
        const double Skin = FMath::Min(32., D*.09), Step = W/Bays;
        const int32 Tone = Seed%4, Accent = 9+(Seed/4)%2;
        const FQuat Yaw = Frame.GetRotation();
        auto Part = [&](int32 Role, double X, double Y, double Z, double A, double B, double C)
        {
            FVector Position = Frame.GetLocation()+Yaw.RotateVector(FVector(X,Y,Z));
            Out.Emplace(FTransform(Yaw,Position,FVector(A,B,C)/100.), 1.f, Index*Stride+Role+1);
        };
        // 屋面在女儿墙下留出设备平台，底层柜面与主入口分开布置。
        Part(Tone, 0,0,(H-55.)*.5,W,D-2*Skin,H-55.);
        Part(4, 0,0,H-49., W*.98,D-2*Skin,12.);
        Part(12, W*.19,D*.14,H-22., W*.32,D*.39,42.);
        Part(5, 0,0,H-59., W,D,13.);
        for (double Sign : {-1.,1.})
        {
            Part(5, 0,Sign*(D*.5-Skin*.5),H-26., W,Skin,52.);
            Part(5, Sign*W*.48,0,H-26., W*.04,D-2*Skin,52.);
            Part(8, 0,Sign*(D*.5-Skin*.73),119., W*.98,Skin*.55,238.);
            Part(7, Sign*W*.316,-D*.5+Skin*.43,120., W*.315,Skin*.22,195.);
            Part(7, Sign*W*.245,D*.5-Skin*.43,120., W*.42,Skin*.22,195.);
        }
        Part(6, 0,-D*.5+Skin*.44,113., W*.254,Skin*.26,226.);
        Part(5, 0,-D*.5+Skin*.25,112., W*.018,Skin*.15,222.);
        Part(Accent, 0,-D*.5+Skin*.5,252., W*.98,Skin,24.);
        Part(11, 0,-D*.5+Skin*.60,284., W*.70,Skin*.71,35.);
        for (int32 Floor = 1; Floor < Floors; ++Floor)
        {
            const double Z = Floor*330.;
            Part(5, 0,0,Z, W,D,14.);
            for (int32 Bay = 0; Bay < Bays; ++Bay)
            {
                const double X = (Bay+.5)*Step-W*.5;
                const double Glass = Step*(Tone == 1 ? .58 : .70);
                Part(8, X,-D*.5+Skin*.73,Z+153., Glass*1.10,Skin*.54,191.);
                Part(6+((Bay+Floor+Seed%2)%2), X,-D*.5+Skin*.39,Z+153., Glass,Skin*.17,175.);
                Part(5, X,-D*.5+Skin*.5,Z+55., Glass*1.15,Skin,13.);
                Part(7, X,D*.5-Skin*.59,Z+150., Glass,Skin*.84,162.);
            }
            if (Tone%2 == 0)
            {
                Part(8, 0,-D*.5+Skin*.08,Z+89., W*.94,Skin*.15,9.);
                Part(5, 0,-D*.5+Skin*.5,Z+40., W*.98,Skin,13.);
            }
        }
    }

    /** 以单品底面中心建局部坐标，围绕 Z 轴顺时针旋转后转换到楼栋世界基准。 */
    static bool Furnish(const FTransform& Frame, int32 Index, const FCityFrontageStyle& S,
                        TArray<FPCGPoint>& Out, uint32& Manual)
    {
        const FVector Dim = Frame.GetScale3D();
        if (S.Furnishings.Num()%5 != 0 || S.Furnishings.Num()>120) return false;
        static const FVector Sizes[] = {{140,90,90},{80,80,110},{150,150,165},
                                         {140,75,75},{160,210,58},{190,90,86},{110,45,180}};
        for (int32 I=0; I<S.Furnishings.Num(); I+=5)
        {
            const int32 Floor=S.Furnishings[I], Kind=S.Furnishings[I+1], Turn=S.Furnishings[I+4];
            const int32 X=S.Furnishings[I+2], Y=S.Furnishings[I+3];
            if (Floor<0 || Floor>Dim.Z || Kind<0 || Kind>=int32(UE_ARRAY_COUNT(Sizes)) ||
                (Floor==0)!=(Kind<3) || (Floor==0 && S.Roof==3) || Turn<0 || Turn>3) return false;
            const FVector Size=Sizes[Kind];
            const double W=Size.X, D=Size.Y, H=Size.Z;
            const double Base = Floor == 0 ? 330.*Dim.Z-41. : (Floor==1 ? 2. : 330.*(Floor-1)+5.);
            const FVector Local(Dim.X*(X*.01-.5),Dim.Y*(Y*.01-.5),Base);
            const double SpanX = Turn%2==0 ? W : D, SpanY = Turn%2==0 ? D : W;
            if (FMath::Abs(Local.X)+SpanX/2+34.99>Dim.X/2 || FMath::Abs(Local.Y)+SpanY/2+34.99>Dim.Y/2 ||
                (S.bCorridor && Floor==1 &&
                 FMath::Abs(Local.X-Dim.X*(S.Entry-.5))<SpanX/2+FMath::Min(137.5,Dim.X*.07)+17.99)) return false;
            Manual |= 1u<<Floor;
            const FVector Center=Frame.GetTranslation()+Frame.GetRotation().RotateVector(Local);
            const FQuat Rotation=Frame.GetRotation()*FQuat(FVector::UpVector,-UE_DOUBLE_HALF_PI*Turn);
            const int32 Code = 400+(I/5*13+Floor)*7+Kind;
            auto Piece = [&](int32 Role,double U,double V,double Z,double A,double B,double C)
            {
                const FVector P=Center+Rotation.RotateVector(FVector(U*W,V*D,Z*H));
                Out.Emplace(FTransform(Rotation,P,FVector(A*W,B*D,C*H)/100.),1.f,Code*FeatureUnit+Index*Stride+Role+1);
            };
            if (Kind==0) // 空调机箱、正面百叶与顶部风机
            {
                Piece(12,0,.03,.50,1,.94,1);
                for (int32 J=1;J<=5;++J) Piece(4,0,-.47,J*.16,.86,.06,.065);
            }
            else if (Kind==1) // 通风井与防雨帽
            {
                Piece(4,0,0,.43,.63,.63,.86);
                Piece(12,0,0,.93,1,1,.14);
                Piece(5,0,0,.07,.94,.94,.14);
            }
            else if (Kind==2) // 方形储水箱、箍带与检修口
            {
                Piece(3,0,0,.46,.96,.96,.92);
                for (double T : {.16,.75}) Piece(4,0,0,T,1,1,.055);
                Piece(4,0,0,.96,.42,.42,.08);
            }
            else if (Kind==3)
            {
                Piece(13,0,0,.94,1,1,.12);
                for (double U : {-.42,.42}) for (double V : {-.39,.39}) Piece(8,U,V,.44,.07,.12,.88);
            }
            else if (Kind==4)
            {
                Piece(11,0,0,.25,1,1,.50);
                Piece(5,0,0,.65,.94,.98,.30);
                Piece(3,0,-.12,.84,.96,.66,.08);
                for (double U : {-.22,.22}) Piece(2,U,.34,.90,.38,.18,.20);
            }
            else if (Kind==5)
            {
                Piece(3,0,0,.22,1,1,.44);
                Piece(3,0,.39,.72,1,.22,.56);
                for (double U : {-.44,.44}) Piece(3,U,-.11,.56,.12,.78,.24);
                for (double U : {-.19,.19}) Piece(10,U,-.11,.51,.36,.78,.14);
            }
            else
            {
                for (double U : {-.46,.46}) Piece(11,U,0,.5,.08,1,1);
                for (int32 J=0;J<5;++J) Piece(13,0,0,.02+.24*J,.84,1,.04);
            }
        }
        return true;
    }

    /** 门开在确切的包络边，首层由地板、外墙、立柱和隔墙构成，不用实心方块封住穿廊。 */
    // 与宿主模块表的六种用途一致。门由节点按入口定位，不能用普通替换项覆盖。
    enum EModuleKind : int32 { ModWindow, ModSolid, ModBalcony, ModShop, ModDoor, ModService };

    /** 每一格是独立的局部坐标系。沿墙 X 向前、Y 向内，首件为真实跨格墙头梁。
     *  仅生成原生占位件。后续导入构件可在相同端口替换，禁止将不同层高的母件强行拉伸。 */
    static bool AssembleModules(const FTransform& Frame, int32 Index, const FCityFrontageStyle& S,
                                int32 Facade, int32 Trim, TArray<FPCGPoint>& Out)
    {
        const FVector Dim = Frame.GetScale3D();
        const double W=Dim.X, D=Dim.Y;
        const int32 Floors=int32(Dim.Z);
        if (S.ModuleColumns.Num()!=4 || S.ModuleColumns[0]!=S.Bays || S.ModuleColumns[2]!=S.Bays
            || S.ModuleColumns[1]!=S.ModuleColumns[3] || S.ModuleOverrides.Num()%2 || S.Service<0.) return false;
        int32 Total=0;
        for (int32 N:S.ModuleColumns)
        {
            if (N<1 || N>6) return false;
            Total+=N*Floors;
        }
        TMap<int32,int32> Overrides;
        for (int32 I=0; I<S.ModuleOverrides.Num(); I+=2)
        {
            const int32 Slot=S.ModuleOverrides[I], Kind=S.ModuleOverrides[I+1];
            if (Slot<0 || Slot>=Total || Kind<ModWindow || Kind>ModShop || Overrides.Contains(Slot)) return false;
            Overrides.Add(Slot,Kind);
        }
        int32 Slot=0;
        for (int32 Side=0; Side<4; ++Side)
        {
            const bool bFront=Side==0, bRear=Side==2;
            const int32 Columns=S.ModuleColumns[Side];
            const double Width=Side%2 ? D : W, Depth=Side%2 ? W : D;
            const double Span=Width/Columns;
            const FQuat Rotation=Frame.GetRotation()*FQuat(FVector::UpVector,Side*UE_DOUBLE_HALF_PI);
            const double DoorPct=bRear ? 1.-S.Service : S.Entry;
            const int32 DoorBay=FMath::Clamp(FMath::FloorToInt(DoorPct*Columns+.000001),0,Columns-1);
            const double DoorX=Width*DoorPct;
            const double DoorWidth=FMath::Min(S.bCorridor ? 275. : bRear ? 205. : 175.,W*.14);
            for (int32 Level=0; Level<Floors; ++Level)
            {
                const bool HasOpening=Level==0 && (bFront || bRear);
                for (int32 Bay=0; Bay<Columns; ++Bay,++Slot)
                {
                    const bool HasDoor=HasOpening && Bay==DoorBay;
                    int32 Kind=HasDoor ? (bRear ? ModService : ModDoor) : (Level==0 && bFront ? ModShop : ModWindow);
                    if (const int32* Override=Overrides.Find(Slot))
                    {
                        if (HasDoor || (!Level && *Override==ModBalcony)) return false;
                        Kind=*Override;
                    }
                    const double Left=Bay*Span, Right=Left+Span, Mid=Left+Span*.5;
                    int32 Piece=0;
                    auto Put=[&](int32 Role,double X,double Y,double Z,double A,double B,double C)
                    {
                        if (A<=.005 || B<=.005 || C<=.005) return;
                        const FVector Local(X-Width/2,Y-Depth/2,Z+Level*330.);
                        const FVector At=Frame.GetTranslation()+Rotation.RotateVector(Local);
                        const int32 Code=ModuleBase+Slot*256+Kind*32+Piece++;
                        Out.Emplace(FTransform(Rotation,At,FVector(A,B,C)/100.),1.f,Code*FeatureUnit+Index*Stride+Role+1);
                    };
                    // 统一 20 cm 厚，墙头梁中心比槽中心高 133 cm。回读从实件反解模块的世界位姿。
                    Put(Facade,Mid,10.,298.,Span,20.,64.);
                    if (bFront && !Level) Put(Transom,Mid,-1.,294.,Span*.95,3.,9.);
                    if (HasDoor)
                    {
                        const int32 Role=S.bCorridor ? (bFront ? PassageFront : PassageRear)
                                                    : (bFront ? MainDoor : ServiceDoor);
                        const double H=S.bCorridor ? 255. : bFront ? 232. : 221.;
                        Put(Role,DoorX,10.,S.bCorridor ? H+8. : H/2,DoorWidth,20.,S.bCorridor ? 16. : H);
                        if (!S.bCorridor)
                        {
                            Put(Trim,DoorX,10.,(H+266.)/2,DoorWidth,20.,266.-H);
                            if (bFront)
                            {
                                Put(5,DoorX,-1.,H/2,DoorWidth*.04,4.,H);
                                for (int32 Sign:{-1,1}) Put(13,DoorX+Sign*DoorWidth*.08,-2.,104.,4.,5.,36.);
                            }
                            else for (int32 N=0; N<5; ++N) Put(4,DoorX,-.9,30.+N*36.,DoorWidth*.94,2.,5.);
                        }
                        Put(bFront ? 13 : 10,DoorX,-2.,H+9.,DoorWidth*1.06,6.,11.);
                    }
                    auto Fill=[&](double L,double R)
                    {
                        const double A=R-L, X=(L+R)/2;
                        if (A<=.005) return;
                        if (HasDoor || Kind==ModSolid || A<32.)
                        {
                            Put(Facade,X,10.,133.,A,20.,266.);
                            Put(Trim,X,-.8,19.,A,2.,15.);
                            return;
                        }
                        const bool GlassFront=Kind==ModShop;
                        const double Opening=A*(GlassFront ? .89 : Kind==ModBalcony ? .78 : .61);
                        const double Pier=(A-Opening)/2;
                        const double Sill=GlassFront ? 14. : Kind==ModBalcony ? 22. : 70.;
                        const double Glazing=246.-Sill;
                        for (int32 Sign:{-1,1}) Put(Facade,X+Sign*(A-Pier)/2,10.,133.,Pier,20.,266.);
                        Put(Facade,X,10.,Sill/2,Opening,20.,Sill);
                        Put(GlassFront ? 10 : Trim,X,10.,256.,Opening,20.,20.);
                        Put(GlassFront ? 7 : 6,X,12.,Sill+Glazing/2,Opening,4.,Glazing);
                        Put(Trim,X,4.,Sill,Opening,15.,8.);
                        Put(4,X,7.,Sill+Glazing/2,FMath::Min(6.,Opening*.045),6.,Glazing);
                        if (GlassFront) Put(4,X,6.,205.,Opening,8.,7.);
                        if (Kind==ModBalcony)
                        {
                            const double Extent=A*.91;
                            Put(5,X,-34.,10.,Extent,72.,15.);
                            Put(4,X,-66.,110.,Extent,7.,8.);
                            for (int32 K=-3; K<=3; ++K) Put(4,X+K*Extent*.15,-66.,61.,4.,6.,94.);
                        }
                    };
                    // 实际门位可能落在两格交界处。相邻格一并剪掉门洞，避免封堵主入口或穿廊。
                    if (HasOpening)
                    {
                        Fill(Left,FMath::Min(Right,DoorX-DoorWidth/2));
                        Fill(FMath::Max(Left,DoorX+DoorWidth/2),Right);
                    }
                    else Fill(Left,Right);
                    if (Piece<1 || Piece>24 || Out.Num()>MaxParts) return false;
                }
            }
        }
        return Slot==Total;
    }

    static bool Refine(const FTransform& Frame, int32 Index, int32 Seed, const FCityFrontageStyle& S, TArray<FPCGPoint>& Out)
    {
        const int32 FirstPart = Out.Num();
        const FVector Dim = Frame.GetScale3D();
        const double W = Dim.X, D = Dim.Y, H = Dim.Z*330.;
        if (!FMath::IsWithinInclusive(S.Entry,.09999,.90001) ||
            !(S.Service == -1. || FMath::IsWithinInclusive(S.Service,.09999,.90001)) ||
            !FMath::IsWithinInclusive(S.Facade,0,3) || !FMath::IsWithinInclusive(S.Bays,1,6) ||
            !FMath::IsWithinInclusive(S.Interior,0,3) || !FMath::IsWithinInclusive(S.Roof,0,3) ||
            (S.bCorridor && FMath::Abs(S.Entry-S.Service)*W > .2) ||
            (S.Roof == 3 && (FMath::Abs(S.JoinSide) != 1 || S.JoinStart < 0 || S.JoinEnd > D ||
                             !(S.JoinEnd > S.JoinStart)))) return false;
        const FQuat Yaw = Frame.GetRotation();
        auto Part = [&](int32 Role, double X, double Y, double Z, double A, double B, double C, int32 Code=0)
        {
            if (A <= .01 || B <= .01 || C <= .01) return;
            const FVector Position = Frame.GetLocation()+Yaw.RotateVector(FVector(X,Y,Z));
            Out.Emplace(FTransform(Yaw,Position,FVector(A,B,C)/100.),1.f,Code*FeatureUnit+Index*Stride+Role+1);
        };
        if (S.bFallback)
        {
            Part(WhiteBox,0,0,H/2,W,D,H);
            return true;
        }
        const int32 Face = FacadeAuto + S.Facade;
        uint32 Manual=0;
        if (!Furnish(Frame,Index,S,Out,Manual) || S.Signage<0 || S.Signage>3) return false;
        const bool bStudio = S.Signage || !S.LevelUses.IsEmpty() || !S.WindowKinds.IsEmpty() || Manual;
        if (bStudio && (S.LevelUses.Num()!=int32(Dim.Z)-1 || S.WindowKinds.Num()!=S.LevelUses.Num()*S.Bays))
            return false;
        const int32 Scheme = S.Facade ? S.Facade : Seed%3+1;
        const int32 Trim = Scheme == 3 ? 4 : 5;
        const bool bModules = !S.ModuleColumns.IsEmpty();
        if (bModules && (bStudio || !AssembleModules(Frame,Index,S,Face,Trim,Out))) return false;
        const double Skin = FMath::Min(28.,D*.07), Step = W/S.Bays;
        const double Edge = FMath::Min(18.,W*.016);
        const double XDoor = W*(S.Entry-.5), XRear = W*(S.Service-.5);
        const double DoorW = FMath::Min(S.bCorridor ? 275. : 175., W*.14);
        // 首层门框前缘和包络重合。穿廊只放过梁，不放门板。
        Part((Manual&2u) && S.Interior ? Shop+S.Interior-1 : 12,0,0,1,W,D,2);
        if (!bModules) for (double Sign : {-1.,1.})
        {
            const bool Front = Sign < 0;
            const bool HasDoor = Front || S.Service >= 0;
            const double X = Front ? XDoor : XRear;
            const double DoorWidth = Front || S.bCorridor ? DoorW : FMath::Min(W*.14,205.);
            const double Y = Sign*(D-Skin)/2;
            const double DoorH = S.bCorridor ? 255. : (Front ? 232. : 221.);
            Part(Face,Sign*(W-Edge)/2,0,141,Edge,D-Skin*2,282);
            Part(Face,0,Y,S.bCorridor ? 270. : 259.,W,Skin*.92,S.bCorridor ? 24. : 46.);
            if (HasDoor)
            {
                Part(S.bCorridor ? (Front ? PassageFront : PassageRear) : (Front ? MainDoor : ServiceDoor),
                     X,Y,S.bCorridor ? DoorH+8. : DoorH/2,DoorWidth,Skin,S.bCorridor ? 16. : DoorH);
                if (!S.bCorridor)
                {
                    // 两扇门留出把手。后勤门用水平卷帘线与主入口区分。
                    if (Front)
                        Part(5,X,Sign*(D/2-Skin*.10),104.,DoorWidth*.035,Skin*.24,206.);
                    else
                        for (int32 N=0; N<5; ++N)
                            Part(4,X,Sign*(D/2-Skin*.08),30.+N*36.,DoorWidth*.94,Skin*.19,5.);
                }
                Part(Front ? 13 : 10,X,Sign*(D/2-Skin*.12),DoorH+10.,DoorWidth*1.14,Skin*.24,15.);
            }
            for (double Side : {-1.,1.})
            {
                const double Start = HasDoor ? X+Side*DoorWidth/2 : 0.;
                const double End = Side*W/2;
                const double Span = FMath::Abs(End-Start);
                const double Mid = (Start+End)/2;
                Part(Face,Mid,Y,17.,Span,Skin*.86,34.);
                if (!Front || (S.Interior == 0 && !(Manual&2u)))
                    Part(Front ? 7 : Face,Mid,Y,134.,Span,Skin*.64,202.);
                else
                    Part(8,Mid,Y,197.,Span,Skin*.66,8.);
                Part(Trim,Start+Side*FMath::Min(Edge,Span)/2,Y,118.,FMath::Min(Edge,Span),Skin,236.);
                Part(Trim,Side*(W-Edge)/2,Y,118.,Edge,Skin,236.);
            }
        }
        // 首层可透过橱窗看到柜台、住宅隔墙或办公屏风，穿廊两边有独立隔断。
        for (double Sign : {-1.,1.})
        {
            const double Start = XDoor+Sign*DoorW/2;
            const double Span = FMath::Abs(Sign*W/2-Start);
            const double X = Start+Sign*Span/2;
            const double Jamb = FMath::Min(Edge,Span*.3);
            if (S.bCorridor)
                Part(5,Start+Sign*Jamb/2,0,137.,Jamb,D-Skin*2,274.);
            if (Manual&2u) continue;
            if (S.Interior == 1)
            {
                Part(Shop,X,-D*.19,51.,Span*.74,D*.11,100.);
                Part(13,X,-D*.19,106.,Span*.78,D*.13,10.);
                for (int32 N=1; N<=3; ++N)
                    Part(Shop,X,D*.19,50.*N,Span*.75,D*.08,10.);
            }
            else if (S.Interior == 2)
            {
                Part(Home,X,0,134.,Span*.85,Jamb,268.);
                Part(Home,X,-D*.17,134.,Jamb,D*.34,268.);
            }
            else if (S.Interior == 3)
            {
                Part(Office,X,-D*.12,71.,Span*.66,Edge,142.);
                Part(5,X,-D*.20,78.,Span*.72,D*.13,9.);
                Part(Office,X,-D*.20,39.,Jamb,D*.13,78.);
            }
        }
        if (!bModules) for (int32 Bay=0; Bay<S.Bays; ++Bay)
        {
            const double X = (Bay+.5)*Step-W/2;
            Part(Transom,X,-D*.5+Skin*.37,275.,Step*.93,Skin*.72,10.);
        }
        Part(S.bPriority ? PriorityTrim : Trim,0,0,282.,W,D,14.);
        // 招牌均置于门楣以上，悬挑的雨篷和侧招牌不侵占地面净空。
        if (S.Signage==1)
        {
            Part(10,0,-D/2-7.,286.,W*.72,16.,52.,1);
            Part(5,-W*.27,-D/2-16.,286.,W*.08,3.,32.);
            for (int32 I=0; I<5; ++I) Part(2,W*(I*.094-.14),-D/2-16.,286.,W*.066,3.,18.+(I%2)*9.);
        }
        else if (S.Signage==2)
        {
            Part(9,W*.39,-D/2-54.,319.,12.,82.,116.,2);
            Part(4,W*.39,-D/2-49.,382.,9.,98.,10.);
            for (int32 I=0; I<3; ++I) Part(5,W*.39,-D/2-54.,284.+I*34.,14.,44.,16.);
        }
        else if (S.Signage==3)
        {
            Part(8,0,-D/2-12.,308.,W*.84,24.,14.,3);
            for (int32 I=0; I<11; ++I)
            {
                const double X=(I-5)*W*.84/11.;
                const int32 Tone=I%2 ? 5 : 9;
                for (int32 J=0; J<3; ++J)
                    Part(Tone,X,-D/2-(J+.5)*36.,311.-J*10.,W*.84/11.,36.,13.);
                Part(Tone,X,-D/2-105.,279.,W*.84/11.,6.,23.);
            }
        }
        if (H>330. && !bStudio && !bModules) Part(Face,0,0,(H-52.+286.)/2,W,D-2*Skin,H-52.-286.);
        if (H>330. && bStudio) Part(Face,0,0,306.,W,D,38.);
        for (int32 Floor=1; Floor<int32(Dim.Z); ++Floor)
        {
            const double Z = 330.*Floor;
            if (bModules)
            {
                Part(12,0,0,Z,W-40.,D-40.,10.);
                continue;
            }
            if (bStudio)
            {
                const int32 Use = S.LevelUses[Floor-1];
                if (Use < -1 || Use > 3) return false;
                const bool bManual = (Manual & (1u<<(Floor+1))) != 0;
                const bool bOpen = bManual || Use>0;
                const double Clear = Floor+1 == int32(Dim.Z) ? 277. : 325.;
                const int32 Finish[] = {12,13,5,3};
                Part(Use < 0 ? Trim : Finish[Use],0,0,Z,W,D,10.,Use<0 ? 0 : 300+(Floor-1)*4+Use);
                // 楼板、后墙和两侧山墙围合本层。沿街面按开间独立留洞，透过窗洞可检视楼内。
                Part(Face,0,(D-Skin)/2,Z+Clear/2,W,Skin,Clear);
                for (double Side : {-1.,1.})
                    Part(Face,Side*(W-Edge)/2,0,Z+Clear/2,Edge,D-2*Skin,Clear);
                if (!bManual && Use>0)
                {
                    for (double Side : {-1.,1.})
                    {
                        const double X=W*Side*.23;
                        if (Use==1) // 商铺展台、货架
                        {
                            Part(11,X,-D*.18,Z+50.,W*.32,D*.11,90.);
                            Part(13,X,-D*.18,Z+100.,W*.34,D*.13,10.);
                            for (int32 N=1;N<=4;++N) Part(13,X,D*.22,Z+44.*N,W*.38,D*.1,7.);
                        }
                        else if (Use==2) // 住宅隔墙、卧床
                        {
                            Part(5,X,D*.14,Z+Clear/2,W*.4,Edge,Clear);
                            Part(11,X,-D*.09,Z+24.,W*.23,D*.38,38.);
                            Part(2,X,-D*.09,Z+51.,W*.22,D*.37,16.);
                        }
                        else // 办公桌和屏风
                        {
                            Part(3,X,0,Z+78.,W*.37,Edge,146.);
                            Part(5,X,-D*.09,Z+84.,W*.38,D*.16,10.);
                            Part(4,X,-D*.09,Z+42.,Edge,D*.14,74.);
                        }
                    }
                }
                for (int32 Bay=0; Bay<S.Bays; ++Bay)
                {
                    const int32 Slot = (Floor-1)*S.Bays+Bay;
                    const int32 Window = S.WindowKinds[Slot];
                    if (Window<0 || Window>4) return false;
                    const int32 Code = Window ? 10+((Floor-1)*6+Bay)*4+Window-1 : 0;
                    const double X=(Bay+.5)*Step-W/2, Y=(Skin-D)/2;
                    if (Window==3)
                    {
                        Part(Face,X,Y,Z+Clear/2,Step,Skin,Clear,Code);
                        continue;
                    }
                    const double Glass=Step*(Window==1 ? .92 : Window==2 ? .37 : Window==4 ? .78 :
                        (Scheme==3 ? .88 : Scheme==1 ? .55 : .64));
                    const double Pier=(Step-Glass)/2;
                    const double Sill=Window==4 ? 15. : Window==1 ? 35. : 62.;
                    for (double Side : {-1.,1.})
                        Part(Face,X+Side*(Step-Pier)/2,Y,Z+Clear/2,Pier,Skin,Clear);
                    Part(Face,X,Y,Z+(Clear+250.)/2,Glass,Skin,Clear-250.);
                    Part(Face,X,Y,Z+Sill/2,Glass,Skin,Sill);
                    Part(Trim,X,Y-1.,Z+Sill,Glass,Skin+2.,8.,Code);
                    Part(7,X,D/2-2.,Z+143.,Glass,5.,165.);
                    if (bOpen)
                    {
                        Part(4,X,Y,Z+211.,Glass,Skin*.61,7.);
                        Part(7,X,Y,Z+232.,Glass,Skin*.45,36.);
                    }
                    else Part(6+(Bay+Floor+Seed%2)%2,X,Y,Z+(250.+Sill)/2,Glass,Skin*.45,250.-Sill);
                    if (Window==1 || (!Window && Scheme==3))
                        for (double Side : {-1.,1.})
                            Part(Trim,X+Glass*.18*Side,Y-Skin*.25,Z+(250.+Sill)/2,Step*.02,Skin*.42,250.-Sill);
                    if (Window==4)
                    {
                        Part(5,X,-D/2-34.,Z+10.,Step*.93,72.,15.);
                        Part(4,X,-D/2-66.,Z+110.,Step*.93,8.,8.);
                        for (int32 K=-3;K<=3;++K)
                            Part(4,X+K*Step*.14,-D/2-66.,Z+61.,Step*.018,6.,94.);
                    }
                }
                continue;
            }
            Part(Trim,0,0,Z,W,D,Scheme == 3 ? 21. : 11.);
            for (int32 Bay=0; Bay<S.Bays; ++Bay)
            {
                const double X=(Bay+.5)*Step-W/2;
                const double Glass=Step*(Scheme == 3 ? .94 : (Scheme == 1 ? .53 : .66));
                const double Height = Scheme == 3 ? 213. : 177.;
                Part(Scheme==3 ? 4 : 8,X,-D/2+Skin*.73,Z+152.,Glass*1.06,Skin*.54,Height+13.);
                Part(6+(Bay+Floor+Seed%2)%2,X,-D/2+Skin*.39,Z+152.,Glass,Skin*.23,Height);
                Part(7,X,D/2-Skin*.63,Z+149.,Glass,Skin*.78,157.);
                if (Scheme == 1)
                {
                    Part(5,X,-D/2+Skin*.5,Z+251.,Glass*1.35,Skin,20.);
                    Part(5,X,-D/2+Skin*.14,Z+152.,Glass*.046,Skin*.26,Height);
                }
                else if (Scheme == 2)
                {
                    Part(5,X,-D/2+Skin*.48,Z+54.,Glass*1.31,Skin*.96,21.);
                    Part(5,X+Step*.42,-D/2+Skin*.5,Z+137.,Step*.08,Skin,274.);
                }
                else
                {
                    Part(4,X,-D/2+Skin*.14,Z+190.,Glass,Skin*.26,9.);
                    Part(4,X-Step*.16,-D/2+Skin*.14,Z+152.,Step*.024,Skin*.26,Height);
                    Part(4,X+Step*.16,-D/2+Skin*.14,Z+152.,Step*.024,Skin*.26,Height);
                }
            }
        }
        // 合顶共边去除内侧女儿墙。两侧屋面同材同高，共墙处用企口盖住允许的两厘米接缝。
        const int32 Deck = S.Roof==3 ? JointDeck : S.Roof==1 ? FlatDeck :
            (Manual&1u) ? (S.Roof==2 ? Plant : AutoPlant) : 4;
        Part(Deck,0,0,H-47.,bModules ? W-40. : W,bModules ? D-40. : D,12.);
        for (double Sign : {-1.,1.})
        {
            if (bModules)
            {
                if (S.Roof==3 && Sign==S.JoinSide)
                    Part(4,Sign*(W/2-1.),0,H-40.,5.,S.JoinEnd-S.JoinStart,2.);
                continue;
            }
            const int32 Coping = S.Roof==3 ? 5 : Trim;
            Part(Coping,0,Sign*(D-Skin)/2,H-21.,W,Skin,42.);
            auto Parapet = [&](double A,double B)
            {
                Part(Coping,Sign*(W-Edge)/2,(A+B-D)/2,H-21.,Edge,B-A,42.);
            };
            if (S.Roof == 3 && Sign == S.JoinSide)
            {
                Parapet(Skin,S.JoinStart);
                Parapet(S.JoinEnd,D-Skin);
                if (Sign > 0)
                    Part(4,W/2-.5,(S.JoinStart+S.JoinEnd-D)/2,H-40.,5.,S.JoinEnd-S.JoinStart,2.);
            }
            else Parapet(Skin,D-Skin);
        }
        if (S.Roof == 2 && !(Manual&1u))
        {
            for (double Sign : {-1.,1.})
            {
                const double X = Sign*W*.19;
                Part(Plant,X,D*.08,H-23.,W*.30,D*.32,36.);
                for (int32 N=-2; N<=2; ++N)
                    Part(4,X+W*N*.051,D*.08,H-4.,W*.029,D*.28,3.);
            }
        }
        else if (S.Roof == 0 && !(Manual&1u))
            Part(AutoPlant,W*.18,D*.12,H-22.,W*.31,D*.32,38.);
        // 逐件核对门间净空与合顶接缝，避免后加的柜台、墙、饰条把通道封死。
        if (S.bCorridor || S.Roof == 3)
        {
            for (int32 I=FirstPart; I<Out.Num(); ++I)
            {
                const FTransform& Piece = Out[I].Transform;
                const FVector Center = Yaw.UnrotateVector(Piece.GetTranslation()-Frame.GetTranslation());
                const FVector Half = (Yaw.Inverse()*Piece.GetRotation()).RotateVector(Piece.GetScale3D()*50.).GetAbs();
                if (S.bCorridor && FMath::Abs(Center.X-XDoor) < Half.X+DoorW/2-.25
                    && Center.Z-Half.Z < 250. && Center.Z+Half.Z > 3.) return false;
                if (S.Roof == 3 && (Out[I].Seed-1)/FeatureUnit<ModuleBase && FMath::Abs(Center.X-S.JoinSide*W/2) < Half.X+.25
                    && FMath::Abs(Center.Y) < D/2-Skin+Half.Y-.25 && Center.Z+Half.Z > H-35.) return false;
            }
        }
        return true;
    }

    /** 装配也在图节点内完成。暂时隐藏，宿主核对全部结果后再整体替换。 */
    /** 直接在 PCG 节点中展开原版参数构件，跳过同楼默认立面，避免墙片重叠。 */
    static bool AssembleAuthor(const FTransform& Frame, int32 Index, const FCityFrontageStyle& Style,
                               const UCityFrontageSettings& Settings, TArray<FPCGPoint>& Out,
                               TMap<int32,TArray<float>>& CustomData)
    {
        const int32 Count = Style.AuthorFrames.Num();
        if (!Count || Count > 8192 || Style.AuthorSlots.Num() != Count || Count+Out.Num() > MaxParts) return false;
        int32 Windows = 0, PanelCursor = 0;
        const FTransform Base(Frame.GetRotation(), Frame.GetLocation());
        for (int32 I = 0; I != Count; ++I)
        {
            const int32 Slot = Style.AuthorSlots[I];
            const FTransform& Local = Style.AuthorFrames[I];
            if (Slot < RoomSlot || !Settings.Units.IsValidIndex(Slot) || !Local.IsValid() || Local.GetTranslation().GetAbsMax() > 40010.
                || Local.GetScale3D().GetMin() <= 0 || Local.GetScale3D().GetMax() > 400.) return false;
            if (Slot == RoomSlot) ++Windows;
            else if (const FName Unit = Settings.Units[Slot]->GetFName(); Unit==TEXT("SM_CE_InteriorPanel") || Unit==TEXT("SM_CE_InteriorCap"))
            {
                if (PanelCursor+4 > Style.AuthorPanelData.Num()) return false;
                CustomData.FindOrAdd(Slot).Append(Style.AuthorPanelData.GetData()+PanelCursor,4);
                PanelCursor+=4;
            }
            const int32 Code = (AuthorBase+Slot)*FeatureUnit + Index*Stride+1;
            Out.Emplace(Local*Base, 1.f, Code);
        }
        if (Count == Windows || Windows*5 != Style.AuthorRoomData.Num() || PanelCursor != Style.AuthorPanelData.Num()) return false;
        for (float V : Style.AuthorRoomData) if (!FMath::IsFinite(V)) return false;
        for (float V : Style.AuthorPanelData) if (!FMath::IsFinite(V)) return false;
        if (Windows) CustomData.FindOrAdd(RoomSlot).Append(Style.AuthorRoomData);
        return true;
    }

    class FBuild final : public IPCGElement
    {
    public:
        virtual bool CanExecuteOnlyOnMainThread(FPCGContext*) const override { return true; }
        virtual bool IsCacheable(const UPCGSettings*) const override { return false; }
    protected:
        virtual bool SupportsBasePointDataInputs(FPCGContext*) const override { return true; }
        virtual bool ExecuteInternal(FPCGContext* Context) const override
        {
            auto* Source = Cast<UPCGComponent>(Context->ExecutionSource.Get());
            AActor* Host = Source ? Source->GetOwner() : nullptr;
            if (!IsPreview(Host)) return true;
            auto* Anchor = Cast<UStaticMeshComponent>(Host->GetRootComponent());
            if (!Anchor || !Anchor->GetStaticMesh() || !Anchor->GetMaterial(0)
                || Anchor->GetStaticMesh()->GetPathName() != TEXT("/Engine/BasicShapes/Cube.Cube")) return true;
            auto Inputs = Context->InputData.GetInputsByPin(PCGPinConstants::DefaultInputLabel);
            if (Inputs.Num() != 1) return true;
            auto* Points = Cast<UPCGBasePointData>(Inputs[0].Data.Get());
            const auto* Settings = Context->GetInputSettings<UCityFrontageSettings>();
            if (!Points || !Settings || Points->GetNumPoints() < 1 ||
                Points->GetNumPoints() > (Settings->bGround ? 24000 : MaxBuildings)) return true;
            auto* Generated = FPCGContext::NewObject_AnyThread<UPCGPointData>(Context);
            TArray<FPCGPoint>& Parts = Generated->GetMutablePoints();
            TMap<int32,TArray<float>> CustomData;
            for (int32 I = 0; I < Points->GetNumPoints(); ++I)
            {
                const FTransform& Frame = Points->GetTransform(I);
                const int32 Seed = Points->GetSeed(I);
                if (Settings->bGround)
                {
                    if (!Frame.IsValid() || Seed < 1 || Seed > int32(UE_ARRAY_COUNT(GroundHeights))) return true;
                    FTransform Tile = Frame;
                    Tile.AddToTranslation(FVector(0,0,GroundHeights[Seed-1]));
                    FVector Scale = Tile.GetScale3D();
                    Tile.SetScale3D(FVector(Scale.X,Scale.Y,.008));
                    Parts.Emplace(Tile,1.f,Seed);
                    continue;
                }
                if (!ValidFrame(Frame) || Seed <= 0) return true;
                if (Settings->Styles.IsValidIndex(I) && !Settings->Styles[I].AuthorFrames.IsEmpty())
                {
                    if (!AssembleAuthor(Frame,I,Settings->Styles[I],*Settings,Parts,CustomData)) return true;
                }
                else if (Settings->Styles.IsEmpty() || (Settings->Styles.IsValidIndex(I) && Settings->Styles[I].Entry == -1.))
                    Expand(Frame,I,Seed,Parts);
                else if (!Settings->Styles.IsValidIndex(I) || !Refine(Frame,I,Seed,Settings->Styles[I],Parts))
                    return true;
            }
            if (Parts.IsEmpty() || Parts.Num() > MaxParts) return true;
            if (Settings->bGround)
            {
                Context->OutputData.TaggedData.Emplace_GetRef().Data = Generated;
                return true;
            }
            const bool bArt = !Settings->Finishes.IsEmpty();
            TArray<TArray<FTransform>> Groups;
            Groups.SetNum(bArt ? Settings->Finishes.Num() : Stride);
            for (const auto& Part : Parts) Groups[SlotFor(Part.Seed-1)].Add(Part.Transform);
            for (int32 I = 0; I < Groups.Num(); ++I)
            {
                if (Groups[I].IsEmpty()) continue;
                auto* Batch = NewObject<UInstancedStaticMeshComponent>(Host, NAME_None, RF_Transient);
                Batch->ComponentTags.Add(FName(*FString::FromInt(I)));
                if (bArt && I != WhiteBox)
                {
                    Batch->SetStaticMesh(Settings->Units[I].Get());
                    Batch->SetMaterial(0,Settings->Finishes[I].Get());
                    if (Batch->GetStaticMesh() != Settings->Units[I].Get()
                        || Batch->GetMaterial(0) != Settings->Finishes[I].Get()) return true;
                }
                else
                {
                    auto* Material = UMaterialInstanceDynamic::Create(Anchor->GetMaterial(0)->GetMaterial(), Batch);
                    if (!Material) return true;
                    Material->SetVectorParameterValue(TEXT("Color"),Palette[I]);
                    Batch->SetStaticMesh(Anchor->GetStaticMesh());
                    Batch->SetMaterial(0,Material);
                }
                Batch->SetMobility(EComponentMobility::Movable);
                Batch->SetCanEverAffectNavigation(false);
                Batch->SetGenerateOverlapEvents(false);
                Batch->SetCollisionEnabled(ECollisionEnabled::NoCollision);
                Batch->SetupAttachment(Anchor);
                Batch->SetVisibility(false);
                const auto* Params = CustomData.Find(I);
                const int32 Channels = I == RoomSlot ? 5 : 4;
                if (Params) Batch->SetNumCustomDataFloats(Channels);
                if (I == RoomSlot)
                {
                    Batch->SetTranslucentSortPriority(-1);
                    Batch->SetCastShadow(false);
                }
                Batch->AddInstances(Groups[I],false,false,false);
                if (Params)
                {
                    if (Params->Num() != Channels*Groups[I].Num()) return true;
                    for (int32 J=0; J < Groups[I].Num(); ++J)
                        if (!Batch->SetCustomData(J,MakeArrayView(Params->GetData()+J*Channels,Channels),false)) return true;
                }
                Batch->RegisterComponent();
                if (!Batch->IsRegistered() || Batch->GetInstanceCount() != Groups[I].Num()) return true;
            }
            Context->OutputData.TaggedData.Emplace_GetRef().Data = Generated;
            return true;
        }
    };
}

FPCGElementPtr UCityFrontageSettings::CreateElement() const
{
    return MakeShared<CityFrontage::FBuild>();
}

int32 UCityFrontagePcg::PendingPreviewAssets()
{
    return IsInGameThread() ? FAssetCompilingManager::Get().GetNumRemainingAssets() : -1;
}

static int64 ScheduleCityFrontage(AActor* Host, const TArray<FTransform>& Envelopes, const TArray<int32>& Seeds,
                                  const TArray<FCityFrontageStyle>& Styles, bool bGround,
                                  const TArray<UMaterialInterface*>& Finishes, const TArray<UStaticMesh*>& Units)
{
    using namespace CityFrontage;
    if (!IsPreview(Host) || Host->FindComponentByClass<UPCGComponent>() || Envelopes.IsEmpty()
        || Envelopes.Num() > (bGround ? 24000 : MaxBuildings) || Envelopes.Num() != Seeds.Num()
        || (!Styles.IsEmpty() && (bGround || Styles.Num() != Envelopes.Num()))) return -1;
    UClass* SourceClass = FindObject<UClass>(nullptr, TEXT("/Script/PCG.PCGCreatePointsSettings"));
    if (!SourceClass) return -1;
    auto* Component = NewObject<UPCGComponent>(Host, NAME_None, RF_Transient);
    Component->GenerationTrigger = EPCGComponentGenerationTrigger::GenerateOnDemand;
#if WITH_EDITOR
    Component->SetEditingMode(EPCGEditorDirtyMode::Preview,EPCGEditorDirtyMode::Preview);
#endif
    auto* Graph = NewObject<UPCGGraph>(Component,bGround ? TEXT("FrontageGround") : TEXT("FrontageBuildings"),RF_Transient);
    UPCGSettings* SourceSettings = nullptr;
    UPCGNode* Source = Graph->AddNodeOfType(SourceClass, SourceSettings);
    UCityFrontageSettings* Facade = nullptr;
    UPCGNode* Build = Graph->AddNodeOfType(Facade);
    if (!Source || !SourceSettings || !Build || !Facade || !SourceSettings->IsA(SourceClass)) return -1;
    Facade->bGround = bGround;
    Facade->Styles = Styles;
    for (auto* Material : Finishes) Facade->Finishes.Add(Material);
    for (auto* Mesh : Units) Facade->Units.Add(Mesh);
    auto* Create = static_cast<UPCGCreatePointsSettings*>(SourceSettings);
    Create->PointsToCreate.Reset(Envelopes.Num());
    for (int32 I = 0; I < Envelopes.Num(); ++I)
    {
        if ((!bGround && !ValidFrame(Envelopes[I])) || !Envelopes[I].IsValid() || Seeds[I] <= 0) return -1;
        Create->PointsToCreate.Emplace(Envelopes[I],1.f,Seeds[I]);
    }
    using namespace PCGPinConstants;
    if (!Graph->AddEdge(Source,DefaultOutputLabel,Build,DefaultInputLabel)
        || !Graph->AddEdge(Build,DefaultOutputLabel,Graph->GetOutputNode(),DefaultOutputLabel)) return -1;
    Component->SetGraphLocal(Graph);
    Component->RegisterComponent();
    if (!Component->IsRegistered()) return -1;
    auto Task = Component->GenerateLocalGetTaskId(true);
    return Task == InvalidPCGTaskId ? -1 : int64(Task);
}

int64 UCityFrontagePcg::BeginFrontage(AActor* Host, const TArray<FTransform>& Envelopes, const TArray<int32>& Seeds,
                                      const TArray<FCityFrontageStyle>& Styles, bool bGround)
{
    return ScheduleCityFrontage(Host,Envelopes,Seeds,Styles,bGround,{},{});
}

int64 UCityFrontagePcg::BeginArtFrontage(AActor* Host, const TArray<FTransform>& Envelopes, const TArray<int32>& Seeds,
                                         const TArray<FCityFrontageStyle>& Styles,
                                         const TArray<UMaterialInterface*>& Finishes, const TArray<UStaticMesh*>& Units)
{
    using namespace CityFrontage;
    if (!IsPreview(Host) || Finishes.Num() <= RoomSlot || Finishes.Num() > MaxBatches || Finishes.Num()!=Units.Num())
        return -1;
    for (int32 I = 0; I < Units.Num(); ++I)
    {
        if (!IsValid(Units[I]) || !IsValid(Finishes[I])) return -1;
        const FString Path = Units[I]->GetPathName();
        if (Path != TEXT("/Engine/BasicShapes/Cube.Cube")
            && Path != TEXT("/Game/AI_layout/CityEditor/InteriorPanel/SM_CE_InteriorPanel.SM_CE_InteriorPanel")
            && Path != TEXT("/Game/AI_layout/CityEditor/InteriorPanel/SM_CE_InteriorCap.SM_CE_InteriorCap")
            && Path != TEXT("/Game/AI_layout/CityEditor/SM_CityEditor_Wedge.SM_CityEditor_Wedge")
            && Path != TEXT("/Game/AI_layout/CityEditor/SM_CityEditor_Quarter.SM_CityEditor_Quarter")) return -1;
    }
    return ScheduleCityFrontage(Host,Envelopes,Seeds,Styles,false,Finishes,Units);
}

int32 UCityFrontagePcg::ReadGround(AActor* Host, TArray<FTransform>& OutFrames)
{
    OutFrames.Reset();
    if (!CityFrontage::IsPreview(Host)) return -1;
    auto* Component = Host->FindComponentByClass<UPCGComponent>();
    if (!IsValid(Component) || !Component->IsRegistered()) return -1;
    if (Component->IsGenerating()) return -2;
    const auto& Data = Component->GetGeneratedGraphOutput().TaggedData;
    if (Data.Num() != 1) return -1;
    const auto* Points = Cast<UPCGBasePointData>(Data[0].Data.Get());
    if (!Points || Points->GetNumPoints() < 1 || Points->GetNumPoints() > 24000) return -1;
    OutFrames = Points->GetTransformsCopy();
    return OutFrames.Num();
}

int32 UCityFrontagePcg::ReadFrontage(AActor* Host, int32& Instances, int32& Batches,
                                    FString& Fingerprint, FVector& Low, FVector& High, TArray<int32>& RoleCounts,
                                    TArray<FVector>& Entries, TArray<FVector>& Services,
                                    TArray<int32>& StudioKeys, TArray<FTransform>& StudioFrames, TArray<FVector>& AuthorBounds)
{
    using namespace CityFrontage;
    Instances = Batches = 0;
    RoleCounts.Reset();
    Entries.Reset();
    Services.Reset();
    StudioKeys.Reset();
    StudioFrames.Reset();
    AuthorBounds.Reset();
    if (!IsPreview(Host)) return -1;
    auto* Component = Host->FindComponentByClass<UPCGComponent>();
    if (!IsValid(Component) || !Component->IsRegistered()) return -1;
    if (Component->IsGenerating()) return -2;
    const auto& Data = Component->GetGeneratedGraphOutput().TaggedData;
    if (Data.Num() != 1) return -1;
    const auto* Points = Cast<UPCGBasePointData>(Data[0].Data.Get());
    if (!Points || Points->GetNumPoints() < 1 || Points->GetNumPoints() > MaxParts) return -1;
    TInlineComponentArray<UInstancedStaticMeshComponent*> Components(Host);
    TMap<int32,UInstancedStaticMeshComponent*> Lookup;
    for (auto* Batch : Components)
    {
        if (!Batch->IsRegistered() || Batch->IsCollisionEnabled() || !Batch->GetMaterial(0)
            || Batch->ComponentTags.IsEmpty() || !Batch->GetStaticMesh()) return -1;
        Lookup.Add(FCString::Atoi(*Batch->ComponentTags[0].ToString()),Batch);
        Instances += Batch->GetInstanceCount();
    }
    Batches = Components.Num();
    if (Instances != Points->GetNumPoints() || Batches != Lookup.Num()) return -1;
    TSet<int32> Buildings;
    TMap<int32,int32> Next;
    FBox Bounds(ForceInit);
    TMap<int32,FBox> AuthorBoxes;
    TMap<int32,int32> ModuleRows;
    uint32 A = 0, B = 0;
    RoleCounts.SetNumZeroed(MaxBuildings*Stride);
    Entries.Init(FVector::ZeroVector,MaxBuildings);
    Services.Init(FVector::ZeroVector,MaxBuildings);
    for (int32 I = 0; I < Instances; ++I)
    {
        const int32 FullKey = Points->GetSeed(I)-1, Key = FullKey%FeatureUnit, Role = Key%Stride;
        if (!RoleCounts.IsValidIndex(Key)) return -1;
        const int32 Slot = SlotFor(FullKey);
        auto* Batch = Lookup.FindRef(Slot);
        FTransform Actual;
        if (!Batch || !Batch->GetInstanceTransform(Next.FindOrAdd(Slot)++,Actual,true)
            || !Actual.Equals(Points->GetTransform(I), .1)) return -1;
        Buildings.Add(Key/Stride);
        const FBox Box = Batch->GetStaticMesh()->GetBounds().GetBox().TransformBy(Actual);
        ++RoleCounts[Key+(Slot==RoomSlot ? 1 : 0)];
        const int32 Code = FullKey/FeatureUnit;
        if (Code >= ModuleBase)
        {
            // 实际墙头梁与同槽子件都必须逐一注册。携带实测梁变换与连续序号推得的件数。
            const int32 Piece=Code%32;
            const int32 Identity=(Code-Piece)*256+Key/Stride;
            if (Piece==0)
            {
                if (ModuleRows.Contains(Identity) || Role<FacadeAuto || Role>FacadeAuto+3) return -1;
                ModuleRows.Add(Identity,StudioKeys.Num());
                StudioKeys.Add(Identity);
                StudioFrames.Add(Actual);
            }
            const int32* Row=ModuleRows.Find(Identity);
            if (!Row || StudioKeys[*Row]!=Identity+Piece*256 || Piece>=24) return -1;
            StudioKeys[*Row]+=256;
        }
        else if (Slot > RoomSlot)
        {
            if (!AuthorBoxes.Contains(Key/Stride)) AuthorBoxes.Add(Key/Stride,FBox(ForceInit));
            AuthorBoxes[Key/Stride] += Box;
        }
        else if (Slot < RoomSlot && FullKey>=FeatureUnit)
        {
            StudioKeys.Add(FullKey/FeatureUnit*256+Key/Stride);
            StudioFrames.Add(Actual);
        }
        if (Role == MainDoor || Role == PassageFront || Role == ServiceDoor || Role == PassageRear)
        {
            // 世界空间取实际板件外缘。穿廊门楣与地坪距离 255 厘米。
            const bool Front = Role == MainDoor || Role == PassageFront;
            FVector Threshold = Actual.TransformPosition(FVector(0,Front || Code>=ModuleBase ? -50. : 50.,-50.));
            if (Role == PassageFront || Role == PassageRear) Threshold.Z -= 255.;
            (Front ? Entries : Services)[Key/Stride] = Threshold;
        }
        Bounds += Box;
        A = HashCombine(A,HashCombine(GetTypeHash(FullKey),GetTypeHash(Actual.GetTranslation())));
        B = HashCombine(B,HashCombine(GetTypeHash(Actual.GetScale3D()),GetTypeHash(Actual.GetRotation())));
    }
    for (auto* Batch : Components)
    {
        Batch->SetVisibility(true);
        if (!Batch->IsVisible()) return -1;
    }
    Low = Bounds.Min;
    High = Bounds.Max;
    RoleCounts.SetNum(Buildings.Num()*Stride);
    Entries.SetNum(Buildings.Num());
    Services.SetNum(Buildings.Num());
    AuthorBounds.Init(FVector::ZeroVector,Buildings.Num()*2);
    for (const auto& Pair : AuthorBoxes)
    {
        if (!AuthorBounds.IsValidIndex(2*Pair.Key+1)) return -1;
        AuthorBounds[2*Pair.Key]=Pair.Value.Min;
        AuthorBounds[2*Pair.Key+1]=Pair.Value.Max;
    }
    Fingerprint = FString::Printf(TEXT("%08x%08x"), A, B);
    return Buildings.Num();
}
