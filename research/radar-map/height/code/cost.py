import json
p=json.load(open("../data/replay_a_plain.json")); s=json.load(open("../data/replay_a_stormy.json")); print({k:v for k,v in p.items() if not isinstance(v,(list,dict))}); print({k:v for k,v in s.items() if not isinstance(v,(list,dict))}); print(open("../data/hour_feed.json").read()[:600])
