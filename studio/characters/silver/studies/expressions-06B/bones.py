def angles(s,i):
 body=s['body']
 head=[s['pitch'],s['yaw'],s['roll']]
 if i in (41,40): v=[x*(.39 if i==41 else .61) for x in body]
 elif i in (39,38):v=[(x-y)*(.34 if i==39 else .66) for x,y in zip(head,body)]
 else:
  side=1 if i in (18,17) else -1
  v=[0,-s['reach']*.45,side*s['shrug']] if i in (18,37) else [0,0,0]
 return dict(zip(('pitch','yaw','roll'),v))
