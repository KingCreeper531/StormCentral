# The app's own view grid, for scoring.
import sys,os,re,gzip,random,json,urllib.request,datetime as dt,numpy as np
R=6378137; W=2*np.pi*R
SIZE={'desktop':(1000,700),'phone':(390,480)}
def grid(lat,lon,size):
  mpp=W/512/64; w,h=size
  x=R*np.radians(lon); y=R*np.log(np.tan(np.pi/4+np.radians(lat)/2))
  ww=w*mpp*1.3; hh=h*mpp*1.3   # the app's view plus 15% each side
  s=768/max(ww,hh); W_,H_=round(ww*s),round(hh*s)
  return dict(west=x-ww/2,east=x+ww/2,south=y-hh/2,north=y+hh/2,width=W_,height=H_)
