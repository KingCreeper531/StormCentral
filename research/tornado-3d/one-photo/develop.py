"""From raw light to a picture as slide film would show it: exposure, film curve, a little glow and grain."""
import numpy as np, cv2
def meter(x): y = x[::4, ::4] @ np.array([.3, .6, .1]); return (.445 / (np.quantile(y, .5) ** .6 * np.quantile(y, .9) ** .4)) ** .64
def develop(x, ex=1., seed=0, grain=.02):
    H, W = x.shape[:2]; toe, punch = np.interp(ex, [1, 3], [.05, .022]), np.interp(ex, [1, 4], [0, .45]); x = x * ex; x = x * .94 + cv2.GaussianBlur(x, (0, 0), W / 70) * .06
    l = x @ np.array([.3, .6, .1], np.float32); x = x * (l / (l + toe))[..., None] # slide film loses what's dark
    y = np.clip(1.12 * x / (1 + x), 0, 1) ** (1 / 2.2); y = y * (1 - punch) + punch * np.clip(y * y * (3 - 2 * y) * 1.22, 0, 1)
    g = np.random.default_rng(seed).normal(0, 1, (H, W, 3)).astype(np.float32); g = cv2.GaussianBlur(g, (0, 0), .8 * W / 1280 + .25); g /= g.std(); g = g * .4 + g.mean(-1, keepdims=True)
    return (np.clip(y + g * grain * (1.1 - y) * np.clip(y * 3 + .2, 0, 1), 0, 1) * 255).astype(np.uint8)
