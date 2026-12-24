import os; os.environ["OMP_NUM_THREADS"]="1"
import runpy,lab,feat,sys
FR=lab.load(("practice","reach")); f=lambda *a,**k:FR
lab.load=f; feat.load=f
for s in("hole.py","far.py","td.py"): print("=====",s,flush=True); runpy.run_path(s,run_name="__main__")
