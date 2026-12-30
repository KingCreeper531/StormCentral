# the side lines of the one count, with the limits the count itself had (in result.txt they ran on the narrow ones, by mistake)
import sys;sys.argv=['x','count','b_p3_change','--wide']
from count import *
m='b_p3_change';o=over;p=lambda **k:pairs(A,wide=1.5,**k)
show('all, as counted',A,p(),m)
show('no storm within 20 km of the microphone',A,p(cas=~o,ctl=~o),m);show('storm within 20 km',A,p(cas=o,ctl=o),m)
show('controls with a hail or wind report',A,p(ctl=A.rep),m)
show('EF1 and stronger',A,p(cas=A.mag>=1),m);show('EF2 and stronger',A,p(cas=A.mag>=2),m)
for l,h in((0,15),(15,30),(30,50)): show(f'{l} to {h} km',A,p(cas=(A.dist>=l)&(A.dist<h)),m)
