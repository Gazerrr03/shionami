exec(open('qa/coverage.py').read().split("times=[")[0])
test=inspect(0)
for typ,lst in test.items():
 for pair in list(lst)[:12]:
    a,b=[next(o for o in obs if o['name']==v)for v in pair.split(' / ')]
    ids=[j for j,k in tree(a).overlap(tree(b))]
    vals=a['p'][np.array(a['f'])[ids]].mean(axis=1)[:,[0,2,1]]*[1,-1,-1]+[0,0,985]
    print(pair,len(vals),vals.min(0).round(1),vals.max(0).round(1))
