"""Build a local speech study from the two music-free recordings. No network access."""
import csv, json, os, subprocess, zipfile
from pathlib import Path
import numpy as np
from scipy.io import wavfile

root = Path('../../outputs')
folder = root / '白银-08C2-提督原声'
folder.mkdir(exist_ok=True)
ff = os.environ.get('FFMPEG', 'ffmpeg')
sources = {
    'W': ('white.wav', '白情主线', 'https://www.bilibili.com/video/BV1ZY4y1q78n/?p=2&t='),
    'R': ('../silver08a4/empire.wav', '重塑', 'https://www.bilibili.com/video/BV1pu4y1i7eB/?t='),
}
rate = 24000
tracks = {}
for code, (file, _, _) in sources.items():
    sr, data = wavfile.read(file, mmap=True)
    assert sr == rate and data.dtype == np.int16 and data.ndim == 1
    tracks[code] = data

def encode(file, samples):
    subprocess.run([ff, '-v', 'error', '-y', '-f','f32le','-ar', str(rate), '-ac','1',
                    '-i','-', '-codec:a','libmp3lame','-b:a','112k','-metadata',
                    'title='+file.stem, str(file)], input=samples.astype('<f4').tobytes(), check=True)
    decoded = subprocess.check_output([ff, '-v','error','-xerror','-i',str(file),'-f','f32le','-'])
    y = np.frombuffer(decoded, dtype='<f4')
    n = min(len(samples), len(y))
    assert abs(len(y)-len(samples)) < .06*rate and max(abs(y)) < 1
    assert np.corrcoef(samples[:n], y[:n])[0,1] > .97, file

clips, rows = {}, []
with Path(__file__).with_name('admiral.tsv').open() as f:
    for i, fields in enumerate(csv.reader(f, delimiter='\t'), 1):
        group, title, code, start, end, listener, note, *existing = fields
        a,b = float(start),float(end)
        x = tracks[code][round(a*rate):round(b*rate)].astype(float)/32768
        assert len(x) == round((b-a)*rate)
        assert not any(row['source']==sources[code][1] and a<row['end'] and b>row['start'] for row in rows)
        fade = np.linspace(0,1,round(.035*rate))
        x[:len(fade)] *= fade
        x[-len(fade):] *= fade[::-1]
        x *= min(.79/max(abs(x)), .063/np.sqrt(np.mean(x*x)))
        file = folder / f'{i:02}-{title}.mp3'
        encode(file,x)
        clips[i] = x
        rows.append(dict(id=i,title=title,group=group,listener=listener,note=note,source=sources[code][1],
                         start=a,end=b,url=sources[code][2]+str(int(a)),file=file.name,
                         old='08A4-'+existing[0] if existing else None))

short = [1, 3, 6, 8, 13, 23]
assert len(rows)==24 and sum(row['old'] is None for row in rows)==20
encode(root/'白银-08C2-先听六段.mp3',np.concatenate([clips[i] for i in short]))
meta = folder/'听选与出处.json'
meta.write_text(json.dumps(dict(clips=rows,short=short,
    credit='两份无配乐录屏，按早期中文配音线索选取，未逐句核验演员。标题、听者分类与旁注为整理者所写。剪辑保持原速，调整音量及首尾淡入淡出。'),ensure_ascii=False,indent=2))
with zipfile.ZipFile(folder.with_suffix('.zip'),'w',compression=zipfile.ZIP_DEFLATED) as z:
    for path in [meta]+[folder/r['file'] for r in rows]:z.write(path,path.name)
with zipfile.ZipFile(folder.with_suffix('.zip')) as z:assert z.testzip() is None and len(z.namelist())==25
print(len(rows), round(sum(map(len,clips.values()))/rate,2),round(sum(len(clips[i]) for i in short)/rate,2))
