"""PUSH PULL's design numbers and P table (push-pull.asm reads the table from `$fab1e0`).

The curves are fitted to frequency responses we measured ourselves: sine
sweeps through two software program equalizers of the passive boost-and-cut
kind, at a grid of settings, averaged. Only the fitted numbers below are
kept: no code, preset, impulse response or graphic of any product. The
filters are textbook forms: the bilinear one-pole (a shelf is
1 + (A - 1) LP, or 1 - (1 - B) HP) and Robert Bristow-Johnson's peaking
biquad (Audio EQ Cookbook).

LOW (LBA): a low shelf at CPS base x 2^RS and a broad dip above it, both
moving with the amount, as on the passive circuit when boost and cut turn
together. HIGH (HBA): a peak at KPS x 2^RP with HQ's width, and a shelf
that cuts above it by half as much, at 5 kHz (KPS 3), 10 kHz (4 to 8)
or 20 kHz (10 and up).

Table layout (words, Q23 fractions; push-pull.asm carries the offsets, verify.py checks them):
  FREQ   NF rows of (cos w, sin w, G), w = 2 pi f / FS, f = F0 x 2^(n/8), G = K/(1 + K), K = tan(w/2)
  CPSL   5 words: log2(CPS base / F0) / 16
  KPSL   7 rows of (log2(KPS x trim / F0) / 16, Q trim / 2, the group's HIGH offset as an integer word)
  LOW    11 rows (LBA 0..10) of 5: (As - 1)/16, log2(shelf corner / base)/16,
         Ad/4, 1/(2 Qd Ad)/4, log2(dip / base)/16
  HIGH   3 groups x 3 HQ rows x 11 HBA rows (0..10) of 5:
         Ap/4, 1/(2 Qp Ap)/4, log2(peak / KPS)/16, 1 - B, log2(shelf corner / F0)/16
  TUBE   9 rows (TUBE 0, 16, .., 128) of 3: d/16, d b, N/2
As is the low shelf's gain, B the high shelf's; Ad and Ap are the Cookbook's A
(10^(dB/40)) of the dip and the peak. A is blended between rows and squared each call (blending A^2 - 1 overshot between rows).
Each band is y = x + (A^2 - 1) BP(x), BP the
peaking biquad's band-pass part normalised to 1 at its centre, so no coefficient
grows with the gain. The TUBE curve is F(u) = u - u^3/3 on u = d (x + b), x at full
scale, limited to [-1, 1); out (F(u) - F(d b)) N, N = 1/(d (1 - (d b)^2)).
"""
import math

FS = 44100.0
Q = 1 << 23
F0 = 12.0
NF = 88                       # 12 Hz .. 22 kHz at 1/8 octave
CPS_NAMES = ("20", "30", "60", "100", "150")
KPS_NAMES = ("3", "4", "5", "8", "10", "12", "16")
KPS_HZ = (3000.0, 4000.0, 5000.0, 8000.0, 10000.0, 12000.0, 16000.0)
HQ_ROWS = 3
HBA_ROWS = tuple(range(11))
DC_HZ = 10.0
TUBE_SPLIT_HZ = 3000.0        # TUBE curves the part below this; above it passes, so the highs do not alias
ROW = 5

