"""Network A's score at the tightness gate's marks, each from the network that hasn't learned from its fold.  python tight_a.py <folder> <networks>  → a.parquet"""
import sys

import numpy as np
import torch

import base as B
import learn as L

folder, nets = sys.argv[1:]
torch.set_num_threads(4)
m, x, at = L.moments(folder)
q, side, km = L.numbers(m, at), L.beam(m), ((m.km.to_numpy(float) - 75) / 40).astype(np.float32)
f, z = m.day.map(B.fold).to_numpy(), np.full(len(m), np.nan)
for k in range(5):
    net = L.network(18, 4)
    net.load_state_dict(torch.load(f"{nets}/A{k}.pt"))
    i = f == k
    z[i] = L.predict(net, x, at[i], q[i], side[i], km[i], 3)
m.assign(A=z)[["day", "storm", "t", "A"]].to_parquet(f"{folder}/a.parquet")
print(len(m), "scored")
