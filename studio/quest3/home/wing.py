"""Shared seat and threshold, dimensioned around the original island deck.
The existing MIDI desk, kitchen cabinetry and veranda remain real metre props.
"""
from math import pi,cos,sin,tau
from mesh import OAK,WALNUT,TEXTILE,PAPER,IRON,LIT,CERAMIC,box,beam,section,cyl,at,rr,tint,pillow,grid,profile,arc,tube,stroke
from props import books,greenery,art,stack,vase,mug,cabinet,chair,BLUE,CREAM,MINT,RED
from house import wall,sash,TIMBER,BRASS,FRAME
from adapt import PLAN,L

REED="775043"
ASH="e7c59d"
GESSO="f1e7d6"
SHOJI="e9e4d9"
RIM="5e5148"
SILL="aa7850"
K="KG  /  Sea room"


def studio():
 section("KG | Lower atelier",K)
 box(-2.226,.022,-.095,4.97,6.89,.19,"af9988",0,.42)
 for i in range(34):
  box(-2.222,-3.365+i*.201,.007,4.866,.199,.012,tint("c79d78",rr(.84,1.03)),OAK)
 with at(-4.556,0,0,pi/2):
  openings=[(-1.42,1.52,1.532,2.368)]
  wall(6.91,2.78,openings,.12,SHOJI)
  sash(*openings[0],3,small=True)
 with at(-2.25,3.388,0,pi):
  wall(4.62,2.78,[],.12,SHOJI)
 with at(-2.264,-3.38,0):
  openings=[(-1.874,1.817,.551,2.542)]
  wall(4.67,2.78,openings,.14,GESSO)
  sash(*openings[0],4)
 for i in range(8):
  x=-4.346+i*.53
  box(x,-3.51,.251,.525,.086,.46,tint("91654b",rr(.88,1.08)),WALNUT)
  box(x,-3.557,.251,.032,.043,.461,REED,WALNUT)
 # Close the left side of the genkan while leaving a full opening on the studio side.
 box(.203,-.994,1.373,.126,4.723,2.746,GESSO,PAPER)
 box(.203,3.156,1.385,.126,.50,2.77,GESSO,PAPER)
 box(.203,2.148,2.552,.153,1.632,.484,TIMBER,OAK)
 for y in [1.378,2.891]:box(.203,y,1.18,.165,.092,2.36,REED,WALNUT)
 # Exterior seam, dark wood around the covered entrance.
 for x in [.21,1.518,4.4]: box(x,-3.375,1.404,.096,.105,2.808,REED,WALNUT)
 box(.848,-3.334,1.376,1.25,.078,2.752,"75503e",WALNUT)
 for i in range(17):box(.25+.073*i,-3.395,1.353,.036,.052,2.632,"b78759",WALNUT)
 box(1.524,-3.43,1.44,.222,.076,.108,FRAME,IRON)
 for i in range(4):box(1.477+i*.032,-3.472,1.44,.014,.006,.043,CREAM)
 box(.88,-3.514,2.262,.39,.114,.082,FRAME,IRON)
 box(.88,-3.516,2.169,.344,.094,.108,"ffca83",LIT)
 box(.88,-3.516,2.108,.388,.112,.024,FRAME,IRON)
 import daily
 with at(.094,.52,.002):daily.slippers()
 # A shared workbench in the extension. Keyboard stays at the old coordinate.
 for k in range(3):
  cabinet(-3.493+k*1.064,3.022,.008,1.034,.495,.838,3,"ae754c")
  for i in range(2):
   books(-3.814+k*1.064+(.38 if i else 0),3.031,.847,5)
 for z in [1.336,1.86,2.38]:
  box(-2.441,3.066,z,3.244,.413,.039,SILL,OAK)
  for k in range(6):
   if k%3==1:stack(-3.792+k*.517,3.03,z+.021,k%4+2)
   else:books(-3.965+k*.52,3.107,z+.023,7)
 with at(-.056,-2.288,0,-pi/2):
  cabinet(0,0,0,1.63,.397,.66,3)
  art(4,-.26,.06,1.07,.481,framed=True)
  greenery(.335,0,.662,.596,MINT)
 for y in [-1.83,.326,2.04]:
  box(-2.216,y,2.702,4.92,.11,.146,TIMBER,OAK)
  box(-2.168,y,2.603,1.787,.06,.022,"ffe2ac",LIT)


