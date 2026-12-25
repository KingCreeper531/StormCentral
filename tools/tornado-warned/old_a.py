"""
The old network A (tornado-ahead/nets2) on the gate's rows. Its first chance is the join's line here: inside a pair both have nearly the same.

  python old_a.py <gate folder>/a          after tornado-ahead/read.py has read its looks
"""
import glob
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tornado-ahead"))
import learn as L  # noqa: E402

if __name__ == "__main__":
    import torch

    torch.set_num_threads(4)
    folder = sys.argv[1]
    m, x, at = L.moments(folder)
    q, side, km = L.numbers(m, at), L.beam(m), ((m.km.to_numpy(float) - 75) / 40).astype(np.float32)
    z = []
    for f in sorted(glob.glob(f"{HERE}/../tornado-ahead/nets2/A?.pt")):
        net = L.network(18, 4)
        net.load_state_dict(torch.load(f))
        z.append(L.predict(net, x, at, q, side, km, 3))
    assert len(z) == 5
    m.assign(A=np.mean(z, 0))[["day", "id", "t", "A"]].to_parquet(f"{folder}/scores-a.parquet")
    print(len(m), "rows scored")
