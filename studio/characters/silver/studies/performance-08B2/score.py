from pathlib import Path
import numpy as np, json, subprocess, shutil, os
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d
from math import sin

prior=Path('../silver08b')
src=Path('../silver08a4/alt5.wav')
ff=os.getenv('FFMPEG','ffmpeg')
r,y=wavfile.read(src)
assert r==24000
def ease(x):
 x=min(1.,max(0.,x));return x*x*(3-2*x)
def pulse(t,a,b,c,d):return ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)))
def blink(t,a):return pulse(t,a-.125,a-.015,a+.019,a+.184)
def save(name,x):
 wavfile.write(name+'.wav',r,x.astype('float32'))
def clean(s):return {k:round(float(v),5) for k,v in s.items()}
q=json.loads((prior/'score.json').read_text())[-1]
assert q['name']=='Question' and len(q['states'])==438
shutil.copyfile(prior/'Question.wav','Hollow.wav')
void=[]
for i,s in enumerate(q['states']):
 t=i/30
 if t>=12.0:
  void.append(dict(s));continue
 f=ease(t/.6)
 h=ease((t-10.68)/.42)
 # Let focus return during the transition to the waking shot.
 v=dict(pitch=(1.8+.55*ease((t-4.5)/5.7))*f,yaw=-.8*f,roll=-.27*f,
   chest=.11*s['chest'],shrug=.13*s['shrug'],LevelLine=.85*f,StillBrow=.39*f,
   StillEyes=.47*f,Worry=.065*f,LookDown=.34*f,OrientLeft=.12*f,
   Drape=.16*f,FloatB=.11*f,FadeGlint=f*(1-h))
 for k in ('VoiceOpen','VoiceRound','Exhale'):
  v[k]=s[k]
 pose=clean({k:(1-h)*v.get(k,0.)+h*s.get(k,0.) for k in sorted(set(s)|set(v))})
 if t>10.68:
  # Keep the slow blink, but don't rush back into the bowed pose before waking.
  w=ease((t-10.82)/1.18)
  for k in ('pitch','roll','yaw','chest','shrug','FloatB','Drape'):
   pose[k]=round((1-w)*v[k]+w*s[k],5)
 void.append(pose)
for st in void:st.setdefault('FadeGlint',0.)
result=[dict(name='Hollow',label='空洞 · 梦醒前',spans=q['spans'],states=void)]
# Distinct, callable emotional loops with the articulated words removed.
def solo(states,name,label):
 keys=[]
 for i,s in enumerate(states[:330]):
  f=1-ease((i-307)/22)
  keys.append(clean({k:f*v if k not in ('VoiceOpen','VoiceRound') else 0 for k,v in s.items()}))
 return dict(name=name,label=label,spans=[],states=keys)
# Archive unmodified 08B Question separately from these extracted, silent loops.
solos=[solo(q['states'],'Sad','难过'),solo(void,'Vacant','空洞')]
cuts=[('在想什么',425.72,427.04),('安神茶',381.32,386.59),('一起组队',450.06,459.66),('再睡一会儿',437.25,443.52),('承认小失误',394.17,397.58),('想到小时候',134.43,138.62)]
_,other=wavfile.read('../silver08a4/alt6.wav')
parts=[];out=Path('../../outputs/白银-08B2-温柔日常');out.mkdir(exist_ok=True)
notes=[]
for ix,(label,a,b) in enumerate(cuts):
 z=(other if ix==5 else y)[round(a*r):round(b*r)].astype('float32')/32768
 n=384;z[:n]*=np.linspace(0,1,n);z[-n:]*=np.linspace(1,0,n)
 z*=min(.83/np.max(abs(z)),.068/np.sqrt(np.mean(z**2)))
 parts.append(z)
 target=out/f'{ix+1:02d}-{label}.mp3'
 subprocess.run([ff,'-nostdin','-y','-v','error','-f','f32le','-ar',str(r),'-ac','1','-i','-','-codec:a','libmp3lame','-b:a','128k',str(target)],input=z.tobytes(),check=True)
 notes.append(dict(file=target.name,start=a,end=b,url='https://www.bilibili.com/video/BV1PwS4B6E1e/?p='+('6' if ix==5 else '5')+'&t='+str(int(a)),credit='2021 年活动录音，配音依合集作者标注为姜广涛。'))
