"""Container checks and continuous decoder pass for the final picture and mix.

This file runs in its own interpreter to keep the PyAV and OpenCV builds of
FFmpeg independent. It is also usable on an isolated copy of the deliverable.
"""
from argparse import ArgumentParser
from fractions import Fraction
from pathlib import Path
import json
import av
import numpy as np


def check_video(path,length,sound=False,decode=False):
    with av.open(str(path)) as movie:
        if len(movie.streams.video)!=1:raise ValueError('Expected a single video track')
        v=movie.streams.video[0]
        if (v.codec_context.width,v.codec_context.height,v.average_rate)!=(2560,1440,60):raise ValueError('Expected 1440p60')
        if v.frames!=length or v.duration*v.time_base!=Fraction(length,60):
            raise ValueError(f'Frames or duration differ from edit: {v.frames} frames, {v.duration*v.time_base} s')
        if len(movie.streams.audio)!=int(sound):raise ValueError('Incorrect audio track count')
        data=dict(width=v.codec_context.width,height=v.codec_context.height,rate=float(v.average_rate),length=length,
                  seconds=length/60,codec=v.codec_context.name,format=v.codec_context.pix_fmt,
                  size=path.stat().st_size)
        if sound:
            a=movie.streams.audio[0]
            if a.codec_context.sample_rate!=48000 or a.codec_context.channels!=2:raise ValueError('Expected stereo 48 kHz')
            if abs(a.duration*a.time_base-Fraction(length,60))>.001:raise ValueError('Sound and picture differ in length')
            data.update(audio=a.codec_context.name,channels=a.codec_context.channels,rate_hz=a.codec_context.sample_rate)
        if not decode:
            timeline=sorted(pkt.pts for pkt in movie.demux(v) if pkt.pts is not None)
            if len(timeline)!=length or any(t*v.time_base!=Fraction(i,60) for i,t in enumerate(timeline)):
                raise ValueError('Invalid packet PTS')
        else:
            v.codec_context.thread_count=4
            timeline=[]
            repeated=[]
            suspect=[]
            jumps=[]
            prev=None
            for i,im in enumerate(movie.decode(v)):
                if im.pts*im.time_base!=Fraction(i,60):raise ValueError(f'Unexpected time at frame {i+1}')
                if not im.format.name.startswith('yuv420p') or im.format.bits_per_pixel!=12:
                    raise ValueError('Use an 8-bit 4:2:0 copy for luma diagnostics')
                y=im.planes[0]
                arr=np.ndarray(shape=(y.height,y.line_size),buffer=y,dtype='u1')[:,:y.width]
                thumb=arr[4::8,4::8].astype(np.int16)
                mean=float(np.mean(thumb))
                diff=float(np.abs(thumb-prev).mean()) if i>0 else -1.
                timeline.append([i+1,round(mean,3),round(diff,5)])
                if 35<i<length-92:
                    if diff<.002:repeated.append(i+1)
                    if mean<21 or mean>232:suspect.append(i+1)
                    if diff>25:jumps.append([i+1,round(diff,2)])
                prev=thumb
            if len(timeline)!=length:raise ValueError(f'Only {len(timeline)} frames decoded')
            data.update(decoded=len(timeline),near_duplicates=repeated,exposure=suspect,
                        biggest_changes=sorted(jumps,key=lambda item:-item[1])[:32])
    if decode and sound:
        with av.open(str(path)) as movie:
            n=0
            peak=0.
            for frame in movie.decode(audio=0):
                raw=frame.to_ndarray()
                peak=max(peak,float(np.abs(raw).max()))
                n+=frame.samples
            if n<length*800 or n>=length*800+1024:raise ValueError('Unexpected decoded sample count')
            data.update(pcm_samples=n,peak=round(peak,5))
    return data


if __name__=='__main__':
    cli=ArgumentParser()
    cli.add_argument('file',type=Path)
    cli.add_argument('frames',type=int,nargs='?',default=6000)
    cli.add_argument('--audio',action='store_true')
    cli.add_argument('--decode',action='store_true')
    args=cli.parse_args()
    print(json.dumps(check_video(args.file,args.frames,args.audio,args.decode)))
