"""Trains the chosen cleaner on all tuning storms and writes it as plain lists for the server. python3 export.py <table> <columns name> <trees> <leaves> <rate> <out>"""
import os; os.environ["OMP_NUM_THREADS"]="1"
import pickle,numpy as np
def flat(g,cols):
    F=dict(features=cols,base=float(np.ravel(g._baseline_prediction)[0]),roots=[],f=[],t=[],l=[],r=[],m=[])
    for it in g._predictors:
        z=it[0].nodes; o=len(F["f"]); F["roots"].append(o)
        for q in z:
            leaf=bool(q["is_leaf"]); F["f"].append(-1 if leaf else int(q["feature_idx"])); F["t"].append(round(float(q["value"] if leaf else q["num_threshold"]),5)); F["l"].append(o+int(q["left"])); F["r"].append(o+int(q["right"])); F["m"].append(int(q["missing_go_to_left"]))
    return F
if __name__=="__main__":
    from m5 import *
    cc=[k for k in sets[sys.argv[2]]]; e,lv,lr=int(sys.argv[3]),int(sys.argv[4]),float(sys.argv[5]); q=L.sub(); g=HG(max_iter=e,learning_rate=lr,max_leaf_nodes=lv,min_samples_leaf=40,l2_regularization=5.,random_state=0,early_stopping=False).fit(L.M[:,[c.index(k) for k in cc]][q],L.y[q],sample_weight=L.w[q]); json.dump(flat(g,cc),open(sys.argv[6],"w")); print(len(cc),"features",e,"trees, kB",os.path.getsize(sys.argv[6])/1e3); pickle.dump((cc,g),open(sys.argv[6].replace(".json",".pkl"),"wb"))
