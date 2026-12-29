"""The sky dome: in the photo's direction the photo's own sky (funnel, poles and wires taken out), everywhere else clouds
of our own in the photo's colours. Writes sky.f32 (el rows from 0 to 90 degrees, az columns from -180 to 180, linear light)."""
import json, os, sys
import numpy as np, cv2
S = json.load(open(sys.argv[1])); W, H = 4096, 1024
im = cv2.cvtColor(cv2.imread(S["photo"]), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
h, w = im.shape[:2]
im = cv2.fastNlMeansDenoisingColored((im * 255).astype(np.uint8), None, S.get("denoise", 5), 9, 5, 15).astype(np.float32) / 255
def inv(x): # out of the slide film's steep curve: shadows are lost there, lights open up
    x = np.clip(x, 0, .985); return (x ** 2.2) / (1.12 - x ** 2.2)
wm = np.zeros((h, w), np.uint8)
for a, b, t in S.get("wires", []): cv2.line(wm, tuple(a), tuple(b), 255, t)
im = cv2.inpaint((im * 255).astype(np.uint8), wm, 4, cv2.INPAINT_TELEA).astype(np.float32) / 255; lin = inv(im)
Y = lambda x: x @ np.array([.3, .6, .1], np.float32)
stain = S.get("stained_left", 0) # so many columns at the left where the old film has gone off colour: they get the colour of what's beside them
if stain:
    ref = lin[:, stain:stain + 70].mean(1, keepdims=True); ref = cv2.GaussianBlur(ref / np.maximum(Y(ref), 1e-4)[..., None], (0, 0), sigmaX=.01, sigmaY=12).reshape(h, 1, 3); m_ = np.clip((stain - np.arange(w)) / (stain * .5), 0, 1)[None, :, None].astype(np.float32); lin = lin * (1 - m_) + Y(lin)[..., None] * ref * m_
mask = np.zeros((h, w), np.uint8)
for poly in S["not_sky"]: cv2.fillPoly(mask, [np.array(poly, np.int32)], 255)
keep = (mask == 0).astype(np.float32)
def fill(x, k): # from coarse to fine: what's masked takes the mean of what's round it
    out = np.zeros_like(x); have = np.zeros(k.shape, np.float32)
    for s in (3, 6, 12, 25, 50, 100, 200):
        n = cv2.GaussianBlur(x * k[..., None], (0, 0), s); d = cv2.GaussianBlur(k, (0, 0), s); ok = np.clip(d * 6, 0, 1) * (1 - have)
        out += n / np.maximum(d, 1e-4)[..., None] * ok[..., None]; have += ok
    return x * k[..., None] + (1 - k[..., None]) * out / np.maximum(have, 1e-3)[..., None]
gap = 1 - keep; filled = np.exp(fill(np.log(np.maximum(lin, .003)), keep) - S.get("gap_dark", .22) * cv2.GaussianBlur(gap, (0, 0), 12)[..., None] * gap[..., None]); KEEP0 = keep.copy() # in steps of brightness, as the eye sees it, else the fill gets too bright
if "fill_slope" in S: # behind the tornado the cloud's lower edge goes straight on from one side to the other (so steep), else its dust stays in the sky as a second, smeared tornado
    m0 = np.zeros((h, w), np.uint8); cv2.fillPoly(m0, [np.array(S["not_sky"][0], np.int32)], 255); m0 = cv2.dilate(m0, np.ones((9, 9))); X_, Y_ = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32)); sh = S["fill_slope"] * (X_ - np.where(m0)[1].mean()).astype(np.float32)
    turn = lambda x, k: cv2.remap(x, X_, Y_ + k * sh, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); a_ = turn(np.log(np.maximum(filled, .003)).astype(np.float32), 1); b_ = turn(m0.astype(np.float32), 1) > 20; c_ = a_.copy()
    for r_ in range(h):
        on = np.where(b_[r_])[0]
        if len(on): l_, e_ = on[0], on[-1]; t_ = np.linspace(0, 1, e_ - l_ + 1)[:, None]; t_ = t_ * t_ * (3 - 2 * t_); c_[r_, l_:e_ + 1] = a_[r_, max(l_ - 9, 0):max(l_, 1)].mean(0) * (1 - t_) + a_[r_, e_ + 1:e_ + 10].mean(0) * t_
    c_ = np.where(b_[..., None], cv2.GaussianBlur(c_, (0, 0), 2), c_); s_ = cv2.GaussianBlur(m0.astype(np.float32) / 255, (0, 0), 3)[..., None]; filled = np.exp(np.log(np.maximum(filled, .003)) * (1 - s_) + turn(c_, -1) * s_).astype(np.float32)
