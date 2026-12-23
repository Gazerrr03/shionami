#include "LLPlayChat.h"
#include "LLPlayCharacter.h"
#include "Camera/PlayerCameraManager.h"
#include "Components/CapsuleComponent.h"
#include "Engine/GameViewportClient.h"
#include "Engine/Texture2D.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Math/Float16Color.h"
#include "RHIGPUReadback.h"
#include "RHICommandList.h"
#include "Slate/SceneViewport.h"

/** 渲染线程只拿到独立的纹理引用和回读缓冲。关闭、切场景或退出 PIE 不回调控件。 */
struct FLLReadback
{
    FRHIGPUTextureReadback Copy{TEXT("LLPlayerView")};
    FLLPlayerFrame Frame;
    TAtomic<bool> bCopied{false},bDone{false};
    bool bReading=false;
    FIntPoint Source;
    EPixelFormat Format=PF_Unknown;

    void Read()
    {
        int32 Pitch=0,Rows=0;
        const void* Raw=Copy.Lock(Pitch,&Rows);
        if (Raw && Pitch>=Source.X && (!Rows || Rows>=Source.Y))
        {
            const double Scale=FMath::Min3(1.,960./Source.X,640./Source.Y);
            const int32 W=FMath::Max(1,FMath::RoundToInt(Source.X*Scale));
            const int32 H=FMath::Max(1,FMath::RoundToInt(Source.Y*Scale));
            Frame.Size=FIntPoint(W,H);
            Frame.Pixels.SetNumUninitialized(W*H);
            for (int32 Y=0;Y<H;++Y)
            {
                const int32 Row=((2*Y+1)*Source.Y/(2*H))*Pitch;
                for (int32 X=0;X<W;++X)
                {
                    const int32 Offset=Row+(2*X+1)*Source.X/(2*W);
                    FColor C;
                    if(Format==PF_FloatRGBA) C=static_cast<const FFloat16Color*>(Raw)[Offset].GetFloats().ToFColorSRGB();
                    else if(Format==PF_A2B10G10R10)
                    {
                        uint32 V=static_cast<const uint32*>(Raw)[Offset];
                        C=FColor((V>>2)&255,(V>>12)&255,(V>>22)&255);
                    }
                    else
                    {
                        C=static_cast<const FColor*>(Raw)[Offset];
                        if(Format==PF_R8G8B8A8)Swap(C.R,C.B);
                    }
                    C.A=255;
                    Frame.Pixels[Y*W+X]=C;
                }
            }
        }
        if(Raw)Copy.Unlock();
        bDone.Store(true);
    }
};

TSharedRef<FJsonObject> FLLPlayerFrame::Describe() const
{
    using namespace LLFlow;
    auto O=Data();
    O->SetObjectField(TEXT("feetCm"),Vec(Feet));
    O->SetObjectField(TEXT("cameraCm"),Vec(Eye));
    O->SetObjectField(TEXT("forward"),Vec(Rotation.Vector()));
    O->SetObjectField(TEXT("right"),Vec(FRotationMatrix(Rotation).GetUnitAxis(EAxis::Y)));
    O->SetNumberField(TEXT("fovDegrees"),Fov);
    O->SetNumberField(TEXT("pixelWidth"),Size.X);
    O->SetNumberField(TEXT("pixelHeight"),Size.Y);
    if(bHit)O->SetObjectField(TEXT("hitCm"),Vec(Hit));
    if(Target.IsValid())O->SetStringField(TEXT("targetId"),Target.ToString());
    return O;
}

void FLLPlayerView::Start(ALLPlayCharacter* Pawn)
{
    Stop();
    if(!Pawn || !Pawn->GetWorld() || Pawn->GetWorld()->WorldType!=EWorldType::PIE)return;
    auto* VP=Pawn->GetWorld()->GetGameViewport();
    if(!VP)return;
    Player=Pawn;
    Viewport=VP;
    Handle=VP->OnDrawn().AddRaw(this,&FLLPlayerView::OnDraw);
}

void FLLPlayerView::Stop()
{
    if(Handle.IsValid() && Viewport.IsValid())Viewport->OnDrawn().Remove(Handle);
    Handle.Reset(); Viewport.Reset(); Player.Reset();
    Pending.Reset(); Latest={}; Serial=0; Next=0.;
    Brush.SetResourceObject(nullptr); Texture.Reset();
}

