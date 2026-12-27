"""A compact fire brigade carrier for the lanes in the eastern harbour.
The garage can change size with the lot. The vehicle is built in metres.
"""
from service_frame import *
from transit import loft

CHERRY='d52a22'
CARMINE='a41e23'
BEACON=('ff3429',LIGHT)
GLINT='f9eee6'
CHROME='ccd2d2'
RUBBER='242534'
HUB='4c505b'
GLAZE=('43677a',GLASS)


def chrysanthemum(m,p,r,c=BRASS):
    x,y,z=p
    for i in range(12):
        a=i*tau/12
        u,v=sin(a),cos(a)
        m.rod((x+u*r*.05,y,z+v*r*.05),(x+u*r*.874,y,z+v*r*.874),r*.062,c,7,r*.163)
        m.ell((x+u*r*.867,y,z+v*r*.867),(r*.157,r*.174,r*.166),c,1)
    m.rod((x,y,z),(x,y-r*.197,z),r*.424,c,18)
    m.loop((x,y-.208*r,z),.278*r,r*.048,CARMINE,16,'y')


def wheels(m,t,track=.732,r=.316):
    z=r+.002
    for s in (-1,1):
        with m.at((s*track,t,z),s*pi*.5):
            m.rod((0,-.109,0),(0,.119,0),r,RUBBER,32)
            m.rod((0,-.127,0),(0,-.109,0),r*.851,HUB,24,r*.901)
            m.rod((0,-.143,0),(0,-.124,0),r*.634,CHROME,24,r*.701)
            m.loop((0,-.137,0),r*.637,.012,GLINT,28,'y')
            m.rod((0,-.17,0),(0,-.144,0),r*.235,SILVER,10,r*.37)
            for u,v in circle(8):
                m.rod((u*r*.492,-.149,v*r*.492),(u*r*.492,-.144,v*r*.492),.027,GUN,8)
                m.rod((u*r*.274,-.168,v*r*.274),(u*r*.274,-.145,v*r*.274),.014,CHROME,6)
            for u,v in circle(36):
                m.rod((u*r,-.078,v*r),(u*r,.082,v*r),.005,GUN,4)
            curve(m,(0,-.051,0),r+.065,r+.063,CHERRY,.068,.184,-.059,pi+.059)
            m.box((0,r+.043,-.078),(.176,.031,.256),GUN)
    m.rod((-.804,t,z),(.804,t,z),.099,GUN,9)


def redlight(m,x,y,z):
    m.post(x,y,z,.045,.129,GUN,16)
    m.post(x,y,z+.045,.079,.117,BEACON,16,.105)
    m.ell((x,y,z+.122),(.102,.102,.061),BEACON,2)
    for k in range(3):m.loop((x,y,z+.05+k*.025),.115-k*.003,.003,CHERRY,20)


def cab(m):
    with m.at((0,1.231,0)):
        loft(m,[(.236,.659,1.05,.127,GUN),(.318,.713,1.111,.104,CHERRY),
            (.69,.786,1.132,.124,CHERRY),(.806,.849,1.134,.112,CHERRY),
            (1.199,.847,1.149,.139,CHERRY),(1.264,.843,1.094,.124,CARMINE)])
        loft(m,[(1.941,.813,.986,.13,CHERRY),(2.037,.813,1.012,.122,CHERRY),
            (2.126,.774,.977,.164,CHERRY)])
        loft(m,[(2.111,.749,.939,.137,HUB),(2.131,.728,.928,.125,CHERRY)])
    k=[(-.784,.145,1.247),(.784,.145,1.247),(.739,.253,1.984),(-.739,.253,1.984)]
    m.face(k,GLAZE)
    for j in range(4):
        m.rod(k[j-1],k[j],.032,RUBBER,8)
    for x in (-.329,.32):
        m.rod((x-.176,.091,1.222),(x+.041,.118,1.371),.013,GUN)
        m.rod((x-.115,.116,1.342),(x+.311,.123,1.41),.018,RUBBER)
    for j in (-1,1):
        for i in (0,1):
            x0,x1=.83*j,.806*j
            y0=.201+i*1.105
            y1=1.184+i*1.048
            corners=[(x0,y0,1.253),(x0,y1,1.253),(x1,y1-.019,1.956),(x1,y0+(.139 if i==0 else .026),1.956)]
            m.face(corners if j>0 else corners[::-1],GLAZE)
            for v in range(4):m.rod(corners[v-1],corners[v],.024,RUBBER,6)
            y=1.029+i*1.056
            m.box((.85*j,y,1.146),(.035,.154,.054),HUB)
            m.box((.881*j,y,1.151),(.021,.118,.017),CHROME)
            m.box((.821*j,y1,1.356),(.067,.087,1.229),CHERRY)
            m.box((.85*j,y1,.976),(.016,.014,.561),CARMINE)
        m.rod((.792*j,.189,1.218),(.742*j,.289,1.99),.059,CHERRY)
        m.rod((.805*j,2.264,1.21),(.801*j,2.224,1.979),.062,CHERRY)
        m.box((.831*j,1.241,.745),(.046,2.055,.132),GLINT)
        m.box((.805*j,1.746,.416),(.091,.946,.298),CHERRY)
        m.box((.827*j,1.704,.251),(.137,.921,.066),SILVER)
        for i in range(4):m.box((.885*j,1.361+i*.212,.247),(.043,.047,.046),GUN)
        with m.at((.859*j,1.724,.973),j*pi/2):
            print_at(m,(0,0,0),.829,.156,'風 待 町',PARCHMENT,CHERRY,'heavy',mode='bare')
        # Door stay and two-piece wing mirror.
        m.line([(.768*j,.231,1.875),(.949*j,.087,2.051),(1.058*j,.092,2.004),
                (1.071*j,.159,1.463),(.84*j,.262,1.22)],.017,GUN,7)
        with m.at((1.05*j,.111,1.704),j*.149):
            m.box((0,0,0),(.189,.088,.277),GUN)
            m.box((0,.049,0),(.15,.023,.248),GLAZE)
            m.box((0,0,-.21),(.154,.082,.126),RUBBER)
    m.box((0,2.341,1.613),(1.544,.078,.73),CHERRY)
    m.box((0,2.384,1.703),(1.257,.046,.447),GLAZE)
    m.box((0,.097,.356),(1.706,.184,.182),CHROME)
    m.box((0,.007,.374),(.953,.049,.062),GUN)
    m.box((0,.113,.739),(1.638,.096,.552),CHERRY)
    m.box((0,.061,.71),(1.033,.051,.31),RUBBER)
    for i in range(4):m.box((0,.028,.584+i*.086),(1.041,.028,.017),SILVER)
    m.box((0,.012,.523),(.37,.054,.201),GUN)
    print_at(m,(0,-.022,.524),.337,.165,'湘南 8','2e6256',PARCHMENT,'sign','12-04',mode='bare')
    for s in (-1,1):
        m.box((.67*s,.068,.693),(.31,.13,.338),HUB)
        m.box((.67*s,-.004,.624),(.259,.023,.139),BULB)
        for k in range(5):m.box((.67*s+(k-2)*.044,-.02,.624),(.006,.008,.139),ENAMEL)
        m.box((.716*s,-.003,.771),(.156,.021,.082),('ffa936',LIGHT))
        m.box((.594*s,-.003,.77),(.065,.018,.081),GLINT)
        m.box((.723*s,.013,.351),(.207,.078,.081),RUBBER)
        m.rod((.347*s,.061,.947),(.347*s,.016,.947),.078,BEACON,12)
        m.loop((.347*s,.012,.947),.081,.011,CHROME,16,'y')
    m.box((0,.086,1.091),(1.329,.075,.162),CHERRY)
    print_at(m,(0,.042,1.092),1.018,.134,'東　消　防　署',GLINT,CHERRY,'heavy',mode='bare')
    chrysanthemum(m,(0,-.021,.869),.134)
    m.box((0,.665,2.167),(1.138,.199,.079),GUN)
    m.box((0,.665,2.233),(1.253,.211,.141),CHROME)
    for x in (-.395,.395):
        m.box((x,.665,2.266),(.457,.237,.134),BEACON)
        redlight(m,x,.657,2.242)
    for j in range(5):m.box((0,.549,2.171+.022*j),(.257,.021,.013),GUN)


