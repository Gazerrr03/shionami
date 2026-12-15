"""Mac authoring runner for Tencent Hunyuan3D-2mv, no painting pipeline or server.

Use the published model classes and MV preprocessor as-is. Keep one stage on
Metal at a time. Conditional and null passes are sequential to fit 16 GB.
"""
import argparse
import gc
import hashlib
import json
import os
from pathlib import Path
import sys
import time
import types

os.environ.update(HF_HUB_OFFLINE="1", TOKENIZERS_PARALLELISM="false")
import numpy as np
import torch
import yaml
from PIL import Image
from safetensors import safe_open
from safetensors.torch import load_file,save_file

ROOT = Path(__file__).resolve().parents[3]
WORK = ROOT/".work/quest-v2/generative"
WEIGHTS = WORK/"model.fp16.safetensors"
OUTPUT = ROOT/"output/quest3/deepseek"
UPSTREAM = "f8db63096c8282cb27354314d896feba5ba6ff8a"
REVISION = "3a761b539b29fe4ff64714813aa9560fd66f5de0"
SHA = "d36f5881bcdc56726b73e517cd444c13c60732431622da7268145355c8d38e9c"
config=yaml.safe_load((WORK/"config.yaml").read_text())
start=time.monotonic()

# Avoid the optional texture/rasterizer imports and their CUDA dependencies.
for name in ["hy3dgen", "hy3dgen.shapegen", "hy3dgen.shapegen.models"]:
    pkg=types.ModuleType(name)
    pkg.__path__=[str(WORK/"upstream"/name.replace(".","/"))]
    sys.modules[name]=pkg
from hy3dgen.shapegen.preprocessors import MVImageProcessorV2
from hy3dgen.shapegen.models.denoisers import hunyuan3ddit as dit
from hy3dgen.shapegen.models.autoencoders import ShapeVAE
from hy3dgen.shapegen.models.autoencoders import attention_blocks, attention_processors

def progress(*args):
    print(f"{time.monotonic()-start:.1f}s", *args,flush=True)

