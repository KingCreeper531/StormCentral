"""The estimate's models trained on every tuning storm. python3 final_e.py B"""
from final import *; from est import E
M={}
for nm in("radar too","sat+light+forecast"):
    cc=E[nm]; q=L.sub(); M[nm]=dict(cols=cc,pe={"radar too":.936,"sat+light+forecast":.957}[nm],model=HG(max_iter=100,learning_rate=.1,max_leaf_nodes=15,min_samples_leaf=40,l2_regularization=5.,random_state=0,early_stopping=False).fit(L.M[:,[c.index(k) for k in cc]][q],L.y[q],sample_weight=L.w[q])); print(nm,len(cc))
pickle.dump(M,open(H+"/../data/final_e.pkl","wb"))
