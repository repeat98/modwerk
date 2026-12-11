import numpy as np, math
def fit(fn, lo, hi, deg, fix0=None, n=4000):
    # Chebyshev-node least squares, optionally with p(lo)=fix0 (fit q in p = fix0 + (x-lo)*q)
    k = np.arange(n); x = (lo+hi)/2 + (hi-lo)/2*np.cos(np.pi*(k+0.5)/n)
    y = fn(x)
    if fix0 is not None:
        A = np.stack([(x-lo)*(x-lo)**j for j in range(deg)],1)
        c,*_ = np.linalg.lstsq(A, y-fix0, rcond=None)
        # iterate a few rounds of weighting to approach minimax
        for it in range(30):
            e = A@c - (y-fix0); w = 1+np.abs(e)/np.abs(e).max()*4
            c,*_ = np.linalg.lstsq(A*w[:,None], (y-fix0)*w, rcond=None)
        return [fix0]+list(c)
    A = np.stack([(x-lo)**j for j in range(deg+1)],1)
    c,*_ = np.linalg.lstsq(A,y,rcond=None); return list(c)
def ev32(c, t):
    t = np.float32(t); r = np.float32(c[-1])
    for a in reversed(c[:-1]): r = np.float32(r*t + np.float32(a))
    return r
for deg in (5,6,7):
    c = fit(np.log2, 1.0, 2.0, deg, fix0=0.0)
    t = np.linspace(0,1,200001,dtype=np.float32)
    err = np.max(np.abs(ev32(c,t).astype(np.float64) - np.log2(1+t.astype(np.float64))))
    print("log2 deg",deg,"maxerr bits",err, "p(1)-1:", float(ev32(c,np.float32(1.0)))-1)
    if deg==6: LOG=c
for deg in (4,5,6):
    c = fit(lambda x: 2.0**x, 0.0, 1.0, deg, fix0=1.0)
    t = np.linspace(0,1,200001,dtype=np.float32)
    rel = np.max(np.abs(ev32(c,t).astype(np.float64)/2.0**t.astype(np.float64)-1))
    print("exp2 deg",deg,"max rel err",rel, "p(1)-2:", float(ev32(c,np.float32(1.0)))-2)
    if deg==5: EXP=c
print("LOG", [repr(float(np.float32(a))) for a in LOG])
print("EXP", [repr(float(np.float32(a))) for a in EXP])
for fs in (48000.0, 44100.0):
    co = lambda ms: 1.0-math.exp(-1.0/(fs*ms*1e-3))
    print(fs, "cF_up", repr(float(np.float32(co(0.5)))), "c50", repr(float(np.float32(co(50.0)))),
          "c500", repr(float(np.float32(co(500.0)))), "r", repr(float(np.float32(math.exp(-1.0/(fs*10e-3))))),
          "1/(fs*5ms)", repr(float(np.float32(1.0/(fs*5e-3)))))
print("log2(10)/127", repr(float(np.float32(math.log2(10)/127))), "log2e", repr(float(np.float32(math.log2(math.e)))))
