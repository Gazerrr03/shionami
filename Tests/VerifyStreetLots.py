"""验证红线示例、斜向共点、地块与弧形人行道的真实多边形边界。"""
from VerifyStreetNetwork import PROJECT, ring, network, overlap, street_rules, unittest
from street_lots import contains, area
import math, json, random


def bounds(poly):
    x,y=zip(*poly)
    return min(x),min(y),max(x),max(y)


class Lots(unittest.TestCase):
    def check_lots(self, rules):
        result=street_rules.generate(rules,[])
        masks=[]
        for c in result['components']:
            if c['role'] not in ('walk','road') or c.get('streetPart')=='infill':
                continue
            points=ring(c)
            masks.append((bounds(points),points,c['id']))
        for lot in result['lots']:
            poly=lot['polygonCm']
            self.assertGreaterEqual(len(poly),3)
            self.assertAlmostEqual(area(poly)/1e4,lot['areaM2'],delta=.00501)
            self.assertTrue(all(contains(poly,p) for p in ring(lot)),lot)
            x,y,a,b=bounds(poly)
            for (i,j,u,v),points,key in masks:
                if a<i or b<j or u<x or v<y:
                    continue
                self.assertLess(overlap(poly,points),.2,(lot['id'],key,rules))
            masks.append((bounds(poly),poly,lot['id']))
        return result

    def test_redline(self):
        src=PROJECT/'Docs/Validation/CityEditor/V2/StreetPlan.json'
        rules=json.loads(src.read_text(encoding='utf8'))
        result=self.check_lots(rules)
        lots=result['lots']
        self.assertEqual(len(lots),23)
        for i in (1,2,3,4):
            parcel=lots[i-1]
            self.assertTrue(parcel['curved'])
            self.assertGreater(len(parcel['polygonCm']),6)
        # 02/03 号、19/20/21 号地共界。03 号后沿与 19 号前侧地界在同一条直线上。
        for i,j in ((2,3),(19,20),(20,21)):
            a,b=(lots[k-1]['polygonCm'] for k in (i,j))
            self.assertEqual(sum(p in b for p in a),2)
        self.assertAlmostEqual(max(y for x,y in lots[2]['polygonCm']),min(y for x,y in lots[18]['polygonCm']),places=3)
        for node in result['junctions']:
            for c in node['corners']:
                for p in c['arcCm']:
                    self.assertAlmostEqual(math.dist(p,c['centerCm']),c['radiusCm'],places=4)
                    self.assertTrue(any(min(math.dist(p,q) for q in lot['polygonCm'])<.01 for lot in lots),p)

    def test_branches(self):
        rng=random.Random(221)
        for i in range(32):
            roads=[]
            for k,a,b,w,s in [('main',[-6000,0],[6000,0],577,204),('branch',[0,0],[1486,4262],931,320),
                              ('c',[0,0],[-2138,-2450],1244,282)]:
                if i:
                    w,s=rng.randint(500,1350),rng.randint(200,460)
                    if k!='main':
                        sign=1 if k=='branch' else -1
                        b=[rng.randint(-2800,2800),sign*rng.randint(3400,6500)]
                roads.append(dict(id=k,a=[*a,0],b=[*b,0],widthCm=w,bikeCm=175,walkCm=s))
            self.check_lots(network(*roads))


if __name__=='__main__':
    unittest.main(verbosity=2)
