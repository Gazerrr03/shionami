"""Z8 garment deformation and material nodes. Input must be a fresh Z7 scene."""
from mathutils import Vector as V
import bpy as b, numpy as np
K=1.86
def shape():
    s=b.context.scene
    def bell(n):return np.exp(-n*n)
    def smooth(n):
        n=np.clip(n,0,1)
        return n*n*(3-2*n)
    for ob in s.objects:
        if ob.type!='MESH' or not any(c.name.startswith(('00 A','01  ','05  ','06  ','07  ','Z3 ·','Z6 · 01')) for c in ob.users_collection):continue
        if ob.name.startswith('Gauntlet') or ob.data.users!=1:continue
        mesh=ob.data
        m=np.array(ob.matrix_world,dtype=float)
        layers=[k.data for k in mesh.shape_keys.key_blocks] if mesh.shape_keys else [mesh.vertices]
        for layer in layers:
            pts=np.empty((len(layer),3),'f')
            layer.foreach_get('co',pts.ravel())
            pos=(pts@m[:3,:3].T+m[:3,3])*K
            x,y,h=pos.T
            if not len(x):continue
            ax=abs(x)
            core=1-smooth((ax-.133)/.049)
            waist=bell((h-1.192)/.095)*core
            chest=bell((h-1.394)/.075)*core
            delta=np.zeros_like(pos)
            delta[:,0]=x*(-.070*waist+.026*chest)
            delta[:,1]=-(y+.027)*(.071*waist+.05*bell((h-1.36)/.14)*core*(y>0)*smooth(y/.035))
            delta[:,1]-=.009*chest*smooth((-y-.024)/.059)*(.55+.45*bell((ax-.068)/.046))
            delta[:,2]=.019*bell((h-1.15)/.125)*core
            if ob.name.startswith(('A | Continuous','Trousers')):
                # Keep the knee landmarks and crotch intact.
                quad=bell((h-.798)/.118)*smooth((ax-.03)/.06)
                delta[:,1]-=.006*quad*smooth((-y-.03)/.046)
                delta[:,0]+=.004*quad*np.sign(x)*smooth((ax-.09)/.034)
                delta[:,1]+=.004*bell((h-.412)/.085)*smooth((y+.02)/.044)
            if ob.name.startswith(('A | Continuous','Jacket |')):
                # Pectoral volume tapers into a shallow central groove and the rib margin.
                front=smooth((-y-.042)/.042)*core
                delta[:,1]+=front*(.0048*bell(x/.014)*chest+.0045*bell((h-1.331-.16*ax)/.016))
                delta[:,1]-=.0042*front*bell((ax-.071)/.052)*bell((h-1.392)/.053)
            if ob.name.startswith('A | Continuous'):
                delta[:,1]-=.0048*front*bell((ax-.038)/.031)*sum(bell((h-row)/.030) for row in (1.294,1.228,1.164))
                delta[:,1]+=.0028*front*bell(x/.009)*bell((h-1.23)/.13)
            out=pts+delta@np.linalg.inv(m[:3,:3]).T/K
            if ob.name.startswith(('A | Continuous','Jacket | tailored')) and layer==layers[0]:
                print(ob.name,'max xyz mm',np.round(abs(delta).max(0)*1000,2),flush=True)
            layer.foreach_set('co',np.ascontiguousarray(out,dtype='f').ravel())
        mesh.update()

