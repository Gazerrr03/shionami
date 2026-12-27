# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy==2.5.5", "pillow==13.0.0"]
# ///
"""A searchable, offline one-file index of the actual Blender collection assets."""
from argparse import ArgumentParser
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import json

from PIL import Image
from kit_index import ASSETS, PREVIEWS, WORKPLACES


def preview(file):
    out=BytesIO()
    with Image.open(file) as pic:
        pic.save(out,format='WEBP',quality=91,method=4)
    return 'data:image/webp;base64,'+b64encode(out.getvalue()).decode('ascii')


def publish(folder, proofs):
    recipe=json.loads((folder/'collections.json').read_text())
    src=Path(__file__).with_suffix('.html').read_text()
    recipe['trades']=WORKPLACES
    for frame,kit in enumerate(recipe['assets'],1):
        kit['frame']=frame
        kit['image']=preview(proofs/(kit['code']+'.png'))
        grouped={}
        for key,*_,layer,_actor in kit['parts']:
            group=grouped.setdefault(layer,{})
            group[key]=group.get(key,0)+1
        kit['count']=len(kit.pop('parts'))
        kit['inventory']=grouped
    data=json.dumps(recipe,ensure_ascii=False,separators=(',',':')).replace('<',r'\u003c')
    out=folder/'index.html'
    out.write_text(src.replace('/*SOURCE*/',data))
    print(len(recipe['assets']),'thumbnails',round(out.stat().st_size/1e6,2),'MB')


if __name__=='__main__':
    cli=ArgumentParser()
    cli.add_argument('--folder',type=Path,default=ASSETS)
    cli.add_argument('--proofs',type=Path,default=PREVIEWS)
    args=cli.parse_args()
    publish(args.folder,args.proofs)
