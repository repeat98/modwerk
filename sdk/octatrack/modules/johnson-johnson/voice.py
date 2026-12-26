"""Johnson Johnson. All vowels are trajectories through three bands, in Hz."""
import math

KNOBS = "SEED DENS VOIC MOVE MTH MIX MODE VARY TYPE ENV GATE STPS".split()
DEFAULTS = (11, 44, 0, 64, 64, 86, 1, 0, 0, 64, 127, 15)
DEAR = (11, 127, 6, 95, 92, 127, 0, 127, 0, 64, 127, 63)
LABELS = {
    2: tuple(str(n) for n in range(1,8)),
    6: ("EVEN", "RAND", "FILL"),
    8: ("VOWL", "DECI", "SHFT", "FM", "DICE"),
    11: tuple(str(n) for n in range(1, 65)),
}
DOCS = (
    "Recall one repeatable rhythm and its syllables.",
    "Set the number of hits. At zero every step follows the gap level set by MIX.",
    "Choose one of seven programs for the active effect. GIBR draws from twenty vowel gestures.",
    "Vowel speed, sample hold time, frequency shift amount or FM depth.",
    "Open the mouth or bend the hold time, shift or FM depth as the hit plays.",
    "Blend the effect into hits. Above 96 fade the gaps out. At 127 hear only processed hits during playback.",
    "EVEN spaces hits, RAND scatters them and FILL favours the end of the cycle.",
    "Vary each hit by seed. Vowels borrow other sounds, GIBR varies mouth size, other types vary their motion.",
    "Choose vowels, sample-rate reduction, frequency shifting, audio-rate FM or a repeatable mix of all four.",
    "Shape the level of each hit inside GATE. Left for a short decay, centre for flat and right for a swell.",
    "How much of a selected step speaks before the original sound returns.",
    "Cycle length from 1 to 64 track steps. PLAY starts again at the first one.",
)

OO = (310, 820, 2150)
OH = (460, 900, 2520)
AH = (835, 1345, 2600)
AA = (710, 1700, 2510)
EH = (565, 2000, 2690)
EE = (309, 2440, 3100)
ER = (475, 1390, 1700)
UH = (605, 1130, 2410)
MM = (230, 1100, 2150)
WORDS = (
    (OO, AH), (EE, AH), (AH, OO), (EE, OH), (OO, EE), (MM, AA, OH),
    (EE, AH, EE), (AA, ER), (UH, EE), (EH, OO, AH), (OH, AA, OO),
    (OO, ER, EE), (AH, EH), (EE, UH, OO), (MM, OO, EE), (ER, AA),
    (OO, EH, EE), (AA, EE, AH), (EH, OH), (AH, OO, AH),
)
# One coordinate per knot. The DSP smooths the coefficients between positions.
SHAPES = (
    ((0, .30, .58, .92), ((365,790,2310), (540,1060,2530), (710,1260,2710), (790,1340,2760))),
    ((.14,.42,.55,.88), (EE, AH, AH, EE)),
    ((.09,.38,.48,.86), ((422,744,2020), (920,1470,2790), (920,1470,2790), (422,744,2020))),
    ((0,.10,.21,.36,.60,.82,1), ((280,1260,2390), (290,2120,3040), (345,2650,3360),
                                (555,2180,2890), (815,1320,2580), (440,880,2180), (325,741,1980))),
    ((.07,.45,.82,1), ((560,1060,1970), (138,365,894), (240,504,1020), (256,685,950))),
    ((0,.17,.40,.65,.88), ((1290,2310,4020), (535,3630,4740), (1290,2310,4020),
                           (535,3630,4740), (1290,2310,4020))),
) + tuple(((.09,.67) if len(word)==2 else (.06,.39,.83), word) for word in WORDS)


def position(knots, points, t):
    for i, end in enumerate(knots[1:]):
        if t <= end:
            f = max(0, (t-knots[i]) / (end-knots[i]))
            return tuple(a*(b/a)**f for a, b in zip(points[i], points[i+1]))
    return points[-1]


def coefficients():
    # 20 bins per octave. Even at the upper clamp f < 1 and f² + 2*f/Q < 4.
    for i in range(128):
        hz = min(6800, 96 * 2**(i/20))
        yield round((1 << 23) * 2 * math.sin(math.pi * hz / 44100))
    for knots, points in SHAPES:
        for i in range(16):
            indices = [round(20*math.log2(hz/96)) for hz in position(knots, points, i/15)]
            assert all(0 <= n < 128 for n in indices)
            yield sum(n << (8*j) for j, n in enumerate(indices))


BITS = (6, 5, 4, 3, 2, 8, 12)

SHIFTS = (-120,-36,-7,7,36,120,440)
CARRIERS = (49,73.42,98,146.83,196,293.66,392)
# The number of extra samples held at each of 16 positions in the hit.
HOLDS = (
    (1,2,4,7,11,15,20,25,30,34,38,41,43,45,46,47),
    (44,38,33,28,23,19,15,12,10,8,6,5,4,3,2,1),
    (2,4,8,13,20,28,38,48,38,28,20,13,8,4,2,1),
    (5,5,5,5,9,9,9,9,17,17,17,17,35,35,35,35),
    (6,14,25,34,26,18,10,4,6,14,25,34,26,18,10,4),
    (1,1,1,1,3,3,5,5,9,12,16,24,32,45,60,78),
    (6,6,6,6,6,6,6,6,6,6,6,6,6,6,6,6),
)
# SHFT's two chains of five all-pass sections, in turn.
ALLPASS = (0x805b2f, 0x814be2, 0x830d48, 0x86aaa3, 0x8e220d, 0x9cf2ad, 0xb7ef57, 0xe28041, 0x19f0cf, 0x59405c)
VOWELS = tuple(coefficients())
assert len(VOWELS) == 544 and HOLDS[6] == (6,)*16
TABLE = (ALLPASS + VOWELS + tuple(1 << (23-b) for b in BITS)
         + tuple(round(f * (1<<24)/44100) & 0xffffff for f in SHIFTS+CARRIERS)
         + tuple(a | b<<7 | c<<14 for a,b,c in zip(*HOLDS[:3]))
         + tuple(a | b<<7 | c<<14 | d<<21 for a,b,c,d in zip(*HOLDS[3:])))
assert len(TABLE) == 607
