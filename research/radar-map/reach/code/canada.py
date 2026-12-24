"""Canadian radars near the border (positions from memory, each confirmed by a low point in NOAA's own height layer, Apr 5 and Dec 23, 2026: so NOAA's map uses them).
Where in the US would one see lower than every US radar?"""
import json,gzip,math,os,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); Q=json.load(open(H+"/../../stick/radars.json")); KA=4/3*6371.; e=math.radians(.5)
CA=[("Aldergrove",49.02,-122.49,110),("Silver Star",50.37,-119.06,1900),("Schuler",50.31,-110.20,760),("Strathmore",51.21,-113.40,980),("Bethune",50.57,-105.18,580),("Foxwarren",50.55,-101.09,520),("Woodlands",50.15,-97.78,270),("Dryden",49.86,-92.80,410),("Montreal River",47.25,-84.60,540),("Britt",45.79,-80.53,200),("Exeter",43.37,-81.38,300),("King City",43.96,-79.57,360),("Franktown",45.04,-76.12,140),("Blainville",45.71,-73.86,80),("Villeroy",46.45,-71.91,130),("Val d'Irene",48.48,-67.60,700),("Chipman",46.22,-65.70,60)]
def km(la,lo,A,B): return 12742*np.arcsin(np.sqrt(np.sin(np.radians(A-la)/2)**2+np.cos(np.radians(la))*np.cos(np.radians(A))*np.sin(np.radians(B-lo)/2)**2))
def h(la,lo,A,B,ev,most): k=km(la,lo,A,B); return np.where(k<most,ev/1000+KA*math.cos(e)/np.cos(e+k/KA)-KA,99.)
def low(la,lo): return np.min([h(la,lo,s[2],s[3],s[4]+22,455) for s in Q],0),np.min([h(la,lo,c[1],c[2],c[3]+20,240) for c in CA],0)
if __name__=="__main__":
    P=json.load(gzip.open(H+"/../../stick/places.json.gz")); la=np.array([p["lat"] for p in P.values()]); lo=np.array([p["lon"] for p in P.values()]); u,c=low(la,lo); m=c<u; print("US stations where a Canadian radar would see lower:",int(m.sum()),"of",len(la),"; lower by 0.5 km and more:",int((u-c>.5).sum()),"; by 1 km and more:",int((u-c>1).sum()),"; middle gain km %.1f"%np.median((u-c)[m]))
    print(sorted([(k,round(float(a),1),round(float(b),1)) for k,a,b in zip(P,u,c) if a-b>1],key=lambda x:x[2]-x[1])[:20])