# LBA rows 1..10: low shelf gain dB, log2(corner/base), dip gain dB, log2(dip/base), dip Q
LOW_ROWS = (
    (0.0, 2.8974, -0.2897, 5.2444, 0.3495),
    (0.2246, 3.8339, -0.6218, 4.4909, 0.4546),
    (0.9213, 3.1094, -0.9972, 4.2202, 0.3932),
    (2.1609, 3.025, -2.0001, 3.8365, 0.4508),
    (4.013, 2.3734, -3.0795, 3.5581, 0.5162),
    (6.2372, 1.7435, -4.0762, 3.3646, 0.5683),
    (8.4849, 1.2449, -4.9677, 3.2335, 0.6077),
    (10.5605, 0.8366, -5.7091, 3.1505, 0.641),
    (12.4066, 0.4995, -6.3157, 3.0963, 0.6686),
    (14.0331, 0.2158, -6.8096, 3.0592, 0.6909),
)
LOW_BASE = {20: 14.4391, 30: 30.0, 60: 60.0, 100: 100.0, 150: 150.0}
# HBA rows 1..10 per shelf group and HQ (0, 64, 127): peak gain dB, log2(peak/KPS), peak Q, shelf gain dB, log2(shelf corner/1 kHz)
HIGH_ROWS = {
    "A": (
        (
            (0.6974, 0.0261, 2.9797, -0.1223, 2.2693),
            (1.5757, 0.0261, 1.7014, -0.368, 1.9122),
            (2.6154, 0.0268, 1.2074, -0.6552, 1.3221),
            (3.768, 0.0254, 0.9844, -0.978, 1.0376),
            (5.0786, 0.0248, 0.8633, -1.3168, 0.836),
            (6.6198, 0.0256, 0.7983, -1.6694, 0.677),
            (8.5111, 0.0285, 0.7753, -2.0384, 0.5551),
            (10.9829, 0.0334, 0.7965, -2.4292, 0.4697),
            (14.5763, 0.0401, 0.8899, -2.8488, 0.4237),
            (21.2708, 0.0495, 1.2252, -3.256, 0.4817),
        ),
        (
            (0.3089, 0.0267, 1.3815, -0.1217, 2.3877),
            (0.8956, 0.0252, 1.0278, -0.3649, 2.1046),
            (1.5843, 0.0236, 0.8486, -0.6541, 2.0157),
            (2.3207, 0.0208, 0.7439, -0.9658, 2.0798),
            (3.1335, 0.0188, 0.6773, -1.2895, 2.1698),
            (4.0836, 0.0198, 0.6366, -1.6211, 2.2315),
            (5.253, 0.0253, 0.6176, -1.9597, 2.2464),
            (7.9239, 0.0382, 0.59, -2.3132, 0.6797),
            (10.1496, 0.0473, 0.6235, -2.6961, 0.6695),
            (13.3706, 0.0561, 0.709, -3.1055, 0.6853),
        ),
        (
            (0.1955, 0.0209, 0.8957, -0.1194, 2.3975),
            (0.6216, 0.019, 0.7281, -0.3559, 2.0851),
            (1.1634, 0.0184, 0.6273, -0.634, 1.9181),
            (1.8782, 0.0291, 0.5571, -0.9285, 1.5469),
            (2.7672, 0.0252, 0.5128, -1.2375, 1.1486),
            (3.7532, 0.021, 0.4855, -1.5566, 0.9191),
            (4.8808, 0.0226, 0.4717, -1.8884, 0.7815),
            (6.2138, 0.0301, 0.4711, -2.2384, 0.7099),
            (7.8676, 0.0411, 0.486, -2.614, 0.681),
            (10.0652, 0.053, 0.5241, -3.023, 0.6736),
        ),
    ),
    "B": (
        (
            (0.677, -0.0684, 2.3038, -0.0959, 3.0526),
            (1.5498, -0.0598, 1.3394, -0.2726, 2.5908),
            (2.5413, -0.0593, 0.9622, -0.4814, 2.0097),
            (3.6188, -0.0608, 0.7846, -0.7017, 1.7216),
            (4.8269, -0.0617, 0.6879, -0.9143, 1.5192),
            (6.235, -0.0607, 0.637, -1.1154, 1.3722),
            (7.9628, -0.0574, 0.6205, -1.3063, 1.2737),
            (10.2402, -0.0522, 0.6406, -1.49, 1.2223),
            (13.6063, -0.0463, 0.7213, -1.6691, 1.2179),
            (19.9965, -0.0436, 1.0043, -1.7433, 1.2969),
        ),
        (
            (0.3032, -0.0669, 1.0973, -0.0864, 3.1599),
            (0.8995, -0.0616, 0.8042, -0.2532, 2.6071),
            (1.6604, -0.0688, 0.6474, -0.4559, 2.0566),
            (2.5151, -0.0791, 0.5581, -0.6667, 1.7214),
            (3.4674, -0.0864, 0.5037, -0.8695, 1.4856),
            (4.5521, -0.0887, 0.4715, -1.0626, 1.3138),
            (5.8317, -0.0853, 0.457, -1.2497, 1.2018),
            (7.4153, -0.0765, 0.4602, -1.4365, 1.1481),
            (9.5101, -0.0639, 0.4868, -1.6287, 1.1517),
            (12.5879, -0.0502, 0.5572, -1.8243, 1.2167),
        ),
        (
            (0.1936, -0.0702, 0.7102, -0.0808, 3.0496),
            (0.6231, -0.0729, 0.5777, -0.2484, 2.6634),
            (1.1833, -0.0818, 0.4983, -0.442, 2.3638),
            (1.8356, -0.0919, 0.4469, -0.6342, 2.131),
            (2.5794, -0.1002, 0.4125, -0.8153, 1.9315),
            (3.4411, -0.1068, 0.3899, -0.9858, 1.7281),
            (4.4771, -0.1133, 0.3758, -1.1569, 1.4662),
            (5.7561, -0.1162, 0.3689, -1.3552, 1.1702),
            (7.3386, -0.1025, 0.3761, -1.5826, 1.0531),
            (9.4553, -0.0792, 0.4037, -1.8464, 1.0602),
        ),
    ),
    "C": (
        (
            (0.6431, -0.0873, 1.5555, -0.0305, 2.0564),
            (1.4614, -0.0919, 0.9904, -0.0699, 1.7966),
            (2.3193, -0.095, 0.7482, -0.1153, 1.682),
            (3.2622, -0.0956, 0.6172, -0.1726, 1.624),
            (4.3459, -0.0937, 0.5406, -0.2418, 1.5741),
            (5.6351, -0.0897, 0.4983, -0.3105, 1.5117),
            (7.2333, -0.0843, 0.483, -0.3615, 1.4405),
            (9.3465, -0.0779, 0.4967, -0.3775, 1.3698),
            (12.4753, -0.0711, 0.5562, -0.3459, 1.3065),
            (18.4476, -0.0629, 0.7493, -0.2714, 1.258),
        ),
        (
            (0.2924, -0.0971, 0.8069, -0.0179, 2.3053),
            (0.8291, -0.0963, 0.6305, -0.0851, 3.3926),
            (1.4768, -0.0934, 0.5165, -0.201, 3.4545),
            (2.2231, -0.0881, 0.4457, -0.3388, 3.4019),
            (3.0792, -0.0823, 0.4012, -0.477, 3.3318),
            (4.0747, -0.0776, 0.3746, -0.5941, 3.2456),
            (5.2699, -0.0751, 0.3623, -0.6682, 3.0983),
            (6.9025, -0.0854, 0.3564, -0.7458, 2.1707),
            (8.8661, -0.078, 0.3717, -0.7772, 1.9778),
            (11.7044, -0.0672, 0.4219, -0.7246, 1.9807),
        ),
        (
            (0.1838, -0.0984, 0.5462, -0.0336, 3.6166),
            (0.5832, -0.0948, 0.4432, -0.1467, 3.5625),
            (1.1057, -0.0879, 0.3787, -0.3142, 3.4791),
            (1.7261, -0.0805, 0.3364, -0.506, 3.3929),
            (2.4437, -0.074, 0.3086, -0.7002, 3.3085),
            (3.2731, -0.0689, 0.291, -0.8815, 3.2264),
            (4.2456, -0.0653, 0.2819, -1.0367, 3.1418),
            (5.4193, -0.0637, 0.281, -1.1506, 3.0365),
            (6.9123, -0.0652, 0.2897, -1.2105, 2.8468),
            (8.9643, -0.0691, 0.3098, -1.2494, 2.4517),
        ),
    ),
}
# per KPS: log2 Q factor, log2 frequency factor (the gain factor was dropped); 4 kHz was not
# measured: halfway between 3 and 5 kHz on a log2 scale
KPS_TRIM = {3: (0.0, 0.0), 4: (0.128, 0.0253), 5: (0.228, 0.0449), 8: (-0.2289, -0.0313), 10: (0.2288, -0.0712), 12: (-0.2551, 0.0866), 16: (-0.0913, 0.0177)}
# TUBE: drive -> (d, b) of the curve (cubic soft clip), fitted at five drives
TUBE_FIT = {0.0: (0.838, 0.14), 0.25: (0.8781, 0.22), 0.5: (1.4007, 0.14), 0.75: (2.9567, 0.06), 1.0: (6.8522, 0.02)}


