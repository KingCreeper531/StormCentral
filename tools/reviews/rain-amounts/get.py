import subprocess,csv,io,time,os
S="BOS:MA PVD:RI BDL:CT ALB:NY PWM:ME PIT:PA PHL:PA BWI:MD RIC:VA RDU:NC CLT:NC CHS:SC ATL:GA TLH:FL MIA:FL BHM:AL MSY:LA JAN:MS MEM:TN BNA:TN SDF:KY CVG:OH CLE:OH IND:IN ORD:IL STL:MO MCI:MO OKC:OK LIT:AR DFW:TX IAH:TX SAT:TX MSP:MN DSM:IA OMA:NE DEN:CO PHX:AZ SEA:WA PDX:OR SFO:CA".split()
def get(u):
    for k in range(3):
        r=subprocess.run(['curl','-sS','-m','280',u],capture_output=True,text=True)
        if r.returncode==0 and ',' in r.stdout[:200]: return r.stdout
        time.sleep(20)
    print('FAILED',u,r.stdout[:150],r.stderr[:150],flush=True); return ''
B='https://mesonet.agron.iastate.edu/cgi-bin/request/'
fo=open('fc.csv','w'); ob=open('ob.csv','w')
for s in S:
    st,state=s.split(':')
    for y in (2024,2025):
        t=get(f'{B}mos.py?station=K{st}&model=NBS&year1={y}&month1=1&day1=1&hour1=0&year2={y+1}&month2=1&day2=1&hour2=0&format=csv')
        n=0
        for r in csv.DictReader(io.StringIO(t)):
            if r['q06'] and r['runtime'][11:13] in('01','07','13','19'):
                fo.write(f"{st},{r['runtime'][:13]},{r['ftime'][:13]},{r['q06']},{r['p06']},{r['tmp']},{r['t06_1'] or r['t12_1']},{r['s06']}\n"); n+=1
        time.sleep(1)
        o=get(f'{B}hourlyprecip.py?network={state}_ASOS&station={st}&year1={y}&month1=1&day1=1&year2={y+1}&month2=1&day2=1&tz=UTC&lalo=0&st=0')
        m=0
        for l in o.splitlines()[1:]:
            p=l.split(',')
            if len(p)==4: ob.write(f'{st},{p[2]},{p[3]}\n'); m+=1
        print(st,y,n,m,flush=True); fo.flush(); ob.flush(); time.sleep(1)
print('DONE')
