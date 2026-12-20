"""Dub Johnson's knob map and original Q23 coefficient tables. No device data."""
import math

KNOBS = "SEED DENS TIME FDBK FILT MIX MODE VARY GATE RES AGE STPS".split()
DEFAULTS = (80,32,3,76,29,64,1,51,122,78,64,15)
DEAR = (80,127,0,124,0,96,2,127,127,127,127,63)
LABELS = {2: ("1/16","1/8T","1/8","3/16","1/4"),6: ("EVEN","RAND","FILL"),11: tuple(str(i) for i in range(1,65))}
DOCS = (
    "Recall one repeatable pattern of throws and accents.",
    "Raise the number of throws. Zero leaves the existing echoes to decay.",
    "Set echo spacing in track time. Long delays halve until they fit.",
    "One return at zero. High values can sustain or build into oscillation.",
    "Sweep down to the left, up to the right. Centre bypasses the sweep.",
    "Dry at zero, add the full echo at 64, echoes alone at 127.",
    "EVEN spaces throws, RAND scatters them and FILL favours the end of the throw cycle.",
    "Vary the strength, capture length and sweep of each throw from the seed.",
    "Select how much of a step enters the echo, from attack to full step.",
    "Emphasise the moving cutoff on the way into the tape.",
    "Darken each pass and introduce slow pitch drift and flutter. Zero holds pitch steady.",
    "Cycle the throws over 1 to 64 track steps independently of the track length.",
)
def word(x):
    return min(0x7fffff,max(-0x800000,round(x*8388608))) & 0xffffff

def coefficients():
    # 0..127 feedback /4, 128..193 symmetric record saturation. Linear interpolation.
    for i in range(128):
        yield .575*(i/127)**2.26
    # Keep quiet returns linear. The soft knee and its first two derivatives
    # meet the straight section at table entry 8, before the tape saturates.
    for i in range(66):
        x=i/32
        yield .94*(x if x <= .25 else .25+.338*math.tanh((x-.25)/.338))
    # 194..257 playback LP. The tape speed follows the delay in half-rate samples.
    for wear in range(4):
        for i in range(16):
            speed=max(1,min(8,8820/((i+.5)*1024)))
            corner=min(9050,1516*speed)
            yield 1-math.exp(-2*math.pi*corner*(1-.12*wear/3)/(22050*(1+.33*wear*corner/27000)))
    # 258..641 topology-preserving state variable low-pass, 32 positions and 4 Q bands.
    for res in range(4):
        damping=1/(.71+3.3*(res/3)**1.35)
        for i in range(32):
            g=math.tan(math.pi*7100*.022**(i/31)/22050)
            a=1/(1+g*(g+damping))
            yield from (a,g*a,g*g*a)

TABLE = tuple(map(word,coefficients()))