def digest(path):
    with open(path,"rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()

def tiled_attention(q,k,v):
    # Exact softmax over all keys. Only split queries on hardware with limited memory.
    f=torch.nn.functional.scaled_dot_product_attention
    return torch.cat([f(x,k,v) for x in q.split(1024,dim=-2)],dim=-2)

def clear():
    gc.collect()
    torch.mps.synchronize()
    torch.mps.empty_cache()

def read_weights(model, name):
    stem=name+"."
    with safe_open(WEIGHTS,framework="pt",device="cpu") as src:
        params = {k[len(stem):]:src.get_tensor(k) for k in src.keys() if k.startswith(stem)}
    model.load_state_dict(params, strict=True,assign=True)
    progress(name, len(params), "tensors matched", sum(p.numel() for p in model.parameters()),"parameters")
    return model.eval().requires_grad_(False).to(device="mps",dtype=torch.float16)

def condition(views,out):
    from hy3dgen.shapegen.models.conditioner import SingleImageEncoder
    from transformers.modeling_utils import no_init_weights
    prep = MVImageProcessorV2(**config["image_processor"]["params"])
    frames = prep({v:Image.open(OUTPUT/"inputs"/(v+".png")) for v in views})
    # Also export the network input after normalization/recentering, for review.
    for name,im in zip(views,frames["image"][0]):
        pixels=((im.permute(1,2,0)+1)*127.5).round().byte().numpy()
        Image.fromarray(pixels).save(out/(name+".png"))
    with no_init_weights():
        model=SingleImageEncoder(**config["conditioner"]["params"])
    model=read_weights(model,"conditioner")
    parts=[]
    for view,pic,idx in zip(views,frames["image"].unbind(dim=1),frames["view_idxs"]):
        hidden=model(pic[:,None],view_idxs=[[idx]])["main"]
        if not torch.isfinite(hidden).all():raise ValueError("nonfinite DINO "+view)
        parts.append(hidden)
        progress("encoded",view,idx,list(hidden.shape),hidden.std().item())
    return torch.cat(parts,1)

def sample(conditioning,args):
    with torch.device("meta"):
        model=dit.Hunyuan3DDiT(**config["model"]["params"])
    model=read_weights(model,"model")
    blank=torch.zeros_like(conditioning)
    g=torch.Generator(device="cpu").manual_seed(args.seed)
    xs=torch.randn(1,3072,64,dtype=torch.float16,generator=g).to("mps")
    # Official FlowMatchEulerDiscreteScheduler with shift=1, sigma increases
    # from noise to data. The official trailing t=1 evaluation has zero step.
    times=np.linspace(0.,1.,args.steps,dtype=np.float32)
    for i,(a,b) in enumerate(zip(times,times[1:])):
        t=torch.tensor([float(a)],device="mps",dtype=xs.dtype)
        pos=model(xs,t,{"main":conditioning})
        neg=model(xs,t,{"main":blank})
        velocity=neg+args.scale*(pos-neg)
        xs=(xs.float()+float(b-a)*velocity.float()).half()
        if not torch.isfinite(xs).all(): raise ValueError(f"nonfinite DiT step {i}")
        progress("flow", i+1, "of",args.steps-1,"sigma",round(float(b),5),"std",xs.std().item(),
                 "Metal MiB",torch.mps.driver_allocated_memory()//1048576)
    return xs.cpu().contiguous()

def decode(latent,depth):
    # Use the exact decoder tensors. The release omits the training-only encoder.
    with torch.device("meta"):
        model=ShapeVAE(**config["vae"]["params"])
    del model.encoder,model.pre_kl
    model.fourier_embedder.frequencies=2.**torch.arange(8,dtype=torch.float32)
    model=read_weights(model,"vae")
    z=model(latent.to("mps")/model.scale_factor)
    progress("decoded latent",z.std().item())
    from scipy.ndimage import maximum_filter,minimum_filter
    from skimage.measure import marching_cubes
    import trimesh
    # Refine only near the learned isosurface. Skip empty space away from
    # sign changes. No smoothing, hole closing, components removed or additions.
    grid = None
    for n in depth:
        if grid is None:
            grid=np.zeros([n+1]*3,np.float32)
            indices=np.arange(grid.size)
        else:
            near=(maximum_filter(grid,3)>=0)&(minimum_filter(grid,3)<=0)
            grid=np.repeat(np.repeat(np.repeat(grid,2,axis=0),2,axis=1),2,axis=2)[:-1,:-1,:-1].copy()
            mask=np.repeat(np.repeat(np.repeat(near,2,axis=0),2,axis=1),2,axis=2)[:-1,:-1,:-1]
            mask[::2,::2,::2]=False
            indices=np.flatnonzero(mask)
            del mask
        progress("sampling field",n,len(indices))
        flat=grid.reshape(-1)
        for j in range(0,len(indices),4096):
            sub=indices[j:j+4096]
            pts=np.stack(np.unravel_index(sub,grid.shape),axis=-1).astype(np.float32)
            p=torch.from_numpy(pts*(2.02/n)-1.01).to("mps")[None]
            logits=model.geo_decoder(queries=p,latents=z).view(-1)
            flat[sub]=logits.float().cpu().numpy()
        assert np.isfinite(grid).all()
        progress(n,"logits",grid.min(),grid.max(),np.count_nonzero(grid>0))
    verts,faces,_,_=marching_cubes(grid,0,method="lewiner")
    return trimesh.Trimesh(verts*(2.02/n)-1.01,faces[:,::-1],process=False)

@torch.inference_mode()
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("name")
    parser.add_argument("--seed",type=int,default=371)
    parser.add_argument("--steps",type=int,default=40)
    parser.add_argument("--scale",type=float,default=5.)
    parser.add_argument("--pair",action="store_true")
    parser.add_argument("--grid",type=int,default=256,choices=[64,128,256,512])
    parser.add_argument("--unsliced",action="store_true")
    args=parser.parse_args()
    torch.set_num_threads(3)
    if not args.unsliced:
        dit.scaled_dot_product_attention=tiled_attention
        attention_blocks.scaled_dot_product_attention=tiled_attention
        attention_processors.scaled_dot_product_attention=tiled_attention
    out = OUTPUT/args.name
    out.mkdir(exist_ok=True)
    views=["front","back"] if args.pair else ["front","left","back"]
    latent=out/"samples.safetensors"
    record=out/"run.json"
    info=dict(model="tencent/Hunyuan3D-2mv/hunyuan3d-dit-v2-mv",weightsSha256=SHA,
              revision=REVISION,upstream=UPSTREAM,device="Apple Metal",pytorch=torch.__version__,
              inputs={k:digest(OUTPUT/"inputs"/(k+".png")) for k in views},seed=args.seed,
              steps=args.steps,cfg=args.scale,precision="fp16",sliced=not args.unsliced)
    progress(info)
    if latent.exists():
        prior=json.loads(record.read_text())
        assert all(prior.get(k)==v for k,v in info.items()) and digest(latent)==prior["latent"]
        info=prior
        lat=load_file(latent)["latent"]
    else:
        assert digest(WEIGHTS)==SHA
        cond=condition(views,out)
        clear()
        progress("begin denoising",list(cond.shape))
        lat=sample(cond,args)
        del cond
        save_file({"latent":lat},latent)
        info.update(latent=digest(latent),secondsToLatent=round(time.monotonic()-start,2))
        record.write_text(json.dumps(info,indent=2)+"\n")
    clear()
    t=time.monotonic()
    mesh=decode(lat,[i for i in (64,128,256,512) if i<=args.grid])
    raw=out/f"raw-{args.grid}.glb"
    mesh.export(raw)
    info.setdefault("outputs",{})[raw.name]=dict(sha256=digest(raw),verts=len(mesh.vertices),
         triangles=len(mesh.faces),bounds=mesh.bounds.tolist(),decodeSeconds=round(time.monotonic()-t,2))
    record.write_text(json.dumps(info,indent=2)+"\n")
    progress(info["outputs"][raw.name])

if __name__=="__main__":
    main()
