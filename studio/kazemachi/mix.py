"""A 48 kHz stereo dub. Source audio is kept in the local production folder.

Each cue specifies an in/out on the picture, an offset into the recording,
a trim in decibels, a fade pair and a constant-power pan. The score is
an original uncut 100 second performance. There are 800 samples per frame.
"""
from pathlib import Path
from argparse import ArgumentParser
from functools import lru_cache
import os
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, resample_poly
import pyloudnorm
from kit import WORK

RATE=48000
DURATION=100
AUDIO=WORK/'sound'


@lru_cache(4)
def read(path):
    rate,a=wavfile.read(path)
    if rate!=RATE or a.ndim!=2 or a.shape[1]!=2 or a.dtype!=np.int16:
        raise ValueError(str(path)+' expected stereo 48 kHz 16-bit WAV')
    return a.astype('f')/32768.


def db(a):return 20.*np.log10(max(1e-8,a))


def true_peak(signal):
    # Some intersample peaks occur at the join, so include an overlap.
    return max(float(abs(resample_poly(signal[max(0,i-50):i+RATE+50],4,1,axis=0)).max())
               for i in range(0,len(signal),RATE))


def dub(folder):
    music=read(folder/'letters.wav').copy()
    if len(music)!=RATE*DURATION:raise ValueError('The score and the edit have different lengths')
    sound=np.zeros_like(music)
    def cue(name,start,stop,offset,trim,rise,fall,pan=(0,0),cut=65):
        lo,hi,k=[round(t*RATE) for t in (start,stop,offset)]
        n=hi-lo
        raw=read(folder/(name+'.wav'))[k:k+n]
        if len(raw)!=n:raise ValueError('Short effect '+name)
        x=sosfilt(butter(2,cut,fs=RATE,btype='highpass',output='sos'),raw,axis=0).astype('f')
        t=np.arange(n,dtype='f')/RATE
        env=np.minimum(t/rise,(n/RATE-t)/fall).clip(0,1)
        env=.5-.5*np.cos(env*np.pi)
        angle=np.linspace((1.+pan[0])*np.pi/4,(1.+pan[1])*np.pi/4,n,dtype='f')
        sides=np.column_stack((np.cos(angle),np.sin(angle)))
        sound[lo:hi]+=x*sides*(env*np.sqrt(2)*10**(trim/20.))[:,None]
    # Chime over the first note. The harbour enters a little before the cut.
    cue('furin',0.,5.34,7.339,16.6,.42,1.66,(-.167,.226),351)
    cue('nagi',.04,12.94,0.,13.8,2.73,2.78,(.117,-.141))
    cue('swift',3.241,10.714,3.643,7.74,.823,2.648,(.52,-.35),270)
    cue('rail',10.716,19.845,1.553,12.94,1.946,1.878,(-.256,.234))
    cue('contact',11.166,18.622,2.278,-11.071,1.425,.943,(-.59,.463),45)
    cue('nagi',21.67,32.618,15.811,9.32,4.28,2.292,(.07,.248))
    # A bell from the cat's collar answers the piano before the market opens.
    cue('furin',30.107,32.763,9.127,13.74,.267,.577,(-.226,.072),415)
    cue('market',32.213,40.643,.24,15.578,1.314,2.107,(-.136,.195))
    cue('market',40.471,47.557,8.485,10.133,1.821,3.245,(.23,-.114))
    cue('evening',47.522,58.026,.46,14.571,2.418,2.937,(.146,-.163),317)
    cue('furin',50.587,55.283,10.023,16.954,.495,1.665,(.233,.241),525)
    # The steps and the sakura avenue have room for a long string phrase.
    cue('nagi',53.842,61.341,8.59,10.749,1.652,2.339,(-.053,.11))
    cue('evening',62.439,70.651,8.791,14.372,2.262,2.583,(0.,-.168))
    cue('motor',68.859,74.778,2.854,14.417,.977,1.933,(-.52,.44),45)
    cue('nagi',73.147,82.528,16.744,10.015,2.717,2.518,(.15,-.024))
    cue('market',80.362,86.435,8.722,12.623,1.986,2.14,(.036,.07))
    cue('evening',81.763,99.857,3.724,18.497,3.631,2.416,(.186,-.136),273)
    # Engine noise passes to the right. The bell resolves alone on the shop eave.
    cue('motor',84.918,96.763,.083,10.683,2.811,2.074,(-.142,.638),38)
    cue('nagi',91.25,99.836,5.913,7.386,2.68,2.439,(.146,.133))
    cue('furin',93.644,99.888,6.988,14.418,.83,1.788,(.124,-.062),227)
    return music+sound


def export(folder,dest):
    signal=dub(folder)
    meter=pyloudnorm.Meter(RATE)
    level=meter.integrated_loudness(signal)
    peak=db(true_peak(signal))
    gain=min(-16.5-level,-1.85-peak)
    signal*=10.**(gain/20.)
    print('Stereo',len(signal),'frames,',round(level+gain,2),'LUFS,',round(peak+gain,3),'dBTP',flush=True)
    assert np.isfinite(signal).all() and abs(signal).max()<1.
    # Float PCM here prevents quantization before the final AAC or 24-bit print.
    wavfile.write(dest,RATE,signal)


if __name__=='__main__':
    parser=ArgumentParser()
    parser.add_argument('--folder',type=Path,default=AUDIO)
    parser.add_argument('--out',type=Path,default=AUDIO/'master.wav')
    args=parser.parse_args()
    export(args.folder,args.out)
