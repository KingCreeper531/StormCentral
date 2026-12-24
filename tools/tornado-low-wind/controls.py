"""
Controls for the gate: the same columns without matching on the chance, and two traps.   python controls.py <places> <columns> <list of days>
"""
import sys

import gate as G
ds=open(sys.argv[3]).read().split(); N=['v_srh500','v_srh1','v_sh500','v_angle']
q=G.read(sys.argv[1], sys.argv[2],ds,N,'blend',0.0)
a=q.copy(); a['bin']=0
G.show(a,N,'CONTROL, not matched, every place with rotation')
b=q[q.blend>=.01].copy(); m=b.copy(); m['bin']=0; G.show(m,N,'CONTROL, not matched, chance of 0.01 and more')
G.show(b[b._have>30],N,'TRAP: radar more than 30 km away')
k=b[~b.y|(b.minutes_to_it>=10)]; G.show(k,N,'TRAP: tornado 10 to 30 min ahead')
