"""The photo's marked edges (pixels) to metres: shape.txt has height, core left/right, sheath left/right;
scene.txt the cloud base and the dust at the foot."""
import json, sys, numpy as np
S = json.load(open(sys.argv[1])); m = S["m_per_px"]; g = S["ground_row"]; ax = S["foot_col"]
z = lambda t: [(g - y) * m for y, *_ in t][::-1]; c, s = S["core"], S["sheath"]; Z = np.arange(0, (g - s[0][0]) * m, 20.)
f = lambda t, i: np.interp(Z, z(t), [(r[i] - ax) * m for r in t][::-1])
np.savetxt("shape.txt", np.c_[Z, f(c, 1), f(c, 2), f(s, 1), f(s, 2)], fmt="%.1f")
open("scene.txt", "w").write("\n".join([str(S["cloud_base_m"])] + [" ".join(map(str, d)) for d in S["dust_m"]] + [" ".join(map(str, [S.get("grid", 1), S.get("own_cloud_base", 1), S.get("dust_thick", 1), S.get("things", 46), S.get("fade_m", 0), *S.get("light", [1.17, .97, .62]), S.get("sheath_thick", 1), S.get("cloud_white", 1), S.get("zoom", 1), *S.get("cloud_colour", [1, 1, 1]), S.get("funnel_from", 0), *S.get("dust_light", [1, 1, 1]), *S.get("dust_fades", [0, 0]), *S.get("sky_change", [.997, .9999])]))]) + "\n")
