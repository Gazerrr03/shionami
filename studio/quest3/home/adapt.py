"""Retain Kagurazaka's source shells, including its three real spiral flights.
Geometry is read in the architect's frame (positive Y goes inland). The island
offset is applied once. Decorations and furniture keep their metric size.
"""
from math import atan2, hypot, pi, tau, cos, sin
from pathlib import Path
import json
from mesh import V,mesh,section,parts,OAK,WALNUT,TEXTILE,LIT,CERAMIC,IRON,PAPER,LEAF
from survey import shells

PLAN=json.loads(Path("src/game/layout.json").read_text())["kagurazaka"]
DX,FRONT=PLAN["origin"]
WX,WY=PLAN["clearance"]
L=PLAN["levels"][1]
REV=3.2-L
# Pigments are in display space. The house shader applies the same light to
# these flat colours, the existing turntable, and the cup held by the actor.
PAINT = {
 "Glass":("9bb5bd",CERAMIC),"BlueGrey":("8597ae",IRON),"Coral":("e18067",TEXTILE),
 "Leaf":("568147",LEAF),"LeafDeep":("37583a",LEAF),
 "Ash":("ceaa83",OAK),"Bark":("73554b",WALNUT),"Brass":("daa566",IRON),
 "Chalk":("e6dfcf",PAPER),"Chrome":("acc0c5",IRON),"Clay":("b66b53",CERAMIC),
 "Concrete":("a5a5a3",0),"Cream":("fff2da",TEXTILE),"Floor":("d4b187",OAK),
 "Glow":("ffe3a4",LIT),"Graphite":("484150",IRON),"Hinoki":("e0ae7b",OAK),
 "Indigo":("3c5472",CERAMIC),"Ink":("272839",IRON),"Ivory":("eee7dc",PAPER),
 "LeafLight":("84aa66",LEAF),"Linen":("e3dfd4",TEXTILE),"Moss":("436951",LEAF),
 "Night":("222435",IRON),"Oak":("b57b51",WALNUT),"Ocher":("ec9b43",0),
 "Paper":("f8efd7",PAPER),"Porcelain":("e3ecea",CERAMIC),"Print":("83a8a9",PAPER),
 "Rug":("b8c2ac",TEXTILE),"Sage":("90ac99",TEXTILE),"Seam":("c7c4b7",0),
 "Slate":("6f7887",0),"Steel":("474653",IRON),"Teal":("408084",CERAMIC),
 "Walnut":("885745",WALNUT),"Water":("81b2bd",3)
}
# The shell envelope grows *only outside* the spindle and the sill. No extra
# width is taken out of the steps themselves or a door, bed or counter.
def clamp(t):return min(1.,max(0.,t))

