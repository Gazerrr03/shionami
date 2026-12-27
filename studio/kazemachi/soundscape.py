"""Mix a small, seamless sample bank for the local studio walk.

Only effects. Input takes are local recordings created for this production with
Sound. This file is not used to make the dub or to access the private originals
from the engine. Rebuilding geometry does not require the audio takes.
"""
from argparse import ArgumentParser
from pathlib import Path
import json

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt, resample_poly

from kit import WORK, ART

RATE = 24000
STEPS = (.0949, 1.4471, 2.7883, 4.1454, 5.5076, 6.6377, 7.9281)


def take(folder, name, low=54):
    rate, raw = wavfile.read(folder/(name+'.wav'))
    if rate != 48000 or raw.dtype != np.int16 or raw.shape[1] != 2:
        raise ValueError('Stereo PCM 16 at 48k required')
    x = resample_poly(raw.astype('f')/32768., 1, 2, axis=0)
    return sosfiltfilt(butter(2, low, fs=RATE, btype='highpass', output='sos'), x, axis=0)


def level(sound, db=-25):
    """Match beds by energy, leave headroom for several simultaneous sources."""
    gain = min(10.**(db/20)/np.std(sound), .82/np.max(np.abs(sound)))
    return sound*gain


def loop(folder, name, start, seconds, cross, low=54):
    raw = take(folder, name, low)
    a, n, b = round(start*RATE), int(seconds*RATE), round(cross*RATE)
    sample = raw[a:a+n+b]
    if len(sample) != n+b:
        raise ValueError(name)
    fraction = np.arange(b)[:, None] * np.pi/(2*b)
    data = sample[:n].copy()
    data[:b] = sample[:b]*np.sin(fraction) + sample[n:]*np.cos(fraction)
    return level(data)


def print_bank(folder, dest):
    deck, sheet = [], {}
    cursor = 0
    def mark(name, signal, cyclic=True):
        nonlocal cursor
        if not np.isfinite(signal).all() or abs(signal).max() > 1.:
            raise ValueError(name)
        sheet[name] = [cursor/RATE, (cursor+len(signal))/RATE, cyclic]
        deck.append(signal.astype('f'))
        cursor += len(signal)
    wind = loop(folder, 'leaves', .3, 17, 2.7, 116)
    pool = loop(folder, 'shallows', .4, 18, 2.4, 62)
    quay = loop(folder, 'nagi', 1.6, 18, 3., 67)
    mark('garden', wind)
    mark('shore', level(pool*.85 + quay*.29))
    mark('summer', loop(folder, 'evening', .9, 21, 2.8, 211))
    mark('gulls', loop(folder, 'swift', .2, 10, 1.2, 400))
    mark('market', loop(folder, 'market', .73, 13, 1.6, 110))
    mark('chime', loop(folder, 'furin', .8, 15, 1.35, 391))
    mark('bus', loop(folder, 'motor', 3., 7, 1.8, 44))
    mark('train', loop(folder, 'wheels', .26, 12, 1.7, 44))
    mark('crossing', loop(folder, 'rail', 4., 9, .98, 190))
    foot = take(folder, 'sandals', 87)
    pad = np.linspace(0., 1., 480, endpoint=False)[:, None]**2
    for i, time in enumerate(STEPS):
        p = round((time-.063)*RATE)
        data = foot[p:p+round(.364*RATE)].copy()
        data[:len(pad)] *= pad
        data[-len(pad):] *= pad[::-1]
        mark('step'+str(i), level(data, -32.), False)
    raw = np.concatenate(deck)
    dest.mkdir(parents=True, exist_ok=True)
    wavfile.write(dest/'umioto.wav', RATE, np.int16(np.rint(raw*32767)))
    (dest/'umioto.json').write_text(json.dumps(sheet, separators=(',', ':'))+'\n')
    print(len(raw)/RATE, 's,', len(sheet), 'cues, peak', np.max(np.abs(raw)))


if __name__ == '__main__':
    parser = ArgumentParser()
    parser.add_argument('--in-folder', type=Path, default=WORK/'sound')
    parser.add_argument('--to', type=Path, default=ART)
    opt = parser.parse_args()
    print_bank(opt.in_folder, opt.to)
