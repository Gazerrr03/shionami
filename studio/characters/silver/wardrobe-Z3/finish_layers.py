"""Dress hardware and separate seam groups, always in the dress collection."""
# Finish the base of the hanging cord instead of leaving a bare, cut end.
anchor='Jacket | side panel.L';unit='badge'
p=[48.,-62.,315.]
bead('Cord finial',gold,p,[1.7,1.47,2.25])
bead('Finial highlight',gleam,np.array(p)+[-.3,-1.15,-.46],[.81,.59,.95])
# The horizontal cord seats over all four slightly proud brooch settings.
for x,d,t in [(57.,-52.,232.),(65.,-43.4,252.),(70.,-32.,275.),(54.,-57.,251.)]:
    z=min(deepAt([anchor,core],x+xx,t+tt,d+9.)for xx,tt in [(0,0),(-1.6,0),(1.6,0),(0,1.6),(0,-1.6)])
    if z>d+3.1:
        line('Hidden backing',ink,[[x,d+1.1,t],[x,z-1.34,t]],1.3,10)
flush()
# Tiny elliptical metal eyelets enclose the original cuff ornaments.
for side in (-1,1):
    unit='cuffs'
    anchor='Cuff | rolled silk'+signames(side)
    for s in (-1,1):
        x=side*107+s*17;z=358.4
        a=np.linspace(0,tau,40,endpoint=False)
        def eye(x,z,h):
            return [x,deepAt(anchor,x,z,-7)-h,z]
        q=np.array([eye(x+2.03*sin(u),z-4.2*cos(u),.68)for u in a])
        line('Cuff shell',slate,q,.4,8,True)
        bead('Seed pearl',gold,np.array(eye(x,z,1.03)),[.99,1.22,2.04])
        line('Eyelet flash',frost,q[1:14]+[0,-.33,0],.19,7)
    flush()
# Name the layers for Blender independently of their on/off switches in the viewer.
unit_names={'panel':'01  前衣片','lapel':'02  翻领与蓝里襟','epaulet':'03  肩章','cravat':'04  领巾','badge':'05  胸前徽饰','belt':'06  宽腰带','harness':'07  斜带与吊带','metal':'08  珐琅与扣件','tassels':'09  红穗','chain':'10  腰链与吊坠','cuffs':'11  袖饰','locks':'12  贴肩发束'}
groups={}
for o in list(meshes()):
    u=o.get('unit')
    if u not in unit_names:continue
    previous=o.users_collection[0]
    key=(previous,u)
    if key not in groups:
        groups[key]=bpy.data.collections.new('Z3 · '+unit_names[u])
        previous.children.link(groups[key])
    groups[key].objects.link(o)
    previous.objects.unlink(o)
clearcache()