def q23(v):
    w = round(v * Q)
    if not -Q <= w < Q:
        raise ValueError(f"{v} does not fit a Q23 word")
    return w


def word(v):
    return q23(v) & 0xffffff


def group(kps_index):
    hz = KPS_HZ[kps_index]
    return "A" if hz <= 3000 else "B" if hz <= 8000 else "C"


def _fitted_low(x):
    """The fitted LBA design at plugin position x (0..10, fractional): rows lerped parameter by parameter."""
    r1 = LOW_ROWS[0]
    rows = [(0.0, r1[1], 0.0, r1[3], r1[4])] + list(LOW_ROWS)
    return _lerp_rows(rows, x)


def _fitted_high(g, j, x):
    r1 = HIGH_ROWS[g][j][0]
    rows = [(0.0, r1[1], r1[2], 0.0, r1[4])] + list(HIGH_ROWS[g][j])
    return _lerp_rows(rows, x)


def _lerp_rows(rows, x):
    i = min(int(x), len(rows) - 2)
    f = x - i
    return tuple(a + f * (b - a) for a, b in zip(rows[i], rows[i + 1]))


def _even(design, n):
    """Knob row n (0..10) -> the plugin position whose boost (the design's first value, in dB) is n/10 of
    the most: the knob's travel spreads the boost evenly in dB. The plugins' own 0..10 scale bunched it
    into the top third (LBA 38 gave +0.9 dB, 64 gave +3.9; developer: "I turn it and hear no change")."""
    top = design(10.0)[0]
    lo, hi = 0.0, 10.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if design(mid)[0] < top * n / 10:
            lo = mid
        else:
            hi = mid
    return hi


