"""The camera's way: from the photographer's place once round the tornado. path.py photo.json frames seconds [every how many] > lines for ./one"""
import json, math, os, sys
import cv2
S = json.load(open(sys.argv[1])); n, sec = int(sys.argv[2]), float(sys.argv[3]); step = int(sys.argv[4]) if len(sys.argv) > 4 else 1
w = cv2.imread(S["photo"]).shape[1]; D = w / 2 / math.tan(math.radians(S["fov"] / 2)) * S["m_per_px"]; ox = (w / 2 - S["foot_col"]) * S["m_per_px"] # how far away, and how far beside the middle of the picture
TILT = S["pitch"] - S.get("show_ground", 0)
os.makedirs("r", exist_ok=True)
s = lambda x: x * x * (3 - 2 * x)
if sec == 0: # one moment, from n places all the way round, to be turned by hand
    for i in range(n): # at the back the camera stands higher, so that the fields can be seen
        az = 2 * math.pi * i / n; k = max(math.cos(az), 0) ** 6; d = D * 1.02; f = ox * k; h = 2 + 48 * math.sin(az / 2) ** 2; q = math.radians(TILT - 1.5 * (1 - k)) - math.atan2(h - 2, d) * .8
        print(f"r/{i:04d}.raw 2 {-d * math.sin(az) if i else 0:.2f} {-d * math.cos(az) if i else -D:.2f} {h:.2f} {f * math.cos(az):.2f} {-f * math.sin(az):.2f} {h + D * math.tan(q):.2f} {S['fov'] + 3:.2f} {i}")
    sys.exit()
for i in range(0, n, step):
    u = i / (n - 1); t = u * sec; w = min(max((t - 1.0) / (sec - 2.0), 0), 1); w = w + (s(w) - w) * .35; az = 2 * math.pi * w; near = math.sin(math.pi * w) ** 1.0
    d = D - 170 * near; h = 2 + 48 * math.sin(math.pi * w) ** 2; k = max(math.cos(az), 0) ** 6; cx, cy = -d * math.sin(az), -d * math.cos(az)
    px = math.radians(.10) * (math.sin(t * 2.1) + .6 * math.sin(t * 5.3 + 1)); py = math.radians(.07) * (math.sin(t * 2.7 + 2) + .5 * math.sin(t * 6.1)) # held by hand
    tx, ty = ox * k * math.cos(az), -ox * k * math.sin(az); p = math.radians(TILT - 1.5 * (1 - k)) + py - math.atan2(h - 2, d) * .8; dx, dy = tx - cx, ty - cy; a = math.atan2(dx, dy) + px; r = math.hypot(dx, dy)
    print(f"r/{i:04d}.raw {2 + t:.4f} {cx:.2f} {cy:.2f} {h:.2f} {cx + r * math.sin(a):.2f} {cy + r * math.cos(a):.2f} {h + r * math.tan(p):.2f} {S["fov"] + 7 * near:.2f} {i}")
