from dates import cases
old=[c for c in cases() if c[2] in('learn','choose')]
DAYS=[c for c in cases() if c[2]=='new']+old[::2][:41]
