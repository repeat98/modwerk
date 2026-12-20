"""Johnson Johnson. All vowels are trajectories through three bands, in Hz."""
import math

KNOBS = "SEED DENS VOIC MOVE MTH MIX MODE VARY TYPE RES GATE STPS".split()
DEFAULTS = (11, 44, 0, 64, 64, 86, 1, 0, 0, 64, 127, 15)
DEAR = (11, 127, 6, 95, 92, 127, 0, 127, 0, 127, 127, 63)
LABELS = {
    2: tuple(str(n) for n in range(1,8)),
    6: ("EVEN", "RAND", "FILL"),
    8: ("VOWL", "CRSH", "RING", "CHOP", "DICE"),
    11: tuple(str(n) for n in range(1, 65)),
}
DOCS = (
    "Recall one repeatable rhythm and its syllables.",
    "Set the number of hits. At zero every step follows the gap level set by MIX.",
    "Choose one of seven programs for the active effect. GIBR draws from twenty vowel gestures.",
    "Vowel speed, crusher hold time, ring carrier tuning or chop width.",
    "Mouth opening and size, or the amount of sweep over each hit.",
    "Blend the effect into hits. Above 96 fade the gaps out. At 127 hear only processed hits during playback.",
    "EVEN spaces hits, RAND scatters them and FILL favours the end of the cycle.",
    "Vary each hit by seed. Vowels borrow other sounds, GIBR varies mouth size, other types vary their rate or width.",
    "Choose vowels, bitcrushing, ring modulation, rhythmic chopping or a repeatable mix of all four.",
    "Sharpen the vowel peaks or brighten the other effects.",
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
FREQUENCIES = (110, 165, 220, 294, 392, 523, 880)
PULSES = (2, 3, 4, 5, 6, 8, 12)
VOWELS = tuple(coefficients())
assert len(VOWELS) == 544
TABLE = (VOWELS + tuple((0xffffff << (24-b)) & 0xffffff for b in BITS)
         + tuple(1 << (23-b) for b in BITS)
         + tuple(round(f * (1 << 24) / 44100) for f in FREQUENCIES) + PULSES)
