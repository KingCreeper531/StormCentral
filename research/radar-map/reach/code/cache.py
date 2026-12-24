"""Saves the table of all points once, so tests start in seconds. python3 cache.py <name> <sets>"""
import pickle,sys; from lab2 import *
L=Lab(tuple(sys.argv[2].split(","))); T=L.S.T
for x in L.FR: x.X={k:x.X[k] for k in("row","val")}; x.ra=x.pt=None; x.sat=None
pickle.dump(dict(M=L.M,cols=L.cols,y=L.y,fi=L.fi,st=L.st,case=L.case,cut=L.cut,w=L.w,v1=L.v1,ids=[x.id for x in L.FR],f=[x.f for x in L.FR],ns=[x.ns for x in L.FR],n=[x.n for x in L.FR],la=[x.la for x in L.FR],lo=[x.lo for x in L.FR],noaa=[x.noaa for x in L.FR]),open(H+f"/../data/{sys.argv[1]}.pkl","wb"),4); print(len(L.FR),"moments saved")
