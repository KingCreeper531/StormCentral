"""The fields: a public domain aerial photo (USGS, The National Map) as the ground's own colour, in linear light. fields.py photo.json"""
import json, os, sys
import numpy as np, cv2
S = json.load(open(sys.argv[1])); f = S.get("fields")
if not f: os.path.exists("fields.f32") and os.remove("fields.f32"); sys.exit()
x = cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2RGB).astype(np.float32) / 255; assert x.shape == (3072, 3072, 3), "fields: 3072 x 3072 pixels, about 2 m each"
x = x ** 2.2; g = x.mean((0, 1)); y = g @ np.array([.3, .6, .1]); x = np.maximum(x - .10 * y, .002) # the haze between the plane and the ground
x *= S.get("fields_light", .105) / (x.mean((0, 1)) @ np.array([.3, .6, .1])); x[..., 1] *= .97; x.astype(np.float32).tofile("fields.f32")
