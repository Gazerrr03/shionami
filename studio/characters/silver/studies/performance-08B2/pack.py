import base64,json
from pathlib import Path
movies=[dict(src='data:video/mp4;base64,'+base64.b64encode(Path(s['name']+'.mp4').read_bytes()).decode(),frames=len(s['states'])) for s in json.load(open('score.json'))[:4]]
Path('../../outputs/白银-08B2-表情与日常.html').write_text(Path('page.html').read_text().replace('EMBEDDED',json.dumps(movies)))
