"""Bundle the five renders into a single offline document."""
import base64,json,sys
from pathlib import Path
src,dest=map(Path,sys.argv[1:])
template=Path(__file__).with_name('gallery.html').read_text()
images={key:'data:image/png;base64,'+base64.b64encode((src/(key+'.png')).read_bytes()).decode()
        for key in ['entry','side','canvas','meet','flowers']}
dest.write_text(template.replace('const pictures = {}','const pictures = '+json.dumps(images)))