def shell():
 section("KG | Sea room floor",K)
 # The old slab ends exactly at the lip of the new cutout. Neither a
 # hidden walkable floor under the stairs nor a second floor over its hole.
 box(-2.186,-.695,L-.089,4.894,5.53,.137,"eee2d2",PAPER,.37)
 box(-.552,2.769,L-.089,1.626,1.385,.137,"f7ebd8",PAPER)
 for j in range(36):
  y=-3.372+j*.1536
  cut=(-4.591+1.094+(j%4)*.673)
  for a,b in [(-4.591,cut),(cut,.262)]:
   box((a+b)/2,y,L-.013,b-a-.003,.152,.026,tint("d4af85",rr(.93,1.07)),OAK)
 for j in range(9):box(-.551,2.15+j*.1536,L-.013,1.625,.152,.026,tint("d5b28a",rr(.942,1.08)),OAK)
 box(-2.993,2.763,L-.022,3.323,1.395,.068,"635658",IRON)
 # The music corner is a single-height room. The original two-storey
 # dining void remains open to the slatted gallery above it.
 box(-2.233,-.624,5.777,4.988,5.73,.13,GESSO,PAPER,.442)
 box(-.59,2.805,5.777,1.64,1.288,.13,SHOJI,PAPER)
 box(-2.259,-.662,5.895,5.218,5.989,.13,"53616a",IRON)
 box(-.614,2.835,5.892,1.877,1.41,.126,"53616a",IRON)
 for i in range(21):box(-4.801+i*.249,-.63,5.98,.026,5.86,.048,FRAME,IRON)
 for z in [L-.092,5.776]:
  box(-2.181,-3.51,z,5.145,.188,.166,REED,OAK)
  box(-4.626,-.653,z,.16,5.824,.182,REED,OAK)
 with at(-4.563,-.627,L,pi/2):
  opening=(-2.211,-.752,1.249,2.403)
  wall(5.649,2.808,[opening],.14,GESSO)
  sash(*opening,2,small=True)
 with at(-2.973,1.943,L,pi):
  wall(3.177,2.812,[],.144,GESSO)
 with at(-1.333,2.664,L,pi/2):wall(1.459,2.81,[],.12,GESSO)
 with at(-.571,3.348,L,pi):wall(1.493,2.808,[],.129,GESSO)
 with at(-2.177,-3.395,L):
  wall(4.85,2.794,[(-2.049,1.937,.006,2.492)],.13,GESSO)
  sash(-2.049,1.937,.009,2.492,3,(1,))
  box(.002,-.057,.002,3.88,.231,.008,REED)
  box(.274,.064,2.575,4.89,.173,.087,"eddcc5",OAK)
 # Shallow slats near the lintel pick up alternating sun and bounce.
 for x in [-4.474,.183]:
  for y in [-3.343,1.856]:
   box(x,y,L+1.384,.114,.123,2.869,REED,WALNUT)
 for y in [-3.317,-.64,1.85]:
  box(-2.147,y,5.588,4.79,.122,.25,"a87451",OAK)
 for k in range(11):box(-4.394+.424*k,-.69,5.654,.075,5.488,.115,"c29871",OAK)
 box(.197,.17,5.44,.21,6.943,.567,GESSO,PAPER)
 box(.23,.177,5.152,.145,6.738,.072,REED,OAK)
 box(.184,3.354,3.96,.166,.119,2.307,REED,WALNUT)
 # Fill the splice at the shared lintel, not the old window itself.
 section("KG | Ocean window box",K)
 with at(2.304,-3.348,L):
  for z in [-.076,.154,1.98]:
   box(0,0,z,4.184,.185,.104,FRAME,IRON)
  for x in [-2.093,-.514,.85,2.086]:
   box(x,0,1.03,.052,.187,2.033,FRAME,IRON)
   box(x,.102,1.04,.021,.019,1.96,"c49b79",OAK)
  box(0,.011,.056,4.16,.163,.174,"8e5f49",OAK)
  box(-1.292,-.026,2.163,1.594,.172,.348,"f1ebe3",PAPER)
  box(.771,-.121,1.913,2.697,.444,.051,"ab7752",OAK)
  box(.77,-.329,1.956,2.763,.039,.093,FRAME,IRON)
  for x in [-.554,2.097]:
   for n in range(4):box(x,-.259+.102*n,1.052,.042,.033,1.887,"5d6571",IRON)
  for n in range(7):
   box(-2.021+n*.069,.063,1.09,.03,.041,1.765,"916446",WALNUT)
 # Original hanging chime just outside the open sash.
 tube((-.865,-3.788,5.494),(-.865,-3.584,5.717),.009,FRAME,n=6)


