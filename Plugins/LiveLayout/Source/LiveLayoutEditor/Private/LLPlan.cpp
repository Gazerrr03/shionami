#include "LLWorkflow.h"
#include "LLSession.h"
#include "LLModel.h"

using namespace LLFlow;

namespace
{
    /** 矩形平台使用局部坐标求射线与顶边的交点，平台旋转后端口跟随。 */
    bool PortLL(const FLLItem& Item,FVector Towards,FVector& Port)
    {
        const auto& S=Item.Shape;
        if(S.Cells || S.bRamp || S.Points.Num()<3 || Item.Pose.GetUnitAxis(EAxis::Z).Z<.99)return false;
        const FVector2D Start=FBox2D(S.Points).GetCenter();
        const FVector2D Unit=(FVector2D(Item.Pose.InverseTransformPosition(Towards))-Start).GetSafeNormal();
        if(Unit.IsNearlyZero())return false;
        double Nearest=1.e10;
        for(int32 I=0;I<S.Points.Num();++I)
        {
            const auto P=S.Points[I];
            const FVector2D Edge=S.Points[(I+1)%S.Points.Num()]-P;
            const double Den=FVector2D::CrossProduct(Unit,Edge);
            if(FMath::Abs(Den)<.00001)continue;
            const double T=FVector2D::CrossProduct(P-Start,Edge)/Den;
            const double U=FVector2D::CrossProduct(P-Start,Unit)/Den;
            if(T>0. && U>=-.0001 && U<=1.0001)Nearest=FMath::Min(Nearest,T);
        }
        if(Nearest>1.e8)return false;
        Port=Item.Pose.TransformPosition(FVector(Start+Unit*(Nearest-1.),S.Height));
        return true;
    }

    bool ReadOutlineLL(const FData& Edit,TArray<FVector2D>& Points)
    {
        const TArray<TSharedPtr<FJsonValue>>* List=nullptr;
        if(!Edit->TryGetArrayField(TEXT("points"),List) || List->Num()<3 || List->Num()>128)return false;
        Points.Reset();
        for(auto& Pair:*List)
        {
            const TArray<TSharedPtr<FJsonValue>>* XY=nullptr;
            FVector2D P;
            if(!Pair.IsValid() || !Pair->TryGetArray(XY) || XY->Num()!=2 ||
                !(*XY)[0]->TryGetNumber(P.X) || !(*XY)[1]->TryGetNumber(P.Y) ||
                !FMath::IsFinite(P.X) || !FMath::IsFinite(P.Y) || P.GetAbsMax()>100000.)return false;
            Points.Add(P);
        }
        return true;
    }
}

/** 前段不回滚。上一次实际铺到的位置作为新起点，只重算还没提交的部分。 */
bool FStep::BuildLink(const FLLItem& A,const FLLItem& B,FVector Join,bool bFirst,FString& Why)
{
    FVector Start=Join,End;
    if((bFirst && !PortLL(A,B.Pose.GetLocation(),Start)) || !PortLL(B,Start,End) || Count<=Segment)
    {Why=TEXT("桥端要选中两个有顶边的水平平台");return false;}
    const auto Part=(End-Start)/(Count-Segment);
    const double Length=Part.Size();
    if(Length<10. || Length>10000. || Part.GetSafeNormal().Z>.65 || Part.GetSafeNormal().Z<-.65)
    {Why=TEXT("两端过近、过远或连接坡度过陡");return false;}
    const auto Attitude=Part.Rotation().Quaternion();
    JoinPoint=Start+Part;
    FLLItem Board;
    Board.Shape.Id=After.IsEmpty()?FGuid::NewGuid():After.CreateConstIterator().Key();
    Board.Shape.Height=Depth;
    const double X=Length*.5+.5,Y=Width*.5;
    Board.Shape.Points={{-X,-Y},{X,-Y},{X,Y},{-X,Y}};
    Board.Pose=FTransform(Attitude,Start+Part*.5-Attitude.RotateVector(FVector(0,0,Depth)));
    After.Add(Board.Shape.Id,Board);
    Before.Add(From,A);Before.Add(To,B);
    Edits.Add(Board.Shape.Id);
    return ALLBlock::Validate(Board.Shape,Why);
}

