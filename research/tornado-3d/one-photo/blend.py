"""blend.py old new out: two sets of raw pictures of the same film, before and after `fill_slope`. While the camera stands still the tornado covers the old sky's smear; as it moves off, the clean sky takes over within a third of a second (blended in linear light)."""
import os, sys, numpy as np
O, N, R = sys.argv[1:4]; os.makedirs(R, exist_ok=True)
s=lambda x:x*x*(3-2*x)
for k in range(408):
    o=f'{O}/{k:04d}.raw'; n=f'{N}/{k:04d}.raw'; r=f'{R}/{k:04d}.raw'
    if os.path.exists(r): os.unlink(r)
    j=min(k,407-k)
    if not os.path.exists(n): os.link(o,r); continue
    w=float(s(np.clip((j-23)/9,0,1))); (np.fromfile(o,np.float32)*(1-w)+np.fromfile(n,np.float32)*w).astype(np.float32).tofile(r)