/** 只读取当前 PIE 的独立游戏渲染目标。没有独立目标时拒绝回退到整窗截图。 */
void FLLPlayerView::OnDraw()
{
    auto* Pawn=Player.Get();
    auto* VP=Viewport.Get();
    if(!Pawn || !VP || !Pawn->GetWorld() || Pawn->GetWorld()->GetGameViewport()!=VP)return;
    auto* PC=Cast<APlayerController>(Pawn->GetController());
    auto* Scene=VP->GetGameViewport();
    const ISlateViewport* SlateView=Scene;
    if(!PC || PC->GetViewTarget()!=Pawn || !SlateView || !SlateView->UseSeparateRenderTarget())return;
    if(Pending)
    {
        auto Work=Pending;
        if(Work->bDone.Load())
        {
            if(!Work->Frame.Pixels.IsEmpty())
            {
                Latest=MoveTemp(Work->Frame);
                Upload();
            }
            Pending.Reset();
        }
        else
        {
            if(!Work->bReading && Work->bCopied.Load() && Work->Copy.IsReady())
            {
                Work->bReading=true;
                ENQUEUE_RENDER_COMMAND(LLResolveView)([Work](FRHICommandListImmediate&){Work->Read();});
            }
            return;
        }
    }
    const double Now=FPlatformTime::Seconds();
    if(Now<Next)return;
    Next=Now+.2;
    const FTextureRHIRef Source=Scene->GetRenderTargetTexture();
    if(!Source || Source->GetSizeX()<32 || Source->GetSizeY()<32)return;
    const EPixelFormat Format=Source->GetFormat();
    if(Format!=PF_B8G8R8A8 && Format!=PF_R8G8B8A8 && Format!=PF_FloatRGBA && Format!=PF_A2B10G10R10)return;
    auto Work=MakeShared<FLLReadback,ESPMode::ThreadSafe>();
    Pending=Work;
    Work->Source=FIntPoint(Source->GetSizeX(),Source->GetSizeY()); Work->Format=Format;
    auto& Frame=Work->Frame;
    Frame.Serial=++Serial; Frame.Time=Now;
    Frame.Feet=Pawn->GetActorLocation()-FVector(0,0,Pawn->GetCapsuleComponent()->GetScaledCapsuleHalfHeight());
    PC->GetPlayerViewPoint(Frame.Eye,Frame.Rotation);
    if(PC->PlayerCameraManager)Frame.Fov=PC->PlayerCameraManager->GetFOVAngle();
    FHitResult Hit;
    FCollisionQueryParams Query(SCENE_QUERY_STAT(LLChatAim),true,Pawn);
    Frame.bHit=Pawn->GetWorld()->LineTraceSingleByChannel(Hit,Frame.Eye,Frame.Eye+Frame.Rotation.Vector()*6000.,ECC_Visibility,Query);
    if(Frame.bHit)Frame.Hit=Hit.ImpactPoint;
    if(auto* Target=Cast<ALLBlock>(Hit.GetActor()))Frame.Target=Target->Shape.Id;
    ENQUEUE_RENDER_COMMAND(LLCopyView)([Work,Source](FRHICommandListImmediate& RHICmdList)
    {
        Work->Copy.EnqueueCopy(RHICmdList,Source.GetReference());
        Work->bCopied.Store(true);
    });
}

/** 缩略图与发送给助手的图像共用一份像素，试跑过程中不写视频和临时帧序列。 */
void FLLPlayerView::Upload()
{
    const auto S=Latest.Size;
    if(!Texture.IsValid() || Texture->GetSizeX()!=S.X || Texture->GetSizeY()!=S.Y)
    {
        Texture.Reset(UTexture2D::CreateTransient(S.X,S.Y,PF_B8G8R8A8));
        if(!Texture.IsValid())return;
        Texture->SRGB=true;
        Texture->NeverStream=true;
        Texture->UpdateResource();
        Brush.SetResourceObject(Texture.Get());
        Brush.ImageSize=FVector2D(S.X,S.Y);
        Brush.DrawAs=ESlateBrushDrawType::Image;
    }
    auto* Region=new FUpdateTextureRegion2D(0,0,0,0,S.X,S.Y);
    uint8* Bytes=static_cast<uint8*>(FMemory::Malloc(Latest.Pixels.Num()*sizeof(FColor)));
    FMemory::Memcpy(Bytes,Latest.Pixels.GetData(),Latest.Pixels.Num()*sizeof(FColor));
    Texture->UpdateTextureRegions(0,1,Region,S.X*4,4,Bytes,[](uint8* Data,const FUpdateTextureRegion2D* Area)
    {FMemory::Free(Data);delete Area;});
}