big = np.zeros((h, w), np.uint8) # small things (poles, a flying board) are simply filled in; only behind the funnel our own clouds take over
for i, poly in enumerate(S["not_sky"]):
    if i not in S.get("small", []): cv2.fillPoly(big, [np.array(poly, np.int32)], 255)
keep = (big == 0).astype(np.float32); PAD = int(w * .36); inner = filled.astype(np.float32); filled = cv2.copyMakeBorder(inner, PAD, 0, PAD, PAD, cv2.BORDER_REFLECT); xx, yy = np.meshgrid(np.arange(w + 2 * PAD), np.arange(h + PAD)); past = np.clip(np.maximum.reduce([PAD - xx, xx - PAD - w, PAD - yy]) / (PAD * .30), 0, 1)[..., None].astype(np.float32); filled = np.exp(np.log(filled) * (1 - past) + cv2.GaussianBlur(cv2.copyMakeBorder(np.log(np.maximum(cv2.GaussianBlur(inner, (0, 0), 7), .003)), PAD, 0, PAD, PAD, cv2.BORDER_REPLICATE), (0, 0), 16) * past); # past the frame only its broad light and dark, so that no cloud shows twice
keep = cv2.copyMakeBorder(keep, PAD, 0, PAD, PAD, cv2.BORDER_REFLECT) # mirrored a little past its frame, to fade out there
soft = cv2.erode(keep, np.ones((13, 13))); soft = cv2.GaussianBlur(soft, (0, 0), 7)
# ---- our own clouds (dome.cpp) in the photo's colours: how bright a spot is decides its colour, as in the photo
dome = np.fromfile("dome.f32", np.float32).reshape(H, W, 3); lo_ = 17; g_ = cv2.GaussianBlur(np.tile(dome[lo_ + 8:lo_ + 20].mean(0)[None], (1, 3, 1)), (0, 0), 90)[:, W:2 * W]; t_ = np.clip((np.arange(60) - lo_) / 40, 0, 1)[:, None, None]; t_ = t_ * t_ * (3 - 2 * t_); dome[:60] = g_ * (1 - t_) + dome[:60] * t_; az = (np.arange(W) + .5) / W * 360 - 180; el = (np.arange(H) + .5) / H * 90; A, E = np.meshgrid(np.radians(az), np.radians(el))
KEEP0[:, :stain] = 0; px = lin[KEEP0 > 0]; o = np.argsort(Y(px)); px = px[o]; q = np.linspace(.01, .995, 60); lum = np.array([Y(px[int(max(0, (k - .02)) * len(px)):int(min(1, k + .02) * len(px)) + 1]).mean() for k in q]); pal = np.array([px[int(max(0, (k - .02)) * len(px)):int(min(1, k + .02) * len(px)) + 1].mean(0) for k in q])
yd = Y(dome); win = (np.abs(np.degrees(A) - S["yaw"]) < S["fov"] * .9) & (np.degrees(E) < 40); qd = np.quantile(yd[win], q)
lo, hi = np.log(qd), np.log(np.maximum(lum, .004)); fit = np.polyfit(lo, hi, 1); ly = np.log(np.maximum(yd, 1e-4)); L = np.where(ly < lo[0], hi[0] + (ly - lo[0]) * 1.25, np.interp(ly, lo, hi)); L = np.exp(np.minimum(L, hi[-1] + .3)); L = .0045 + L; cap = S.get('own_sky_max', 0); L = cap * (1 - np.exp(-L / cap)) if cap else L
col = np.stack([np.interp(L, np.maximum.accumulate(lum) + np.arange(60) * 1e-6, pal[:, k] / np.maximum(lum, 1e-3)) for k in range(3)], -1); dome = (dome / np.maximum(yd, 1e-4)[..., None] * .35 + col * .65) * L[..., None]
m = np.log(np.maximum(cv2.GaussianBlur(yd, (0, 0), 3), 1e-4)) - np.log(np.maximum(cv2.GaussianBlur(yd, (0, 0), 60), 1e-4)); n1 = dome
# ---- the photo on it
f = w / 2 / np.tan(np.radians(S["fov"] / 2)); yaw, pitch = np.radians(S["yaw"]), np.radians(S["pitch"]); dx, dy, dz = np.sin(A - yaw) * np.cos(E), np.cos(A - yaw) * np.cos(E), np.sin(E)
fy, fz = dy * np.cos(pitch) + dz * np.sin(pitch), -dy * np.sin(pitch) + dz * np.cos(pitch); u, v = w / 2 + f * dx / np.maximum(fy, 1e-3), h / 2 - f * fz / np.maximum(fy, 1e-3)
u, v = u + PAD, v + PAD; w2, h2 = w + 2 * PAD, h + PAD; inside = (fy > .1) & (u > 0) & (u < w2 - 1) & (v > 0) & (v < h2 - 1); U, Vv = np.where(inside, u, -9).astype(np.float32), np.where(inside, v, -9).astype(np.float32)
P = cv2.remap(filled, U, Vv, cv2.INTER_CUBIC); K = cv2.remap(soft, U, Vv, cv2.INTER_LINEAR)
edge = np.clip(np.minimum.reduce([(U - PAD * S.get('left_fade', 0)) * (1 if not S.get('left_fade') else .9), w2 - 1 - U, Vv]) / (PAD * .95), 0, 1) * inside; edge = edge * edge * (3 - 2 * edge)
e0 = cv2.GaussianBlur(edge.astype(np.float32), (0, 0), 6)
K = (K * edge)[..., None] # behind the tornado nobody knows: there it's our clouds, brought to the brightness of what's round it
low = lambda x, s: cv2.GaussianBlur(x.astype(np.float32), (0, 0), s); g = np.exp(low(np.log(np.maximum(P, 1e-3)) * K, 55) / np.maximum(low(np.repeat(K, 3, -1).astype(np.float32), 55), .02) - low(np.log(np.maximum(dome, 1e-3)) * K, 55) / np.maximum(low(np.repeat(K, 3, -1).astype(np.float32), 55), .02))
near = cv2.GaussianBlur(edge.astype(np.float32), (0, 0), 70)[..., None]; g = np.repeat(np.exp(np.log(np.maximum(g, 1e-3)).mean(-1, keepdims=True)), 3, -1); own = dome * np.clip(g, .25, 4) ** near
lq = np.log(np.maximum(lum, 1e-3)); fits = [np.polyfit(lq, pal[:, k] / np.maximum(lum, 1e-3), 2) for k in range(3)]; print("tint dark..bright", [[round(float(np.polyval(f_, t)), 2) for f_ in fits] for t in (lq[5], lq[30], lq[55])])
def film(x, k): # towards the film's own tint for that brightness (a smooth curve through the photo's sky)
    y = Y(x)[..., None]; t = np.clip(np.log(np.maximum(y, 1e-4)), lq[2], lq[-2]); return y * ((x / np.maximum(y, 1e-4)) * (1 - k) + np.concatenate([np.polyval(f_, t) for f_ in fits], -1) * k)
