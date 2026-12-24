import numpy as np,subprocess,os,json
from scipy.io import wavfile
from scipy.signal import correlate
seq=json.load(open('score.json'))
def decode(file):
 return np.frombuffer(subprocess.check_output([os.environ['FFMPEG'],'-v','error','-xerror','-i',file,'-vn','-ac','1','-ar','24000','-f','f32le','-']),dtype='<f4')
mixed=decode('../../outputs/白银-08B2-温柔日常.mp4')
i=0
for s in seq[:4]:
 name=s['name']
 orig=wavfile.read(name+'.wav')[1]
 for y in [decode(name+'.mp4')[:len(orig)],mixed[i:i+len(orig)] if name!='Hollow' else decode('../silver08b/Question.mp4')[:len(orig)]]:
  assert abs(len(y)-len(orig))<1200
  drift=np.argmax(correlate(y,orig))-len(orig)+1
  print(name,'offset ms',round(drift/24,2))
  assert abs(drift)<800
  for n,a,b in s['spans']:
   x=orig[round(a*24000):round(b*24000)]
   match=y[round(a*24000)+drift:round(b*24000)+drift]
   assert np.corrcoef(x,match)[0,1]>.96
 if name!='Hollow':i+=len(orig)
assert abs(len(mixed)-i)<1000
