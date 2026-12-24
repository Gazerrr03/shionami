from pathlib import Path
import numpy as np, json, hashlib, subprocess, os
from scipy.io import wavfile
from scipy.ndimage import gaussian_filter1d
from math import sin,pi
ff=os.getenv("FFMPEG","ffmpeg")
library=Path(os.getenv('SILVER_VOICE_DIR','../../outputs/白银-08A4-冷面与失守'))
catalog=json.loads((library/'录音索引.json').read_text())['clips']
# Seconds relative to the start of the shot. Audio already contains lead-in and tail room.
scenes=[('Command',6.6,[(3,.34),(5,2.50)]),('Distance',8.6,[(9,.31),(10,4.28)]),
        ('Decision',8.6,[(12,.21),(16,3.76),(17,6.53)]),
        ('Question',14.6,[(20,.21),(21,9.18),(23,12.01)])]
def smooth(x):
 x=min(1.,max(0.,x));return x*x*(3-2*x)
def state(j,t,d,opening,rounding):
 def step(a,b):return smooth((t-a)/(b-a))
 def p(a,b,c,e):return step(a,b)*(1-step(c,e))
 def peak(a,w):return p(a-w,a-.02,a+.02,a+w*1.36)
 def blink(a):return p(a-.125,a-.018,a+.024,a+.193)
 f=p(0,.42,d-.61,d-1/30)
 breath=sin(t*1.63-.6)
 look=down=up=0.
 knit=resolve=worry=still=level=soft=stern=0.
 exhale=0.
 if j==0:
  ease=step(2.53,4.16)
  knit=.64-.48*ease;resolve=.34*(1-ease);level=.78-.4*ease
  worry=.33*ease;soft=.16*step(4.54,5.4)
  shut=blink(2.23)+blink(5.45)
  pitch=2.35+1.5*peak(1.44,.36)+2.1*p(2,2.85,3.18,4.27)-1.7*ease+1.13*peak(4.94,.35)
  yaw=-4.8+5.6*step(1.95,3.86)
  roll=-.75+2.6*ease
  look=.33*(1-step(1.89,2.29));down=.48*p(1.91,2.5,2.97,3.48)
  chest=1.2*p(.2,.99,1.65,2.94)+1.7*p(3.23,4.34,4.99,5.84)
  lift=.88*p(1.9,2.81,3.3,4.66)
 elif j==1:
  end=step(4.14,5.24)
  still=.87-.28*end;level=.86;knit=.46*p(.7,1.68,2.92,4.41)
  resolve=.28*end
  shut=blink(1.7)+blink(6.13)
  yaw=2.1-7*p(1.23,2.38,3.7,4.97)+9.6*step(6.0,7.59)
  roll=1.5-3.1*step(2.15,4.82)
  pitch=.56+2.12*p(1.2,1.86,2.38,3.69)-1.9*step(5.55,7.49)
  look=.53*p(1.02,1.29,3.82,4.36)-.74*step(5.89,6.24)
  chest=-1.23*step(5.87,7.68)
  lift=.95*p(.85,1.46,1.72,2.46)
 elif j==2:
  turn=step(3.31,4.37);stop=step(5.68,6.92)
  still=.92*(1-turn)+.25*stop;level=.97-.56*turn
  resolve=.67*turn;knit=.26*turn;stern=.52*turn
  pitch=1.24+1.6*peak(1.44,.45)+.75*turn-3.84*stop
  yaw=6.45-7.76*turn+1.32*stop;roll=-1.55+.87*turn
  look=-.52*(1-step(3.01,3.35));shut=blink(3.16)+blink(5.92)
  chest=.74+1.38*turn-2.19*stop
  lift=1.09*p(2.29,3.23,3.72,4.79)
 else:
  # The two breaths precede the first word. Audio analysis alone cannot disambiguate them.
  b1=p(.31,.86,.99,1.68);b2=p(1.55,2.06,2.23,3.53)
  wake=step(11.09,12.24);fall=step(5.14,7.22)
  worry=(.39+.5*step(.41,2.31)-.23*fall)*(1-wake)+.19*wake
  knit=.19+.25*fall-.40*wake;level=.28*(1-wake);soft=.19*step(13.03,13.9)
  shut=blink(1.53)+p(2.26,2.63,3.34,3.92)+blink(6.46)+p(10.76,11.1,11.35,11.75)+blink(13.85)
  pitch=4.3-2.03*b1-1.71*b2+5.31*p(2.14,3.45,3.66,4.84)+3.99*fall-1.97*step(9.03,9.89)-6.07*wake
  yaw=-5.18+3.27*step(3.81,5.48)-2.31*fall+4.85*wake
  roll=-2.3+4.76*step(1.73,3.98)+1.46*fall-5.41*wake
  look=.5*(1-step(3.6,4.1))-.22*p(5.42,6.14,8.53,9.25)
  down=.52*(1-step(3.48,4.18))+.36*p(6,6.42,8.9,9.28)
  up=.18*p(4,4.52,5.18,6.2)+.14*p(9.3,9.54,10.49,10.89)
  chest=1.45-1.78*b1-1.89*b2+1.52*fall-2.67*wake
  lift=3.13*b1+4.09*b2-1.31*fall+1.6*wake
  exhale=.49*b1+.52*b2+.19*p(2.24,2.9,4.17,4.68)+.16*p(5.2,5.6,6.77,7.33)
  if t<4.18:opening=rounding=0.
  if t>11.6:lift+=1.23*p(11.51,12.25,12.38,13.89)
 gaze=1-shut
 yaw*=f;pitch=(pitch+.28*breath)*f;roll*=f
 s=dict(pitch=pitch,yaw=yaw,roll=roll,chest=f*(chest+.34*breath),shrug=f*(lift+.51*breath),
    LidClose=shut*f,StillBrow=still*f,StillEyes=still*f*gaze,Resolve=resolve*f*gaze,
    Worry=worry*f,Knit=knit*f,KnitLids=.68*knit*f*gaze,LevelLine=level*f,FirmLine=stern*f,
    QuietSmile=soft*f,Exhale=exhale*f,VoiceOpen=opening,VoiceRound=rounding,
    OrientRight=max(look,0)*f*gaze,OrientLeft=max(-look,0)*f*gaze,LookDown=f*gaze*down,
    LookUp=f*gaze*up,FloatB=max(0,pitch/13),Drape=min(.88,abs(pitch)/12+abs(yaw)/25))
 return {k:round(float(v),5) for k,v in s.items()}