/** 在值副本中逐步执行，预览不会创建 Actor 或产生撤销记录。 */
bool FLLWorkflow::BuildPlan(const FData& Input,const FRead& Context,FTask& Plan,FString& Error)
{
    auto Fail=[&](const TCHAR* Reason){Error=Reason;return false;};
    const TArray<TSharedPtr<FJsonValue>>* Edits=nullptr;
    if(!Input->TryGetArrayField(TEXT("edits"),Edits) || Edits->IsEmpty() || Edits->Num()>128)
        return Fail(TEXT("一次请求需要 1 至 128 个操作"));
    auto Scratch=Context.Design;
    TMap<FString,FGuid> Aliases;
    auto Resolve=[&](FString Ref)
    {
        FGuid Key;
        if(!FGuid::Parse(Ref,Key))Key=Aliases.FindRef(Ref);
        return Key;
    };
    auto Address=[&](const FData& DataIn,const TCHAR* Field)
    {
        const TArray<TSharedPtr<FJsonValue>>* Ref=nullptr;
        if(DataIn->TryGetArrayField(Field,Ref) && Ref->Num()==2 && (*Ref)[1]->AsString()==TEXT("top"))
            return Resolve((*Ref)[0]->AsString());
        return Resolve(String(DataIn,Field));
    };
    // 仅读依赖不占用写入额度。每一笔都检查对应版本，防止手动移走起点后仍在旧坐标铺路。
    TArray<FGuid> Required;
    const TSharedPtr<FJsonObject>* Expected=nullptr;
    if (Input->HasField(TEXT("expectedVersions")) && (!Input->TryGetObjectField(TEXT("expectedVersions"),Expected) ||
        !Expected || !Expected->IsValid() || (*Expected)->Values.Num()>128))
        return Fail(TEXT("依赖版本需要最多 128 个目标及其指纹"));
    if (Expected)
        for(const auto& Pair:(*Expected)->Values)
        {
            FGuid Key=Resolve(FString(Pair.Key));
            FString Hash;
            if(!Scratch.Contains(Key) || !Pair.Value.IsValid() || !Pair.Value->TryGetString(Hash) ||
                FLLRecords::Fingerprint(Scratch[Key])!=Hash)
                return Fail(TEXT("依赖版本已变化，请重新查询目标"));
            Required.AddUnique(Key);
        }
    auto Push=[&](FStep&& Action)
    {
        if(Plan.Steps.Num()>=256 || Action.Edits.Num()>128)return Fail(TEXT("任务过大，请分区搭建"));
        for(auto Id:Required) if(const auto* Dependency=Scratch.Find(Id)) Action.Before.Add(Id,*Dependency);
        for(auto Id:Action.Edits)
        {
            if(Context.Locked.Contains(Id))return Fail(TEXT("目标已锁定或不在当前可编辑图层"));
            if(auto* Old=Scratch.Find(Id))
            {
                Action.Before.Add(Id,*Old);Plan.Scope+=Bounds(*Old);
                if(Old->Shape.bProtected)return Fail(TEXT("目标受保护"));
            }
            if(const auto* New=Action.After.Find(Id))
            {
                if(!New->Pose.IsValid() || New->Pose.GetLocation().GetAbsMax()>1.e7 ||
                    New->Shape.Points.Num()>256 || New->Shape.Modifiers.Num()>32 || !ALLBlock::Validate(New->Shape,Error))
                {if(Error.IsEmpty())Error=TEXT("参数异常或超出单件限制");return false;}
                Scratch.Add(Id,*New);
                Plan.Scope+=Bounds(*New);
            }
            else {Plan.bDestructive=true;Scratch.Remove(Id);}
        }
        if(!FLLModel::ValidateSeams(Scratch,Action.Edits,Error))return false;
        Plan.Steps.Add(MoveTemp(Action));
        return true;
    };
    for(const auto& Entry:*Edits)
    {
        const TSharedPtr<FJsonObject>* Ptr=nullptr;
        if(!Entry.IsValid() || !Entry->TryGetObject(Ptr) || !*Ptr)return Fail(TEXT("每个操作必须是对象"));
        const auto Edit=Ptr->ToSharedRef();
        FStep Action;
        const FString Op=String(Edit,TEXT("op")).ToLower();
        Action.Op=Op;
        if(Op==TEXT("ue"))
        {
            if(Plan.Source!=EOrigin::Assistant || !bUseMcp)return Fail(TEXT("UE MCP 仅可通过已开启的 Codex 协同入口操作"));
            if(Plan.Steps.FilterByPredicate([](const FStep& Step){return Step.NativeTool.IsValid();}).Num()>=12)
                return Fail(TEXT("一份提案最多 12 项 UE MCP 操作，请分批执行"));
            Action.NativeTool=MakeShared<FLLMcpStep>();
            if(!Action.NativeTool->Prepare(*Owner,Edit,Error))return false;
            if(Action.NativeTool->bPlace)
            {
                const FVector Center=Action.NativeTool->Pose.GetLocation();
                Plan.Scope+=Center-FVector(45.);Plan.Scope+=Center+FVector(45.);
            }
            for(const auto& Previous:Plan.Steps)
                if(auto P=Previous.NativeTool;P && ((P->bPlace && Action.NativeTool->bPlace && P->Label.Equals(Action.NativeTool->Label,ESearchCase::IgnoreCase)) ||
                   (P->Target.IsValid() && P->Target==Action.NativeTool->Target && !P->bRead && !Action.NativeTool->bRead && P->Tool==Action.NativeTool->Tool)))
                    return Fail(TEXT("UE MCP 操作目标或名称重复，请合并同类修改"));
            Plan.Steps.Add(MoveTemp(Action));
            continue;
        }
        if(Plan.Steps.Num() && Plan.Steps.Last().NativeTool)return Fail(TEXT("请先完成快速编辑，再调用 UE MCP"));
        FGuid Target=Resolve(String(Edit,TEXT("id")));
        const FString Alias=String(Edit,TEXT("key"));
        if(!Alias.IsEmpty() && (Alias.Len()>64 || !Alias.StartsWith(TEXT("@")) || Aliases.Contains(Alias)))
            return Fail(TEXT("局部别名需要以 @ 开头且唯一"));
        if(Op==TEXT("connect"))
        {
            const auto A=Address(Edit,TEXT("from")),B=Address(Edit,TEXT("to"));
            if(!Scratch.Contains(A) || !Scratch.Contains(B) || A==B)return Fail(TEXT("连接端点缺失或重复"));
            const int32 Count=FMath::RoundToInt(FMath::Clamp(Number(Edit,TEXT("segments"),1.),1.,64.));
            FVector Join=FVector::ZeroVector;
            for (int32 Index=0;Index<Count;++Index)
            {
                FStep Part;Part.Op=Op;Part.Segment=Index;Part.Count=Count;Part.From=A;Part.To=B;
                Part.Width=FMath::Clamp(Number(Edit,TEXT("widthCm"),180.),60.,5000.);
                Part.Depth=FMath::Clamp(Number(Edit,TEXT("depthCm"),24.),5.,500.);
                if(!Part.BuildLink(Scratch[A],Scratch[B],Join,Index==0,Error))return false;
                Join=Part.JoinPoint;
                if(Index==Count-1 && !Alias.IsEmpty())Aliases.Add(Alias,Part.After.CreateConstIterator().Key());
                if(!Push(MoveTemp(Part)))return false;
            }
            continue;
        }
        if(Op==TEXT("sculpt"))
        {
            FVector Center;
            if(!Vector(Edit,TEXT("center"),Center))return Fail(TEXT("地形笔刷需要中心"));
            FString Type=String(Edit,TEXT("brush"));
            auto Mode=Type==TEXT("level")?ELLBrush::Level:Type==TEXT("smooth")?ELLBrush::Smooth:Type==TEXT("lower")?ELLBrush::Lower:ELLBrush::Raise;
            auto Terrain=Scratch;
            if(!FLLModel::Sculpt(Terrain,Center,FMath::Clamp(Number(Edit,TEXT("radiusCm"),185),10.,5000.),
                FMath::Clamp(Number(Edit,TEXT("strengthCm"),30.),1.,500.),Mode,Number(Edit,TEXT("aimZ"),Center.Z),Error))return false;
            for(auto Id:FLLCommands::Changes(Scratch,Terrain))
            {
                Action.After.Add(Id,Terrain[Id]); Action.Edits.Add(Id);
            }
            if(Action.Edits.IsEmpty())return Fail(TEXT("地形笔刷没有作用到可编辑地形"));
            if(!Push(MoveTemp(Action)))return false;
            continue;
        }

        FLLItem Item;
        const bool Create=Op==TEXT("box") || Op==TEXT("ramp") || Op==TEXT("door") || Op==TEXT("polygon") || Op==TEXT("terrain");
        if(Create)
        {
            FVector P,Size;
            if(!Vector(Edit,TEXT("baseCenterCm"),P))return Fail(TEXT("新建件缺少底部中心坐标"));
            if(Op==TEXT("polygon"))
            {
                if(!ReadOutlineLL(Edit,Item.Shape.Points))return Fail(TEXT("轮廓需要局部 XY 坐标序列"));
                Item.Pose=FTransform(P);Item.Shape.Id=FGuid::NewGuid();
                Item.Shape.Height=Number(Edit,TEXT("heightCm"),150.);
            }
            else
            {
                if(!Vector(Edit,TEXT("sizeCm"),Size) || Size.GetMin()<1. || Size.GetMax()>100000.)
                    return Fail(TEXT("尺寸须在 1 至 100000 厘米内"));
                Item=Owner->Box(P,Size.X,Size.Y,Size.Z,Op==TEXT("ramp"),Op==TEXT("door"));
            }
            Target=Item.Shape.Id;
            FVector Euler;
            if(Vector(Edit,TEXT("rotationEulerDegrees"),Euler))Item.Pose.SetRotation(FQuat::MakeFromEuler(Euler));
            if(Op==TEXT("terrain") && !FLLModel::Terrain(Item,FMath::RoundToInt(FMath::Clamp(Number(Edit,TEXT("cells"),16),2.,96.)),Item.Shape.Height,Error))return false;
        }
        else
        {
            if (!Scratch.Contains(Target))return Fail(TEXT("目标未加载或 ID 不在本次上下文中"));
            Item=Scratch[Target];
            if(Op==TEXT("height"))Item.Shape.Height=Number(Edit,TEXT("heightCm"),-1.);
            else if(Op==TEXT("move"))
            {
                FVector P;
                if(Vector(Edit,TEXT("deltaCm"),P))Item.Pose.AddToTranslation(P);
                else if(Vector(Edit,TEXT("baseCenterCm"),P))Item.Pose.SetLocation(P);
                else return Fail(TEXT("移动需要 deltaCm 或 baseCenterCm"));
            }
            else if(Op==TEXT("rotate"))
            {
                FVector Euler;
                if(!Vector(Edit,TEXT("rotationEulerDegrees"),Euler))return Fail(TEXT("缺少欧拉角度"));
                Item.Pose.SetRotation(FQuat::MakeFromEuler(Euler));
            }
            else if(Op==TEXT("split"))
            {
                FVector Point,Normal;
                if(!Vector(Edit,TEXT("localPoint"),Point) || !Vector(Edit,TEXT("localNormal"),Normal) || !Normal.Normalize())
                    return Fail(TEXT("切面需要局部坐标点和法线"));
                FLLShape A,B;
                if(!Item.Shape.Slice(Point,Normal,A,B,Error))return false;
                auto Other=Item;Other.Shape=MoveTemp(B);Item.Shape=MoveTemp(A);
                Action.After.Add(Other.Shape.Id,Other);Action.Edits.Add(Other.Shape.Id);
                if(!Alias.IsEmpty())Aliases.Add(Alias,Other.Shape.Id);
            }
            else if(Op==TEXT("hole") || Op==TEXT("merge") || Op==TEXT("intersect"))
            {
                FVector P,Size,Euler;
                if(!Vector(Edit,TEXT("center"),P) || !Vector(Edit,TEXT("sizeCm"),Size) || Size.GetMin()<1. || Size.GetMax()>100000.)
                    return Fail(TEXT("刀具需要世界中心和尺寸"));
                auto Cutter=Owner->Box(P,Size.X,Size.Y,Size.Z);
                if(Vector(Edit,TEXT("rotationEulerDegrees"),Euler))Cutter.Pose.SetRotation(FQuat::MakeFromEuler(Euler));
                Cutter.Pose.AddToTranslation(-Cutter.Pose.GetUnitAxis(EAxis::Z)*Size.Z*.5);
                if(!FLLModel::Combine(Item,Cutter,Op==TEXT("hole")?ELLSolid::Remove:Op==TEXT("merge")?ELLSolid::Merge:ELLSolid::Keep,Error))return false;
            }
            else if(Op==TEXT("edge") || Op==TEXT("vertex"))
            {
                FVector Delta;
                if(!Vector(Edit,TEXT("deltaCm"),Delta) || !FLLModel::Sketch(Item.Shape,FMath::RoundToInt(FMath::Clamp(Number(Edit,TEXT("index"),-1),-1.,1000.)),
                    Op==TEXT("edge"),FVector2D(Delta),Error))return Fail(TEXT("无效的点或边编辑"));
            }
            else if(Op!=TEXT("delete"))return Fail(TEXT("超出白盒操作允许列表"));
            if(Op!=TEXT("delete") && Item.Same(Scratch[Target]))return Fail(TEXT("操作不会改变目标"));
        }
        Action.Edits.Add(Target);
        if(Op!=TEXT("delete"))Action.After.Add(Target,Item);
        if(!Alias.IsEmpty() && Op!=TEXT("split"))Aliases.Add(Alias,Target);
        if(!Push(MoveTemp(Action)))return false;
    }
    if(Plan.Scope.IsValid)Plan.Scope=Plan.Scope.ExpandBy(300.);
    return !Plan.Steps.IsEmpty();
}
