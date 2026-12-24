"""Does NOAA's map use the airport radars (TDWR)? Its own height layer says how high above the ground the value shown was measured (bottom of the beam).
At an airport radar's own door an airport radar would give about 0 km; the nearest NEXRAD gives what the earth's curve says. python3 tdwr.py YYYYmmdd-HH"""
import sys,os,struct,json,math,numpy as np
H=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,H+"/../../../t"); from s3 import *; from mrms import read
Q=json.load(open(H+"/../radars.json")); sa=np.array([[r[2],r[3],r[4]] for r in Q],float); KA=4/3*6371.; hour=sys.argv[1]; os.makedirs(H+"/../tmp/h",exist_ok=True)
def km(la,lo,A,B): return 12742*np.arcsin(np.sqrt(np.sin(np.radians(A-la)/2)**2+np.cos(np.radians(la))*np.cos(np.radians(A))*np.sin(np.radians(B-lo)/2)**2))
k=ls(MR,f"CONUS/SeamlessHSRHeight_00.00/{hour[:8]}/MRMS_SeamlessHSRHeight_00.00_{hour}")[0]; p=H+"/../tmp/h/h.gz"; open(p,"wb").write(get(MR+"/"+k[0])); v,o=read(p); os.remove(p); print(k[0])
D=f"{hour[:4]}_{hour[4:6]}_{hour[6:8]}_{hour[9:11]}"; r=[]
for t in "BOS BWI CLT CMH CVG DAL DAY DCA DEN DFW DTW EWR FLL HOU IAD IAH IDS JFK LAS LVE MCI MCO MDW MEM MIA MKE MSP OKC ORD PBI PHL PHX PIT RDU SDF SLC TPA TUL".split():
    f=ls(L3,f"{t}_TZL_{D}")
    if not f: continue
    b=get(L3+"/"+f[0][0]); i=b.index(b"\r\r\n",20)+3; la,lo,ft=struct.unpack(">iih",b[i+20:i+30]); la/=1000; lo/=1000
    d=km(la,lo,sa[:,0],sa[:,1]); g=ft*.3048/1000-.02; h=sa[:,2]/1000+.02+d*d/(2*KA)-g; m=int(np.argmin(np.where(h<0,9,h)))
    q=[]
    for R_ in(2,4,6):
        for a in range(0,360,30): j=int(round((o["lat1"]-la-R_/111.2*math.cos(math.radians(a)))/o["di"])); n=int(round((lo+R_/111.2/math.cos(math.radians(la))*math.sin(math.radians(a))-o["lon1"])/o["di"])); q.append(v[j,n])
    q=[x for x in q if x>-1]
    if q: r.append((t,float(d.min()),float(h[m]),float(np.median(q))))
far=[x for x in r if x[1]>=40]; print(len(r),"airport radars on the air,",len(far),"of them 40 km and more from a NEXRAD (nearer ones can't tell the two apart)")
print("name, km to nearest NEXRAD, height expected from a NEXRAD, height NOAA states (an airport radar would be 0.00 to 0.04)"); print("; ".join(f"{a} {b:.0f} km {c:.2f} {e:.2f}" for a,b,c,e in sorted(far,key=lambda x:-x[1])))
print("NOAA's height is under half of what a NEXRAD gives at",sum(e<c/2 for a,b,c,e in far),"of",len(far),"| link with the NEXRAD height %.3f"%np.corrcoef([x[2] for x in far],[x[3] for x in far])[0,1],"| middle of NOAA minus NEXRAD %.2f km"%np.median([x[3]-x[2] for x in far]))
