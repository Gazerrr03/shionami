"""Register district builders by programme. Keys match plan.areaopen."""
from sacred import shrine, pagoda, tea_lodge, spring, bracket_kit
from seaside import station, auction, bathhouse, shipwright
from gardens import (court, school, field, nursery, observatory, clinic, cinema, library,
                     flower_garden, grove, terrace, square, canalpark, orchard, wood, Site)

BUILDERS=dict(court=court,school=school,field=field,elementary=school,nursery=nursery,
              observatory=observatory,clinic=clinic,tea=tea_lodge,onsen=spring,
              cinema=cinema,library=library,shrine=shrine,pagoda=pagoda,
              fish=auction,station=station,beach=bathhouse,boatworks=shipwright,
              garden=flower_garden,grove=grove,terrace=terrace,square=square,canalpark=canalpark,
              orchard=orchard,farm=orchard,wood=wood)


def community(w,town):
    bracket_kit(w)
    for b in town.blocks:
        if not b.special:continue
        t=Site(w,b)
        BUILDERS[b.special](t)
        t.save()
    print('Public spaces',len(w.precincts),'activity anchors',len(w.people),flush=True)
