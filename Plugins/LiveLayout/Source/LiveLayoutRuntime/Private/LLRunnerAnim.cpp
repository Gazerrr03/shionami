#include "LLRunnerAnim.h"

#include "Animation/AnimSingleNodeInstanceProxy.h"
#include "BonePose.h"
#include "TwoBoneIK.h"

namespace LLRunnerPose
{
    using FBone=FCompactPoseBoneIndex;

    /** 由当前紧凑姿势求组件空间变换，保留肩膀以上的动画层次。 */
    FTransform Component(const FCompactPose& Pose, FBone Bone)
    {
        FTransform Result=Pose[Bone];
        for (FBone Parent=Pose.GetParentBoneIndex(Bone);Parent.GetInt()!=INDEX_NONE;Parent=Pose.GetParentBoneIndex(Parent))
            Result*=Pose[Parent];
        return Result;
    }

    /** 每套骨骼布局验证一次实际四肢骨链。缺失或被细节级别裁掉时保留原动画。 */
    struct FLimb
    {
        FBone Proximal{INDEX_NONE},Joint{INDEX_NONE},End{INDEX_NONE};
        bool Bind(const FBoneContainer& Bones, FName Name)
        {
            const int32 MeshIndex=Bones.GetReferenceSkeleton().FindBoneIndex(Name);
            if (MeshIndex==INDEX_NONE) return false;
            End=Bones.MakeCompactPoseIndex(FMeshPoseBoneIndex(MeshIndex));
            if (End.GetInt()==INDEX_NONE) return false;
            Joint=Bones.GetParentBoneIndex(End);
            if (Joint.GetInt()==INDEX_NONE) return false;
            Proximal=Bones.GetParentBoneIndex(Joint);
            return Proximal.GetInt()!=INDEX_NONE && Bones.GetParentBoneIndex(Proximal).GetInt()!=INDEX_NONE;
        }

        void Solve(FCompactPose& Pose, const FVector& Goal, const FVector& Bend, const float Weight) const
        {
            const FTransform Parent=Component(Pose,Pose.GetParentBoneIndex(Proximal));
            FTransform Upper=Pose[Proximal]*Parent,Lower=Pose[Joint]*Upper,Hand=Pose[End]*Lower;
            // 不拉伸骨长。肘朝外下方，膝盖朝墙面略向外打开。
            const FVector Pole=Upper.GetLocation()+Bend;
            AnimationCore::SolveTwoBoneIK(Upper,Lower,Hand,Pole,Goal,false,1.,1.);
            const auto Adjust=[&Pose,Weight](FBone Bone, const FTransform& Local)
            {
                FQuat Rotation=FQuat::Slerp(Pose[Bone].GetRotation(),Local.GetRotation(),Weight);
                if (!Rotation.ContainsNaN()) Pose[Bone].SetRotation(Rotation.GetNormalized());
            };
            Adjust(Proximal,Upper.GetRelativeTransform(Parent));
            Adjust(Joint,Lower.GetRelativeTransform(Upper));
            Adjust(End,Hand.GetRelativeTransform(Lower));
        }
    };

    /** PreUpdate 在游戏线程复制输入。求值只读取快照和当前姿势，绝不在动画工作线程追踪场景。 */
    struct FProxy final : FAnimSingleNodeInstanceProxy
    {
        explicit FProxy(UAnimInstance* Instance) : FAnimSingleNodeInstanceProxy(Instance) {}

        virtual void PreUpdate(UAnimInstance* Instance, float Dt) override
        {
            FAnimSingleNodeInstanceProxy::PreUpdate(Instance,Dt);
            Pending=CastChecked<ULLRunnerAnim>(Instance)->Input;
            Delta=Dt;
        }

        virtual bool Evaluate(FPoseContext& Output) override
        {
            if (!FAnimSingleNodeInstanceProxy::Evaluate(Output)) return false;
            FCompactPose& Pose=Output.Pose;
            if (Pose.GetNumBones()==0 || Pending.Clip.IsNone()) return true;
            const FBoneContainer& Bones=Pose.GetBoneContainer();
            if (Pose.GetNumBones()!=Last.Num() || Layout!=Bones.GetSerialNumber())
            {
                Layout=Bones.GetSerialNumber();
                bCanReach=Arms[0].Bind(Bones,TEXT("hand_l")) && Arms[1].Bind(Bones,TEXT("hand_r"));
                bCanBrace=Legs[0].Bind(Bones,TEXT("foot_l")) && Legs[1].Bind(Bones,TEXT("foot_r"));
                Last.Reset();
                From.Reset();
            }
            if (Pending.Clip!=Playing)
            {
                Playing=Pending.Clip;
                From=Last;
                Age=0.f;
                Duration=Pending.BlendSeconds;
            }
            const FBone Root(0);
            Pose[Root].AddToTranslation(-Pending.RootMotion);
            if (bCanReach && Pending.Support>0.f)
            {
                if (Pending.bHigh)
                {
                    const FVector Center=(Component(Pose,Arms[0].Proximal).GetLocation()+Component(Pose,Arms[1].Proximal).GetLocation())*.5;
                    const FVector Ideal=Pending.Edge-Pending.Forward*34.-FVector::UpVector*20.;
                    const FVector To=Ideal-Center;
                    const FVector Correction=Pending.Forward*FMath::Clamp(To.Dot(Pending.Forward),-21.,21.)+
                        FVector::UpVector*FMath::Clamp(To.Z,-25.,40.);
                    Pose[Root].AddToTranslation(Correction*Pending.Support);
                }
                for (int I=0;I<2;++I)
                {
                    const FVector Side=I==1?Pending.Right:-Pending.Right;
                    Arms[I].Solve(Pose,Pending.Hands[I],Side*29.-FVector::UpVector*47.,Pending.Support);
                    if (bCanBrace && Pending.Braced[I]>.001f)
                        Legs[I].Solve(Pose,Pending.Feet[I],Side*40.+Pending.Forward*32.,Pending.Braced[I]*Pending.Support);
                }
            }
            // 缓存上一帧最终局部变换。短时间连续从走切到跑再起跳时，也从当前可见姿态接续。
            Age+=Delta;
            if (From.Num()==Pose.GetNumBones() && Age<Duration)
            {
                const float A=FMath::SmoothStep(0.f,Duration,Age);
                for (FBone B : Pose.ForEachBoneIndex())
                {
                    const FTransform Goal=Pose[B];
                    Pose[B].Blend(From[B.GetInt()],Goal,A);
                }
            }
            else From.Reset();
            Pose.CopyBonesTo(Last);
            return true;
        }

        FLLPoseInput Pending;
        float Delta=0.f,Age=0.f,Duration=0.f;
        FName Playing;
        uint16 Layout=0;
        bool bCanReach=false,bCanBrace=false;
        FLimb Arms[2],Legs[2];
        TArray<FTransform> Last,From;
    };
}

FAnimInstanceProxy* ULLRunnerAnim::CreateAnimInstanceProxy()
{
    return new LLRunnerPose::FProxy(this);
}
