"""S. Permanent albedo on the facial meshes, plus a small runtime contour on the porcelain."""
for ob in meshes():
    n=ob.name
    if not inFace(ob) or eye(n):continue
    def porcelain(c,mix,X,d,t):
        x=X-mid(t);a=abs(x)
        if n.startswith('Head'):
            ob['porcelainS']=True
            # Remove the violet cast caused by the fixed display pass. Lift the nasolabial plane separately.
            forward=ease((220-d)/86)
            c[:]-=[2.7,2.1,3.55]
            mix(.42*gauss(a,85,49)*gauss(t,366,15)*forward,[250,237,234])
            mix(.33*gauss(a,74,42)*gauss(t,356,8)*forward,[250,240,238])
            mix(.22*gauss(a,109,22)*gauss(t,351,4.1)*forward,[184,95,92])
            mix(.26*gauss(a,91,39)*gauss(t,352,2.3)*forward,[185,95,87])
            mix(.30*gauss(a,109,40)*gauss(t,317,14)*forward,[248,228,223])
            mix(.34*gauss(a,85,38)*gauss(t,377,27)*forward,[250,236,231])
            mix(.073*gauss(a,130,18)*gauss(t,401,58)*forward,[216,174,166])
            mix(.14*gauss(a,62,47)*gauss(t,403,45)*forward,[254,245,239])
            # Cool reflected light underneath the nose and a clean taper down its ridge.
            mix(.84*gauss(x,-7.4-.069*(t-387),6.9)*gauss(t,408,26)*forward,[254,253,249])
            mix(.09*gauss(x,3.8,3.6)*gauss(t,410,21)*forward,[211,162,153])
            mix(.57*gauss(a,96,37)*gauss(t,351,8)*ease((d-112)/36),[250,232,223])
            mix(.37*gauss(d,140,42)*gauss(t,445,77),[252,237,232])
            mix(.40*gauss(a,11,9)*gauss(t,431,4.8)*forward,[246,224,215])
            mix(.24*gauss(a,21,26)*gauss(t,474,4)*forward,[244,211,202])
            mix(.74*gauss(x,-4,10)*gauss(t,478.7,1.6)*forward,[255,249,242])
            mix(.14*gauss(x,-1,12)*gauss(t,488.6,3.6)*forward,[207,151,139])
            mix(.13*gauss(x,1,49)*gauss(t,520,30)*forward,[249,236,231])
            # Hair-side occlusion is fixed to the temple, never painted on the hair texture.
            mix(.07*gauss(d,179,27)*gauss(t,388,31),[206,142,134])
            mix(.2*gauss(a,72,36)*gauss(t,356,7.2)*forward,[255,244,231])
        elif n.startswith('Lip'):
            mix(.43,[145,79,69]);mix(.36*gauss(a,31,6),[183,111,91])
        elif n.startswith('Nostril'):mix(.25,[177,114,108])
        elif n.startswith('Ear'):
            mix(.68,[220,172,159])
            mix(.81*gauss(d,227,14)*gauss(t,385,21),[139,81,80])
            mix(.46*gauss(d,214,20)*gauss(t,373,17),[167,99,92])
            mix(.74*gauss(t,423,15),[240,207,194])
        elif n.startswith(('Helix','Antihelix')):
            mix(.55,[244,207,193])
            mix(.69*gauss(d,222,15)*gauss(t,371,16),[203,151,146])
            mix(.61*gauss(d,259,23),[251,223,208])
        elif n.startswith('Neck'):
            mix(.23,[218,179,166]);mix(.7*ease((t-550)/52)*gauss(x,-26,50),[248,226,218])
    glaze(ob,porcelain)