(out/'来源.json').write_text(json.dumps(notes,ensure_ascii=False,indent=2))
def act(scene,t,d,v):
 p=lambda a,b,c,e:pulse(t,a,b,c,e)
 f=p(0,.54,d-.68,d-1/30)
 breath=sin(t*1.52-.36)
 down=up=ex=warm=0.
 if scene=='Tea':
  listen=p(.15,.93,1.34,2.44)
  offer=p(1.68,2.55,3.33,4.78)
  soften=p(3.47,4.5,6.61,7.54)
  tilt=2.85*listen-2.75*offer+1.36*soften
  pitch=1.3+2*listen+1.42*offer+1.08*soften
  roll=3.48*listen-2.88*offer-1.1*soften
  chest=1.93*listen+.97*soften
  close=blink(t,1.59)+blink(t,4.19)
  tender=.2+.39*offer+.27*soften
  smile=.21+.29*listen+.54*soften
  down=.23*p(1.32,1.61,1.81,2.33)
  round_at=[.91,2.28,5.66,6.42]
 elif scene=='Team':
  admit=p(.12,1.2,1.57,2.74)
  ready=p(2.2,3.58,4.8,6.52)
  together=p(5,5.83,7.37,8.37)
  listen=p(7.51,8.45,9.48,10.27)
  tilt=-5.38*admit+2.87*ready-1.75*listen
  pitch=2.95*admit-.73*ready+2.1*together+3*listen
  roll=-2.8*admit-2.6*together+3.92*listen
  chest=.92*admit+1.8*listen
  down=.42*admit
  up=.21*listen
  close=blink(t,2.01)+blink(t,7.39)
  tender=.27*admit+.32*ready+.65*together+.27*listen
  smile=.26+.34*admit+.22*ready+.56*together+.45*listen
  warm=.13*together
  round_at=[.66,1.07,4.6,5.01,6.45,8.97]
 else:
  lower=p(.05,1.69,2.04,3.08)
  stay=p(2.57,4.44,6.22,7.16)
  tilt=-4.2*lower+1.65*stay
  pitch=2.11+3.91*lower+1.75*stay
  roll=2.21*lower-3.65*stay
  chest=1.43*lower+2.1*stay
  close=p(1.7,1.99,2.3,2.69)+blink(t,6.38)
  tender=.33+.25*lower+.16*stay
  smile=.34+.28*lower+.49*stay
  down=.41*lower
  up=.19*stay
  round_at=[.79,1.54,2.98,5.03]
 rim=max(ease(1-abs(t-a)/.18) for a in round_at)
 s=dict(yaw=tilt,pitch=pitch+.22*breath,roll=roll,chest=chest+.24*breath,
   shrug=.6*breath,OrientRight=max(-tilt*.069,0)*(1-close),OrientLeft=max(.069*tilt,0)*(1-close),
   LookDown=down*(1-close),LookUp=up*(1-close),LidClose=close,
   Tender07=tender*(1-close)*(.94-.46*v),QuietSmile=smile*(1-.51*v),
   FloatB=max(0,pitch/14),Drape=.14+abs(tilt)/31+pitch/17,warmth=warm,Exhale=ex)
 s={k:a*f for k,a in s.items()}
 s.update(VoiceOpen=v*(.55 if scene=='Sleep' else .68),VoiceRound=.63*rim*v)
 return clean(s)
for name,label,d,seq in [('Tea','安神茶',7.8,[(0,.24),(1,1.85)]),('Team','一起组队',10.6,[(2,.28)]),('Sleep','再睡一会儿',7.3,[(3,.29)])]:
 x=np.zeros(round(d*r),'f');spans=[]
 for idx,start in seq:
  j=round(start*r);v=parts[idx];x[j:j+len(v)]=v
  spans.append([idx+1,start,start+len(v)/r])
 save(name,x)
 a=gaussian_filter1d(np.sqrt(np.mean(x.reshape(-1,240)**2,axis=1)),2.)
 for idx,start,end in spans:
  seg=a[round(100*start):round(100*end)]
  seg[:]=np.clip((seg-.0022)/max(.015,np.percentile(seg,95)),0,1)**.61
 a=gaussian_filter1d(a,1.25)
 states=[act(name,i/30,d,a[min(len(a)-1,round(i*100/30)+3)]) for i in range(round(30*d))]
 result.append(dict(name=name,label=label,spans=spans,states=states))
for c in result+solos:
 print(c['name'],len(c['states']),c['spans'])
 assert c['states'][0]==c['states'][-1]
Path('score.json').write_text(json.dumps(result+solos,ensure_ascii=False,separators=(',',':')))