def kitchen():
 section("KG | Kitchen passage",K)
 # Fill the counter to the left of the original unscaled L. Leave room between
 # this end and the stair for someone to move behind the person at the stove.
 for i,c in enumerate(["966346","a97654"]):
  cabinet(-.639+i*1.15,3.073,L,1.145,.56,.831,3,c)
 box(-.066,3.072,L+.854,2.311,.625,.065,"dfd6c8",CERAMIC)
 for x in [-1.084,-.502,.074,.652]:
  box(x,3.212,L+1.788,.536,.246,.552,tint("c69362",rr(.94,1.07)),WALNUT)
  box(x,3.071,L+1.564,.132,.027,.017,BRASS,IRON)
 box(-.197,3.111,L+1.488,2.274,.131,.026,"ffdf9c",LIT)
 for j in range(4):
  for i in range(14):box(-1.131+i*.161,3.258,L+.971+.139*j,.156,.025,.131,tint("9eb2a3",rr(.91,1.071)),CERAMIC)
 stack(-.354,3.0,L+.889,4)
 mug(.133,2.894,L+.887,BLUE)
 vase(.581,3.044,L+.889,"bc624d")
 greenery(-1,3.048,L+.889,.474,CREAM)
 # Salt, miso, coffee. Each group keeps a clean silhouette at sitting distance.
 for i,col in enumerate(["e2c189","cd7647","5e8a94"]):
  x=.82+i*.114
  cyl(x,3.047,L+.995,.047,.216,col,CERAMIC,n=12)
  cyl(x,3.047,L+1.11,.052,.018,REED,WALNUT,n=12)
  box(x,2.999,L+1.014,.051,.008,.036,CREAM)
 # Bamboo chair backs by the dining table.
 for x in [2.302,3.102]:
  z=L+.422
  for s in [-1,1]:beam((x+s*.13,-1.29,z),(x+s*.154,-1.224,z+.426),.026,SILL,OAK)
  for k in range(2):box(x,-1.225,z+.396-.068*k,.336,.043,.057,"c4946c",OAK)
 x=PLAN['table'][0]
 for i in range(2):
  with at(x+(.51 if i else -.411),-1.886,L+.749,yaw=.13*i-.07):
   box(0,0,0,.328,.217,.004,"94a998" if i else "b87565",TEXTILE)
   cyl(0,0,.011,.09,.016,CREAM,CERAMIC,n=18,r2=.107)
   for j in range(2):box(.125+.012*j,0,.009,.006,.187,.007,REED,OAK)
 # Handrail above the opposite side ends short of the sliding door.
 for y in [-3.382,3.341]:
  box(.353,y,5.163,.14,.153,.146,REED,OAK)
 # Back the open laundry slats in the walking lane, preserving the
 # original edge gap where the upper floor overlooks the stairs.
 box(3.398,.894,7.328,1.826,3.636,.019,"7c5643",OAK)
 section("KG | Futon whale",K)
 import mementos
 with at(3.702,2.002,5.735,-.293,pitch=.17,roll=-.11):mementos.plush()


def build():
 studio()
 shell()
 kitchen()