def low_design(x):
    """LBA row x (0..10): shelf dB, log2 ratio, dip dB, log2 ratio, dip Q."""
    return _fitted_low(_even(_fitted_low, x))


def high_design(g, j, i):
    """Group g, HQ row j (0..2), HBA row i (0..10): peak dB, log2 ratio, Q, shelf dB, log2(shelf/1k)."""
    return _fitted_high(g, j, _even(lambda x: _fitted_high(g, j, x), i))


def low_words(x):
    a_db, rs, g_db, rd, q = low_design(x)
    ad = 10 ** (g_db / 40)
    return ((10 ** (a_db / 20) - 1) / 16, rs / 16, ad / 4, 1 / (2 * q * ad) / 4, rd / 16)


HIGH_CUT = 0.5      # the shelf cut above the peak at half the fitted depth: the developer heard it eat the boost


def high_words(g, j, i):
    gp, rp, q, b_db, p4 = high_design(g, j, i)
    b_db *= HIGH_CUT
    ap = 10 ** (gp / 40)
    return (ap / 4, 1 / (2 * q * ap) / 4, rp / 16, 1 - 10 ** (b_db / 20),
            (math.log2(1000 / F0) + p4) / 16)


def tube_params(t):
    """TUBE knob 0..128 -> (d, b): drive (t - 1)/252 over the fitted drives, log d and b linear.
    TUBE 127 is the fit's half-way drive: past it the low end drowned in the overdrive (developer, by ear)."""
    drive = min(max((t - 1) / 252, 0.0), 0.5)
    pts = sorted((float(k), v) for k, v in TUBE_FIT.items())
    for (d0, (a0, b0)), (d1, (a1, b1)) in zip(pts, pts[1:]):
        if drive <= d1:
            f = (drive - d0) / (d1 - d0)
            return math.exp(math.log(a0) + f * (math.log(a1) - math.log(a0))), b0 + f * (b1 - b0)
    return pts[-1][1]


def tube_words(t):
    d, b = tube_params(t)
    db = d * b
    return (d / 16, db, 0.5 / (d * (1 - db * db)))


def freq_row(n):
    w = 2 * math.pi * min(F0 * 2 ** (n / 8), 0.4999 * FS) / FS
    k = math.tan(w / 2)
    return (min(math.cos(w), 1 - 1 / Q), math.sin(w), k / (1 + k))