def build():
 result=[]
 for j,(name,d,playlist) in enumerate(scenes):
  r=24000;x=np.zeros(round(d*r),'f');spans=[]
  for num,start in playlist:
   item=catalog[num-1];file=library/item['file']
   assert item['id']==num and hashlib.sha256(file.read_bytes()).hexdigest()==item['sha256']
   y=np.frombuffer(subprocess.check_output([ff,'-nostdin','-v','error','-i',str(file),'-ar',str(r),'-ac','1','-f','f32le','-']),dtype='<f4')
   a=round(r*start);assert a+len(y)<=len(x) and not x[a:a+len(y)].any()
   x[a:a+len(y)]=y
   spans.append([num,start,round((a+len(y))/r,3)])
  wavfile.write(name+'.wav',r,x)
  rms=np.sqrt(np.mean(x.reshape(-1,240)**2,axis=1))
  env=gaussian_filter1d(rms,2.5)
  # Normalise each utterance independently for soft speech. Keep a noise floor.
  for num,start,end in spans:
   section=env[round(start*100):round(end*100)]
   section[:]=np.clip((section-.002)/max(.015,np.percentile(section,96)),0,1)**.63
  env=gaussian_filter1d(env,1.65)
  states=[]
  for i in range(round(30*d)):
   t=i/30;v=env[min(len(env)-1,round(100*t)+3)]
   rounded=0
   for c in [[1.04,3.98,4.53],[.79,2.65,4.74,6.86],[1.15,2.41,4.94,7.47],[7.45,10.08,12.84]][j]:
    rounded=max(rounded,smooth(1-abs(c-t)/.18))
   # Restrict the aperture for whispers and closed-lip consonants.
   if j==3:
    for c in (7.53,10.18,12.91):
     v*=smooth((abs(t-c)-.017)/.07)
   states.append(state(j,t,d,(.79 if j!=3 else .62)*v,.65*rounded*v))
  assert states[0]==states[-1]
  print(name,spans,len(states),max(s['VoiceOpen'] for s in states))
  result.append(dict(name=name,spans=spans,states=states))
 Path('score.json').write_text(json.dumps(result,separators=(',',':')))
if __name__=='__main__':build()
