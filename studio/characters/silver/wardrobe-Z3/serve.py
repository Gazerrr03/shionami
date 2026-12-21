from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import mimetypes,sys
root=Path(__file__).resolve().parent
allow={p.relative_to(root).as_posix() for pat in ['vendor/**/*.js','review/*.glb','review/*.png','review/*.blend','review/*.json'] for p in root.glob(pat)}
allow.update(['study.md','index.html','core.js','bench.html','viewer.js','physics.js','wardrobe.js','cloth.js','tailoring.js','silk.js','clean.js','pearl.js','opal.js','guide.js','dynamics.js','goal.md','source/head.png','source/turnaround.png','plates.js','quality.js','gaze.js','source/Silver-FIT-A.glb'])
class Server(BaseHTTPRequestHandler):
 protocol_version="HTTP/1.1"
 def do_GET(self):
  name=urlsplit(self.path).path.lstrip('/') or 'index.html'
  if name.startswith('review/') and name.count('/')==1 and name.endswith(('.png','.glb','.blend','.json')):allow.add(name)
  if self.headers.get('Host','').split(':')[0] not in ('127.0.0.1','localhost') or name not in allow:return self.send_error(404)
  path=root/name
  if not path.is_file():return self.send_error(404)
  kind={'.js':'text/javascript; charset=utf-8','.html':'text/html; charset=utf-8','.md':'text/plain; charset=utf-8','.glb':'model/gltf-binary','.blend':'application/octet-stream'}.get(path.suffix,mimetypes.guess_type(name)[0])
  data=path.read_bytes();self.send_response(200);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(data)));self.send_header('Cache-Control','private, no-cache' if path.suffix.lower() in ('.png','.glb') else 'no-store');self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass
port=int(sys.argv[1]) if len(sys.argv)>1 else 0
ThreadingHTTPServer.request_queue_size=96
server=ThreadingHTTPServer(('127.0.0.1',port),Server)
print(server.server_address,flush=True);server.serve_forever()
















