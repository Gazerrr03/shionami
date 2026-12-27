"""Arc-length surveyed west promontory. Positive offsets are towards the sea."""
from functools import lru_cache
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree
from plan import *


class Headland:
    def __init__(self):
        self.endpoints=[local(-413,V[i]+(1.456 if not i else 0),-9.171,0,Z[i]) for i in (0,7)]
        a,b=self.endpoints
        controls=np.array([(a[0]-6.31,a[1]-.733,a[2]),(-447,-6.4,2.735),(-467,-17.314,3.744),
                  (-481,-45,5.62),(-496,-87,9.161),(-531,-102,12.424),(-572,-88,15.727),
                  (-600,-56,18.642),(-595,-11,22.974),(-613,25,26.108),(-601,68,30.672),
                  (-608,111,34.714),(-584,158,40.128),(-583,200,42.371),(-559,232,41.832),
                  (-506,246,38.264),(-481,281,34.061),(-454,310,30.733),(b[0]-6.31,b[1]-.58,b[2])])
        tt=np.r_[0,np.cumsum(np.linalg.norm(np.diff(controls[:,:2],axis=0),axis=1))]
        self.curve=CubicSpline(tt,controls,bc_type='natural')
        fine=np.linspace(0,tt[-1],3209)
        dense=self.curve(fine)
        self.length=np.r_[0,np.cumsum(np.linalg.norm(np.diff(dense[:,:2],axis=0),axis=1))]
        self.L=float(self.length[-1])
        self.tt=fine
        self.xyz=dense
        self.tree=cKDTree(dense[:,:2])
        tangents=self.curve(fine,1)
        self.side=np.stack((-tangents[:,1],tangents[:,0]),axis=1)
        self.side/=np.linalg.norm(self.side,axis=1)[:,None]
        self.yaw=np.arctan2(tangents[:,1],tangents[:,0])
        self.sites=[]
        self._parcels()

    def at(self,s):
        v=float(np.interp(s,self.length,self.tt))
        return self.curve(v),self.curve(v,1)

    def pos(self,s,d=0.,h=0.):
        (x,y,z),(tx,ty,_)=self.at(s)
        D=hypot(tx,ty)
        return (float(x-d*ty/D),float(y+d*tx/D),float(z+h))

    def angle(self,s):
        tx,ty,_=self.at(s)[1]
        return atan2(ty,tx)

    def interpolate(self,points):
        # Cache linear slopes per ten centimetres of road; project the outer
        # land grid in bulk. The bay and cliff are derived from the same survey.
        lengths,idx=self.tree.query(points)
        side=np.sum((points-self.xyz[idx,:2])*self.side[idx],axis=1)
        return self.xyz[idx,2],side,lengths,self.length[idx]

    def _parcels(self):
        # Purpose-built shops and clubrooms leave long gaps for framed ocean views.
        # Houses opening on a horizontal pad still meet the graded street exactly
        # on the axis of the threshold. Kiosks, inns and workshops serve visitors.
        programmes=[
          (34,-1,'bike','岬レンタサイクル',3),(66,-1,'diner','波止場食堂',19),
          (88,-1,'fruit','みかん日和',5),(120,-1,'fish','つばめ水産',1),
          (154,-1,'cafe','喫茶 潮騒',27),(176,-1,'hotel','浜辺の宿 つき',14),
          (222,-1,'pottery','西浦窯',35),(247,-1,'bento','みさき弁当',26),
          (293,-1,'tea','茶房 海月',9),(316,-1,'wind','風鈴舎　凪',3),
          (342,-1,'book','坂の文庫',6),(363,-1,'candy','こよみ堂',11),
          (420,-1,'camera','空と光の写真館',18),(444,-1,'bakery','朝風パン',23),
          (472,-1,'post','西岬分室',5),(514,-1,'soba','山の蕎麦処',27),
          (542,-1,'ice','みかん氷',17),(573,-1,'hotel','御宿 夕映',15),
          (52,1,'repair','帆布工房',6),(111,1,'surf','岬マリン',0),
          (197,1,'hardware','釣り具 岬',2),(275,1,'studio','海の絵画室',0),
          (357,1,'record','レコード波',6),(385,1,'cafe','喫茶 星雲',0),
          (457,1,'tea','岬の茶屋',11),(492,1,'music','つき音楽堂',26),
          (565,1,'ice','みぞれ',6)]
        road=LineString(self.xyz[::4,:2])
        reserved=[]
        for s,d,job,title,k in programmes:
            if s>self.L-23:continue
            turn=self.angle(s)+(pi if d<0 else 0.)
            r=rng('promontory',s,d)
            width=r.uniform(8.29,10.215)
            depth=r.uniform(7.831,9.978)
            lower=3.629 if d==1 else 0.
            offset=5.137 if d==1 else 2.471
            p=self.pos(s,(4.106+offset+depth/2)*d,-lower)
            lot=Lot('west-%03d'%s,0,-430,d,p,turn,width,depth,offset,job,title,'風間',k,job)
            pad=lot.poly.buffer(1.046,join_style=2)
            if any(pad.intersects(old) for old in reserved) or road.distance(pad)<4.027:continue
            reserved.append(pad)
            self.sites.append((lot,s,d,lower))


@lru_cache(maxsize=1)
def cape():
    return Headland()


def promontory_regrade(grid,uu,vv):
    # Preserve every vertex on the seam of the original town. Blend inland into
    # the terraced hillside, dropping to bedrock seawards to open up the vista.
    c=cape()
    verts=np.asarray(grid)
    points=verts[:,:,:2].reshape(-1,2)
    h,side,distance,along=c.interpolate(points)
    x,y=points.T
    z=verts[:,:,2].reshape(-1)
    u=np.repeat(uu,len(vv))
    near=np.clip((-u-417.)/35.,0.,1.)
    detail=(np.sin(x*.087+y*.147)*1.47+np.sin(x*.172-y*.44)*.814+np.cos(y*.289+x*.157)*1.269)
    plateau=h-1.471-.037*distance
    inland=plateau+np.clip((distance-19.)/26.,0.,1.)*(6.166+detail*1.672)
    inland=inland+np.clip((distance-30.)/80.,0.,1.)*((z-inland)*.64+2.061)
    coast=plateau-np.maximum(distance-4.,0)*.708+detail*np.clip((distance-14.)/21.,0.,1.)
    desired=np.where(side>0,coast,inland)
    desired=np.where((y< -147)|(x< -698),np.minimum(desired,-8.),desired)
    near*=np.clip((462-y)/105.,0.,1.)
    for q in (0,3,5,7,9):
        ref=V[q]+(1.456 if q==0 else 0)
        center=local(-413,ref,-9.171,0,0)
        d=np.linalg.norm(points-np.array(center[:2]),axis=1)
        desired=np.where(d<13.9,np.minimum(desired,Z[q]-.316),desired)
    # In the cove close to the harbour no vertical wall can emerge behind the piers.
    near*=np.where((near<1)&(distance>19)&(y< -13),np.clip((-x-421.9)/38,0,1),1)
    z1=(1-near)*z+near*desired
    verts[:,:,2]=z1.reshape(verts.shape[:2])
    return verts.tolist()