def pumpbed(m):
    m.box((0,3.626,.601),(1.605,2.489,.353),CHERRY)
    m.box((0,4.847,.35),(1.73,.18,.145),CHROME)
    m.box((0,3.373,1.35),(1.515,1.846,1.122),CHERRY)
    for s in (-1,1):
        with m.at((s*.777,3.509,.877),s*pi/2):
            m.box((-.231,0,.441),(1.667,.078,.883),CARMINE)
            m.box((-.231,-.052,.453),(1.563,.066,.79),SILVER)
            for j in range(13):
                m.box((-.232,-.092,.102+j*.059),(1.552,.013,.01),HUB)
            m.box((-.232,-.131,.173),(.221,.058,.039),GUN)
            for x in (-1.082,.654):
                m.box((x,0,.456),(.051,.207,.961),CHROME)
            m.rod((-.768,-.118,1.014),(.436,-.118,1.014),.029,CHROME,7)
            m.box((-.956,-.013,1.077),(.343,.183,.201),CHERRY)
        m.box((s*.748,3.581,.787),(.239,2.452,.123),CHERRY)
        m.box((s*.701,4.586,.613),(.203,.454,.383),CHERRY)
        m.box((s*.683,4.828,.618),(.186,.064,.192),BEACON)
        m.post(s*.701,4.497,.883,1.194,.034,CHROME)
        for j in (2.568,3.562,4.199):
            m.box((s*.589,j,1.987),(.072,.128,.298),CHERRY)
    for x in (.13,.549):m.box((x,3.396,2.115),(.059,2.921,.134),CHROME)
    for j in range(11):
        m.rod((.13,2.094+.254*j,2.145),(.549,2.094+.254*j,2.145),.023,SILVER)
    for i in range(3):
        m.rod((-.288,2.411,1.951+i*.122),(-.288,4.331,1.951+i*.122),.063,GUN,9)
        m.rod((-.288,4.331,1.951+i*.122),(-.288,4.420,1.951+i*.122),.077,BRASS,9)
    m.box((0,4.518,1.043),(1.176,.441,.449),CARMINE)
    for j in range(3):
        x=(j-1)*.373
        for k in range(6):m.loop((x,4.669,1.526),.061+.018*k,.016,LINEN,20,'y',5)
        m.rod((x,4.675,1.051),(x,4.903,1.051),.131,BRASS,10)
        m.rod((x,4.904,1.051),(x,4.944,1.051),.108,SILVER,10)
    m.box((0,4.796,.804),(1.521,.297,.063),HUB)


def carrier(b):
    m=Mesh()
    cab(m)
    pumpbed(m)
    m.box((0,2.49,.371),(1.137,4.331,.184),HUB)
    for t in (.746,3.633):wheels(m,t)
    m.block((0,2.47,1.183),(1.855,4.981,2.366))
    p=b.point(-2.597,-3.946,SILL)
    b.w.put('brigade/pumper',m,'props',b.zone,'civic',8,p,b.yaw)
    b.light((-2.577,-4.244,2.733),62,'ffecc9')
