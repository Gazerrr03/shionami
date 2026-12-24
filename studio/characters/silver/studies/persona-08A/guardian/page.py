import base64,json
from pathlib import Path
def encode(f):return base64.b64encode(f.read_bytes()).decode()
folder=Path('../../outputs/白银-08A5-陪你长大')
data=json.loads((folder/'听选与出处.json').read_text())
for c in data['clips']:c['src']='data:audio/mpeg;base64,'+encode(folder/c['file'])
folder.with_suffix('.html').write_text(Path('library.html').read_text().replace('@@IMAGE@@',encode(Path('portrait.jpg'))).replace('@@CREDIT@@',data['credit']).replace('@@DATA@@',json.dumps(data,ensure_ascii=False)))
