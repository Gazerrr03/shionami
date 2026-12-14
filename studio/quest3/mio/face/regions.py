"""Head V2 vertex ownership, using the original art groups rather than a camera projection."""
import numpy as np


def eye_masks(parts):
    regions = {'iris': np.zeros(len(parts), bool)}
    for side in 'LR':
        start = f'Eye.{side} | '
        iris = np.isin(parts, [start + 'iris', start + 'glints'])
        brow = parts == start + 'brow'
        regions['iris'] |= iris
        regions['brow.' + side] = brow
        regions['lid.' + side] = np.char.startswith(parts, start) & ~brow & ~iris & (parts != start + 'sclera')
    return regions