D_LO, D_HI = 0.25, 0.80       # a0/4 over every row: 1/4 + sin w x 1/(2 Q A)/4


def seed():
    """The reciprocal's first guess R0 = C1 - C2 d for d in [D_LO, D_HI], minimax relative error."""
    best = None
    for i in range(300):
        c2 = 2.0 + i * 0.02
        for j in range(400):
            c1 = 3.0 + j * 0.01
            e = max(abs(1 - d * (c1 - c2 * d)) for d in (D_LO, D_HI, min(max(c1 / (2 * c2), D_LO), D_HI)))
            if best is None or e < best[0]:
                best = (e, c1, c2)
    return best


HIGH_GROUP = HQ_ROWS * len(HBA_ROWS) * ROW
FREQ = [v for n in range(NF) for v in freq_row(n)]
CPSL = [math.log2(LOW_BASE[int(c)] / F0) / 16 for c in CPS_NAMES]
KPSL = []
for _i, _hz in enumerate(KPS_HZ):
    _qt, _ft = KPS_TRIM.get(int(_hz / 1000) if _hz % 1000 == 0 else 0, (0.0, 0.0))
    KPSL += [(math.log2(_hz / F0) + _ft) / 16, 2 ** (-_qt) / 2, "ABC".index(group(_i)) * HIGH_GROUP / Q]
LOW = [v for x in range(11) for v in low_words(x)]
HIGH = [v for g in "ABC" for j in range(HQ_ROWS) for i in range(len(HBA_ROWS)) for v in high_words(g, j, i)]
TUBE = [v for t in range(0, 129, 16) for v in tube_words(t)]

OFF_FREQ = 0
OFF_CPSL = OFF_FREQ + len(FREQ)
OFF_KPSL = OFF_CPSL + len(CPSL)
OFF_LOW = OFF_KPSL + len(KPSL)
OFF_HIGH = OFF_LOW + len(LOW)
OFF_TUBE = OFF_HIGH + len(HIGH)
VALUES = FREQ + CPSL + KPSL + LOW + HIGH + TUBE
TABLE = tuple(word(v) for v in VALUES)
OFFSETS = {"FREQ": OFF_FREQ, "CPSL": OFF_CPSL, "KPSL": OFF_KPSL, "LOW": OFF_LOW, "HIGH": OFF_HIGH,
           "TUBE": OFF_TUBE}

SEED_ERR, _C1, _C2 = seed()
# The constants push-pull.asm carries as immediates (verify.py checks each one).
CONST = {
    "POS10": q23(10 * 128 / 127 / 16),   # LBA, HBA: k/128 -> pos/16 (rows 0..10)
    "POS2": q23(2 * 128 / 127 / 4),      # HQ: k/128 -> pos/4 (rows 0..2)
    "LBAMAX": q23(9.999 / 16),                 # LBA and HBA
    "HQMAX": q23(1.999 / 4),
    "LMAX": q23((NF - 1.001) / 128),
    "SEED1": q23(_C1 / 8),
    "SEED2": q23(_C2 / 8),
    "SIXTH": q23(1 / 6),
    "KDC": q23(1 - math.exp(-2 * math.pi * DC_HZ / FS)),
    "KTUBE": q23(math.tan(math.pi * TUBE_SPLIT_HZ / FS) / (1 + math.tan(math.pi * TUBE_SPLIT_HZ / FS))),
}

if __name__ == "__main__":
    print(len(TABLE), "words", OFFSETS, "seed error", round(SEED_ERR, 4), round(_C1, 3), round(_C2, 3))
    print({k: f"${v & 0xffffff:06x}" for k, v in CONST.items()})
    a0 = [0.25 + s * w[3] for s in (0, 1) for w in (low_words(x) for x in range(11))]
    a0 += [0.25 + 1.0 * w[1] * 2 ** 0.26 for g in "ABC" for j in range(3) for i in range(6) for w in [high_words(g, j, i)]]
    print("a0/4 max", round(max(a0), 3), "max word", max(abs(v) for v in VALUES))
