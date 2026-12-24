# same tiles: CARTO's address vs a byte range in the world file (on Cloudflare). One kept-open HTTP/2 connection each, 6 at a time like a browser.
import json, math, random, subprocess, urllib.request, sys, statistics as st
from pmtiles.tile import deserialize_header, deserialize_directory, find_tile, zxy_to_tileid
U='https://build.protomaps.com/20261223.pmtiles'; C='https://tiles.basemaps.cartocdn.com/v/20261118-01/vectortiles/carto.streets/v2'
def rng(a,n):
    r=urllib.request.Request(U,headers={'Range':f'bytes={a}-{a+n-1}','User-Agent':'pmtiles-sample/1.0'})
    with urllib.request.urlopen(r,timeout=60) as f: return f.read()
h0=rng(0,16384); H=deserialize_header(h0[:127]); root=deserialize_directory(h0[H['root_offset']:H['root_offset']+H['root_length']]); cache={}
def where(z,x,y):
    t=zxy_to_tileid(z,x,y); d=root
    for _ in range(4):
        e=find_tile(d,t)
        if e is None: return None
        if e.run_length: return H['tile_data_offset']+e.offset,e.length
        if e.offset not in cache: cache[e.offset]=deserialize_directory(rng(H['leaf_directory_offset']+e.offset,e.length))
        d=cache[e.offset]
def tile(lat,lon,z):
    n=2**z; x=int((lon+180)/360*n); y=int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n); return x,y

def pick(name,box,zs,n):
    s=[]; seen=set()
    while len(s)<n:
        z=random.choice(zs); x,y=tile(random.uniform(box[1],box[3]),random.uniform(box[0],box[2]),z)
        if (z,x,y) in seen: continue
