from pathlib import Path
import numpy as np, json
from PIL import Image
from scipy.ndimage import label, binary_fill_holes
keys="report,rimA,rimB,rimC,rimD,front,quarter,check,sixty,left,reverse120,away,back,minus45,other,top,undertilt,nearBack,pastBack,backHigh,backLow,elbow,elbowUp,elbowDown,lookside,underArm,lowSide,lowRear,lowDeep,drift,farTurn".split(",")
def image(tag,mode,k):
    return np.asarray(Image.open(f"qa/{tag}-{mode}-{k}.png").convert("RGBA"))
def voids(tag,k):
    solid=image(tag,'solo',k)[:,:,3]>=128
    hole=binary_fill_holes(solid)&~solid
    # Only the lower panel. Detached ribbons at the shoulder may form legitimate loops.
    hole[:2*(259-120),:]=False
    a,n=label(hole)
    return solid,hole,sorted(np.bincount(a.ravel())[1:].tolist(),reverse=True)
report={}
for k in keys:
    old,mask,gaps=voids('Z',k)
    new,h,small=voids('Z1',k)
    vis=image('Z1','id',k)
    observed=(vis[:,:,0]>127)&(vis[:,:,3]>=128)
    stat=dict(openZ=int(mask.sum()),openZ1=int(h.sum()),largestZ=(gaps or [0])[0],largestZ1=(small or [0])[0],newFabricOverOldGap=int((mask&new).sum()),visibleOverOldGap=int((mask&observed).sum()))
    # Keep the conservative four-neighbour raw counts above. A diagonal edge
    # can leave subpixels connected to the exterior only across corners.
    for tag,solid in [('Z',old),('Z1',new)]:
        pockets=binary_fill_holes(solid,structure=np.ones((3,3),bool))&~solid
        pockets[:2*(259-120),:]=False
        stat['enclosed'+tag]=int(pockets.sum())
        # Independently render the principal shell, excluding clasps, stitches
        # and the suspended tapes. Check the whole crop, including the top.
        cloth=image(tag,'panel',k)[:,:,3]>=128
        islands=binary_fill_holes(cloth)&~cloth
        surface=image(tag,'panel',k)[:,:,3]>0
        stat['transparent'+tag]=int((binary_fill_holes(surface)&~surface).sum())
        stat['diagonal'+tag]=int((binary_fill_holes(cloth,structure=np.ones((3,3),bool))&~cloth).sum())
        stat['sheet'+tag]=int(islands.sum())
        stat['uncovered'+tag]=int(((image(tag,'panel',k)[:,:,3]==0)&islands).sum())
    if Path(f'qa/Z1-without-{k}.png').exists():
        stat['hiddenChanged']=int(np.any(image("Z1","without",k)!=image("Z","without",k),axis=2).sum())
        stat['hiddenAlphaChanged']=int((image('Z1','without',k)[:,:,3]!=image('Z','without',k)[:,:,3]).sum())
        if stat['hiddenChanged'] and Path(f'qa/hiZ1-without-{k}.png').exists() and Path(f'qa/hiZ-without-{k}.png').exists():
            stat['hiddenRecheck3x']=int(np.any(image("hiZ1","without",k)!=image("hiZ","without",k),axis=2).sum())
    # At the silhouette a single partially covered pixel may only connect
    # diagonally. Keep the raw counts and re-check the same view at 3x and 4x.
    for tag in ['hiZ1','finer']:
        if Path(f'qa/{tag}-panel-{k}.png').exists():
            a=image(tag,'panel',k)[:,:,3]
            full=a>=128
            stat[tag+'Sheet']=int((binary_fill_holes(full)&~full).sum())
            stat[tag+'Clear']=int((binary_fill_holes(a>0,structure=np.ones((3,3),bool))&(a==0)).sum())
    print(k,*list(stat.values()))
    report[k]=stat
Path('review/voids.json').write_text(json.dumps(report,indent=2))