own = film(own, S.get("film_tint", .92)); P = np.maximum(P, .002); P = film(P, .85 * (1 - K)) # only the photo itself keeps its full colour
ly = np.log(np.maximum(Y(own), .002)); bend = lambda x, k: k * np.tanh(x / k); d_ = ly - low(ly, 40); own = own * np.exp(bend(d_ * .8, S.get('own_contrast', .7)) - d_)[..., None] # no hard white shreds
if S.get('own_soft'): own = np.exp(low(np.log(np.maximum(own, .002)), S['own_soft'])) # hides streaks of rain that look cut out
f_ = bend((d_ + 0) * .45, .28)[..., None]; e1 = edge[..., None]; behind = np.exp(low(np.log(P), 9)) * np.exp(f_) # behind the tornado: the photo's sky carried on from both sides, with faint clouds of our own
rest = np.exp(np.log(np.maximum(own, .002)) * (1 - e1) + np.log(behind) * e1); K1 = K
dome = np.exp(np.log(np.maximum(rest, .002)) * (1 - K1) + np.log(P) * K1)
np.maximum(dome, .002).astype(np.float32).tofile("sky.f32")
# ---- the same sky for whoever has left the photo's side: the black patches in the photo are dust and low cloud near the tornado, so they don't belong in the sky behind it from elsewhere
shown = lambda x: (np.clip(x * 1.12 / (1 + x), 0, 1) ** (1 / 2.2) * 255)[::-1, :, ::-1][300:].astype(np.uint8)
if os.path.exists("sky-far.f32"): os.remove("sky-far.f32")
if "far_level" in S:
    z_ = np.clip(low(edge, 30) * 3, 0, 1); ly = np.log(np.maximum(Y(dome), .002)); t_ = np.clip((S.get("far_patch", -1.5) - low(ly, 9)) / .7, 0, 1); bad = low(cv2.dilate((t_ * z_).astype(np.float32), np.ones((25, 25))), 14)[..., None]; good = np.clip(1 - bad * 1.6, 0, 1); lg = np.log(np.maximum(dome, .002)); num = sum(low(lg * good, s_) * w_ for s_, w_ in ((25, 1), (60, .1), (160, .01))); den = sum(low(np.repeat(good, 3, -1), s_) * w_ for s_, w_ in ((25, 1), (60, .1), (160, .01))); near_ = dome; dome = np.exp(lg * (1 - bad) + num / np.maximum(den, 1e-5) * bad) # filled from the clean sky round them
    if S.get("far_smooth"): # a small piece of sky in the photo: from elsewhere only its broad light is kept, spread sideways, with clouds of our own
        lg = cv2.copyMakeBorder(np.log(np.maximum(dome, .002)).astype(np.float32), 0, 0, 1024, 1024, cv2.BORDER_WRAP); dome = np.exp(cv2.GaussianBlur(lg, (0, 0), sigmaX=S["far_smooth"], sigmaY=14)[:, 1024:-1024]); edge = edge * 0
    ly = np.log(np.maximum(Y(dome), .002)); wide = cv2.copyMakeBorder(ly, 0, 0, 512, 512, cv2.BORDER_WRAP).astype(np.float32); lw = low(wide, 24)[:, 512:-512]; mid = S.get("far_level", -1.6); dn = np.minimum(lw - mid, 0); up = np.maximum(lw - mid, 0)
    dark = S.get("far_dark", .5); dark = dark + (.10 - dark) * np.clip(low(edge, 30) * 2.2, 0, 1); flat = mid + dn * dark + up * .85
    rng = np.random.default_rng(5); N = 1024; fx = np.fft.fftfreq(N)[:, None], np.fft.rfftfreq(N)[None]; fr = np.hypot(*fx); fr[0, 0] = 1; n2 = np.fft.irfft2(np.fft.rfft2(rng.normal(size=(N, N))) * fr ** -1.75 * (fr > 2.5 / N), s=(N, N)); n2 = (n2 / n2.std()).astype(np.float32) # a wide layer of cloud, seen from below: small and flat far away, large overhead
    hi_ = 1 / np.tan(np.maximum(E, np.radians(1.2)) + .035); tx, ty = hi_ * np.sin(A) * 62 + 300, hi_ * np.cos(A) * 62 + 500; far_n = sum(w_ * cv2.remap(n2, (tx * s_ % N).astype(np.float32), (ty * s_ % N).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP) for w_, s_ in ((.75, 1), (.35, 2.7))) * np.clip(np.degrees(E) / 5, .15, 1); far_n = bend(low(far_n, 1.6), 1.6) * (1 - .85 * np.clip(low(edge, 30) * 1.6, 0, 1) * (1 - bad[..., 0]))
    far = dome * np.exp(flat - lw - .15 * (ly - lw) + S.get("far_clouds", .30) * far_n)[..., None]; y_ = Y(far)[..., None]; far = y_ + (far - y_) * S.get("far_colour", 1.); np.maximum(far, .002).astype(np.float32).tofile("sky-far.f32"); dome = near_; cv2.imwrite("sky-far.png", shown(far))
o = dome * 1.12 / (1 + dome); cv2.imwrite("sky.png", (np.clip(o, 0, 1) ** (1 / 2.2) * 255)[::-1, :, ::-1][300:].astype(np.uint8))