def cloth():
    s=b.context.scene
    # Fine twill plus a pointed lozenge/star woven in the original pattern.
    for label,weight in [('Z6 · Pearl damask',1),('Z3 · Pearl leather',.48),('B · Mist damask',.60),
                         ('Z4 · Twill / Frost',0),('A · Indigo waistcoat',.35),('Z1 · Mantle satin',.7)]:
        m=b.data.materials[label]
        nt=m.node_tree
        bs=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
        def node(name):return nt.nodes.new('ShaderNode'+name)
        def link(s,t):
            if hasattr(s,'is_output'):nt.links.new(s,t)
            else:t.default_value=s
        def math(op,a,c=0):
            n=node('Math');n.operation=op;link(a,n.inputs[0]);link(c,n.inputs[1]);return n.outputs[0]
        def mix(a,c,f,op='MIX'):
            n=node('MixRGB');n.blend_type=op
            for v,p in zip((f,a,c),n.inputs):link(v,p)
            return n.outputs[0]
        def add(a,c):return math('ADD',a,c)
        def mul(a,c):return math('MULTIPLY',a,c)
        def tri(v):return math('PINGPONG',v,1)
        ob=next(o for o in s.objects if o.type=='MESH' and o.active_material==m)
        coords=node('TexCoord')
        xyz=node('SeparateXYZ');link(coords.outputs['Generated'],xyz.inputs[0])
        dims=np.ptp(np.array([tuple(ob.matrix_world@V(p)) for p in ob.bound_box]),axis=0)*K
        x,y,h=[mul(pin,float(scale)) for pin,scale in zip(xyz.outputs,dims)]
        # Mirror the side panel direction along the centre front. Using a
        # single oblique projection stretches the check on the right panel.
        if label=='Z6 · Pearl damask':
            ax=math('ABSOLUTE',add(x,-float(dims[0])/2))
            u=add(ax,mul(y,.54))
            v=h
        else:
            u=add(x,mul(y,.18))
            v=add(h,mul(y,-.11))
        weave=tri(mul(add(u,mul(v,.54)),1220))
        base=bs.inputs['Base Color']
        col=base.links[0].from_socket if base.links else tuple(base.default_value)
        if label in ('Z6 · Pearl damask','Z1 · Mantle satin'):
            col=mix(col,(.815,.807,.967,1),.87,'MULTIPLY')
        if label=='A · Indigo waistcoat':
            col=mix(col,(.51,.49,.68,1),.84,'MULTIPLY')
        if not weight:
            col=mix(col,(.60,.65,.84,1),.68,'MULTIPLY')
        if weight:
            a,c=mul(u,71),mul(v,53)
            line=math('MAXIMUM',tri(add(a,c)),tri(math('SUBTRACT',a,c)))
            grid=math('GREATER_THAN',line,.946)
            p,q=tri(add(a,1)),tri(c)
            star=math('LESS_THAN',mul(add(p,.07),add(q,.07)),.043)
            motif=math('MAXIMUM',mul(grid,.53),star)
            col=mix(col,(.45,.39,.64,1),mul(motif,.72*weight),'MULTIPLY')
            bs.inputs['Roughness'].default_value=.27 if label in ('Z3 · Pearl leather','Z1 · Mantle satin') else .43
            bs.inputs['Sheen Weight'].default_value=.18
            bs.inputs['Coat Weight'].default_value=.07
        else:motif=0
        col=mix(col,(.84,.83,.91,1),mul(weave,.54),'MULTIPLY')
        link(col,base)
        bump=node('Bump')
        link(add(mul(weave,.28),motif),bump.inputs['Height'])
        bump.inputs['Distance'].default_value=.00016
        bump.inputs['Strength'].default_value=.34
        link(bump.outputs[0],bs.inputs['Normal'])
        for idx,n in enumerate([n for n in nt.nodes if n.name.startswith(('Math.','Mix (Legacy)','Bump','Texture Coordinate','Separate XYZ'))]):
            n.location=(-1660+(idx//6)*238,800-(idx%6)*230)
    for name,color in [('Z3 · Pale gold',(.84,.50,.20,1)),('Z3 · Polished chamfer',(1,.79,.48,1)),('Z3 · Rose bronze',(.43,.205,.135,1))]:
        n=b.data.materials[name].node_tree.nodes.get('Principled BSDF')
        n.inputs['Base Color'].default_value=color;n.inputs['Roughness'].default_value=.245;n.inputs['Metallic'].default_value=.68
