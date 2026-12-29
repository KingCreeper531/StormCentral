"""Made-up storms only: what does a new number bring that wins X of 100 pairs at the same chance?
Chances p = sigmoid(N(mu, s)); the 'marks' are the K highest. mu, s are set so that 41 of 100 marks are right and
25 of 100 tornado storms are marked. The new number is normal, d apart, independent of p, and joined perfectly."""
import numpy as np
from scipy.stats import norm
from scipy.optimize import minimize
r = np.random.default_rng(1); n = 3_000_000; z = r.standard_normal(n); u = r.random(n); e = r.standard_normal(n)
K = int(n / 150 * 2.7)                                    # 150 storms a day, 2.7 marks a day
def top(l, y): i = np.argpartition(-l, K)[:K]; return y[i].sum()
def base(q):
    p = 1 / (1 + np.exp(-(q[0] + q[1] * z))); i = np.argpartition(-p, K)[:K]; return p[i].mean(), p[i].sum() / p.sum()
f = lambda q: (base(q)[0] - .41) ** 2 + (base(q)[1] - .25) ** 2
q = min((minimize(f, x0, method='Nelder-Mead', options=dict(maxiter=60)) for x0 in ((-5, 1.5), (-4, 1.2))), key=lambda o: o.fun).x
l = q[0] + q[1] * z; y = u < 1 / (1 + np.exp(-l)); b = top(l, y)
print('made-up base: right of 100', round(100 * b / K, 1), 'found of 100', round(100 * b / y.sum(), 1))
for a in (52, 55, 58, 61, 64, 67, 70, 75):
    d = norm.ppf(a / 100) * 2 ** .5; x = e + d * y
    t = top(l + d * x - d * d / 2, y); print(a, 'of 100 pairs ->', f'{100 * (t - b) / K:+.1f} right of 100 marks, {100 * (t - b) / y.sum():+.1f} of 100 tornado storms more')
