import sys,importlib.util,numpy as np; sys.path.insert(0,'.')
def load(p,n): s=importlib.util.spec_from_file_location(n,p); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
a=load('s2/second.py','a').R2('ar/places.json','ar/open2.npz'); b=load('tr/second.py','b').R2('ar/places.json','ar/open2.npz')
for v in(0,1): x,y=[R.rec2(v,mid='median',cap=2,agree=(.6,.8)) for R in(a,b)]; print('same as the second recipe',np.array_equal(x,y,equal_nan=True))
