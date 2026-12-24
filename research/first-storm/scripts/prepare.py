"""Wet/dry classes, edge distance and rain for every day, once."""
import glob, os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from multiprocessing import Pool
from lib import *
ds = sorted(p[-12:-4] for p in glob.glob(f'{RAW}/rain/rain_*.npz')); ds = [d for d in ds if len(d) == 8]
T = (('c', np.int8), ('e', np.uint8), ('r', np.float16))
def one(i):
    g = ground(ds[i]); M = {n: np.memmap(f'{RAW}/ground_{n}.bin', t, 'r+', shape=(len(ds), NY, NX)) for n, t in T}
    if g is None: M['c'][i] = -1; return
    M['c'][i] = g[0]; M['e'][i] = np.clip(np.rint(g[1]), 0, 255); M['r'][i] = g[2]
if __name__ == '__main__':
    for n, t in T: np.memmap(f'{RAW}/ground_{n}.bin', t, 'w+', shape=(len(ds), NY, NX))
    open(f'{RAW}/ground.txt', 'w').write(' '.join(ds))
    with Pool(4) as p: list(p.imap_unordered(one, range(len(ds)), 8))
    print(len(ds))