def place(key,i,box,material,p):
 x,y,z=p
 if key=="Black":
  if material in ("Ink","Graphite") and x>.08:
   d=y-4.19
   if abs(d)>.19:y+=(1 if d>0 else -1)*.083*clamp((x-.08)/.29)*clamp((.79-abs(d))/.4)
  if material=="Walnut":
   # Close the 0.005 rad plunge gap between neighbouring nosings. This
   # costs no extra triangles and prevents single rays slipping through.
   angle=atan2(y-4.19,x+.49)%tau
   start=16*pi/180
   pitch=(tau-2*start)/(18 if i<=44 else 15)
   phase=(angle-start)/pitch
   if abs((round(phase)-phase)*pitch-.005)<.0005:
    r=hypot(y-4.19,x+.49)
    x=-.49+r*cos(angle+.0051);y=4.19+r*sin(angle+.0051)
  if 1<=i<=45:
   # The first run has 18 stock treads. Lower the handrail in parallel
   # with the nosings instead of shortening its 0.9 m safety height.
   if material=="Walnut":
    z-=box[2][1]/3.2*REV
   else:
    z-=clamp((z-(.887 if material=="Graphite" else (.702 if z>box[2][0]+.43 else -.163)))/3.2)*REV
  elif i==0 or z>2: z-=REV
 elif key in ["Landing","Continuous","Half","Wet","Suspended"]:
  z-=REV
  if key!="Landing":
   x+=WX*clamp((x-.565)/.92)
   y+=WY*clamp((y-5.35)/.85)
 elif key in ["Twin","Long","Roof","Folded","Front","Grade"]:
  if key=="Grade" and i==0:y=max(y,0.)
  x+=WX*clamp((x-.565)/.91)
  y+=WY*clamp((y-5.36)/.94)
  if key=="Roof" and 26<=i<=34 and p[0]<.2:
   # Preserve the 1.24m splashback window directly over the relocated sink.
   if i!=26 and i!=27 and p[0]>-1.63:x=p[0]+WX
  # Open the wall into the new music room without touching the tall void above.
  if key in ("Twin","Long") and x<0:
   if box[2][1]<5.4:return None
   z=max(z,5.4)
  if key=="Front":
   if i==54:return None # convert the blind lower window panel to a real opening
   if i<54 and z<5.4:z=5.4
  if z>2.75:z-=REV
 elif key=="Garden":
  if x>1.59:x+=WX
  elif i in (1,2,3) and x>.6:x+=.42
  if i==7:x+=.469;y+=.005
  if z>2.64:z-=REV
 elif key=="Dining":
  if 10<=i<=16:
   if i>10:return None # replace square faux cushions with sewn upholstery
   x+=.989
   y+=.157
  else:
   x+=PLAN["table"][0]-DX+.01
   y+=FRONT-PLAN["table"][1]-1.03
   if 22<=i<=26:
    x-=.294;y-=.137
    if i==26:z+=.062
   elif 27<=i<=37:x-=.061;y-=.155;z+=.001
   elif i==38:x-=.127;y-=.055;z+=.017
  z-=REV
 elif key=="Media":
  if i<4:return None # the television blocked the passing lane at the landing
  if i<8:x+=.018;y+=.11
  elif i<55:x+=WX
  elif i<102:x+=.07
  else:return None
  z-=REV
 elif key=="Reading":
  # The two proxy book stacks in the sample intersected one another
  # and sat through the new window jamb. Re-shelve them on the side wall.
  if i<7:return None
  along=(x+(.81 if i>=13 else .98))*.728+(.676 if i>=13 else .349)
  x,y=4.606-y,along
  z=5.888+(z-3.70)*.83
  return V((x,y,z))
 elif key in ("L","Cookware"):
  x+=WX;y+=WY;z-=REV
 elif key in ("Writing","The"):
  x+=WX;y+=WY
 elif key in ("Futon","Soft","Washer","Porcelain","Dressing","Hinoki"):
  if key in ("Futon","Soft"):
   x+=WX if box[0][1]>.35 else 0
   y+=WY if box[1][0]>4.25 else 0
  else:
   if box[0][1]>.1:x+=WX
   if box[1][0]>5.2:y+=WY
  z-=REV
 elif key=="Sky":
  # Do not import the sample's hedges, street pots or curb.
  if box[2][0]<3.19:return None
  z-=REV
  # Every leaf and stem in a pot moves by the same amount. Moving
  # individual corners would stretch a leaf across the window opening.
  if i<385:x+=WX*(i//77)/4
  else:x+=WX*(.06+.276*((i-385)//45))
 else:
  if x>1.3:x+=WX
  if z>2.72:z-=REV
 return V((x+DX,y-FRONT,z))


def adapt(scene):
 report={}
 uv={}
 angles=[[],[],[]]
 for ob in scene.objects:
  if ob.type!="MESH" or ob.name.startswith("COL_") or ob.users_collection[0].name=="Street_Context":continue
  key=ob.name.split("_")[0]
  name="KG | "+ob.name
  group=section(name,"KG  /  "+ob.users_collection[0].name)
  survey_uv=[]
  me=ob.data
  for i,(polys,indices,coords,box,mat) in enumerate(shells(ob)):
   points=[place(key,i,box,mat,p) for p in coords]
   if None in points:continue
   if key=="Black" and mat=="Walnut":
    flight=0 if i<=44 else 1 if i<=81 else 2
    angles[flight].append(round(max(v.z for v in points),5))
    assert all(abs(hypot(v.x-1.41,v.y-.73)-1.015)<1e-4 for v in points if hypot(v.x-1.41,v.y-.73)>.9)
   local={v:j for j,v in enumerate(indices)}
   faces=[[local[j] for j in f.vertices] for f in polys]
   color,code=PAINT[mat]
   if key=="Black" and mat=="Walnut":color,code="af734d",OAK
   if mat=="Floor":color,code="d8b58c",OAK
   if key=="Front" and i<54 and box[2][1]<=5.4:continue
   mesh(points,faces,color,code)
   if me.uv_layers.active:survey_uv.extend(tuple(me.uv_layers.active.data[k].uv) for f in polys for k in f.loop_indices)
  if not group.verts:
   del parts[name]
   continue
  uv[name]=survey_uv
  report[ob.name]={"faces":len(group.faces),"sourceFaces":len(me.polygons)}
 for j,flight in enumerate(angles):
  count=PLAN["shaft"]["treads"][j]
  a,b=PLAN["levels"][j:j+2]
  assert len(flight)==count and all(abs(h-a-(i+1)*(b-a)/count)<.00003 for i,h in enumerate(flight))
 Path("output/quest3/home/remap.json").write_text(json.dumps({"objects":report,"treads":angles,"plan":PLAN},indent=2))
 return uv


def keep_source_uv(uv):
 # Store the source UV set in Blender. Only the calibrated game material
 # channel goes to the headset.
 for name,coords in uv.items():
  if not coords:continue
  me=parts[name].obj.data
  assert len(coords)==len(me.loops)
  uvset=me.uv_layers.new(name="Kagurazaka (source)")
  uvset.data.foreach_set("uv",[value for pair in coords for value in pair])
  me.uv_layers.active_index=0
  parts[name].obj["source"]=name.split(" | ")[1]

