"""Retimer's cycle scheduler, as a reference model for the ColdFire render wrapper.

Retimer plays a track's Flex sample through stock's own FLEX reader (a NATIVE_FLEX
machine). Stock's reader moves through the sample at the pitch the track plays
(PTCH, FINE, RATE). Retimer keeps a second position, the *place*, which moves
at the speed TIME and AMT ask for. Once a cycle (CYCL) it restarts the reader
at the place if the two have drifted apart, so pitch and length come apart:
the cyclic time-stretch of the old rack samplers. STR picks how a restart is
made, which is what gives each mode its character: HARD (bright clicks), ZERO
(on a zero crossing, soft), TUNE (the cycle follows the pitch played, a pitched
resonant buzz), or stock's NORM and BEAT grains.

No per-sample work: a render call adds to two counters, and only a cycle's end
does more (one restart; under ZERO a bounded scan for a zero crossing).
Restarts happen only at render-call boundaries (about 16 samples), so TUNE
carries the remainder from cycle to cycle: its cycles alternate between two
lengths whose mean is exact. This
file is the specification the C wrapper must match call for call; its tests are
test_retimer.py.

All rates are frames of the sample per output sample, as floats here; the C
version uses Q26 like stock's increment (0x04000000 = 1.0).
"""

from __future__ import annotations

from dataclasses import dataclass, field

SAMPLE_RATE = 44100

ALGO_HARD, ALGO_ZERO, ALGO_TUNE, ALGO_NORM, ALGO_BEAT = 0, 1, 2, 3, 4
ALGO_NAMES = ("HARD", "ZERO", "TUNE", "NORM", "BEAT")
ALGO_CYC = ALGO_HARD  # the plan's first name for HARD

# A reader within this many frames of the place is left alone, so TIME 0 at
# pitch 0 is plain FLEX playback with no restarts.
TOLERANCE = 16
# ZERO looks at most this many frames either side of the place, and never
# more than a quarter of the cycle.
ZERO_WINDOW = 32
# ZERO keeps cycles at least this long, so its scan stays rare (about 4 ms).
ZERO_MIN_CYCLE = 176

KEEP = None


def length_factor(time: int) -> float:
    """TIME -64..+63 as a length factor: 0 own length, +32 twice, -32 half, -64 a quarter."""
    if not -64 <= time <= 63:
        raise ValueError("TIME is -64..+63")
    return 2.0 ** (time / 32.0)


def cycle_samples(cycl: int, algo: int = ALGO_CYC) -> int:
    """CYCL 0..127 as output samples a cycle: 1 ms * 2^(CYCL/16), 44 samples to about 245 ms."""
    if not 0 <= cycl <= 127:
        raise ValueError("CYCL is 0..127")
    samples = max(44, round(SAMPLE_RATE / 1000.0 * 2.0 ** (cycl / 16.0)))
    if algo == ALGO_ZERO:
        samples = max(samples, ZERO_MIN_CYCLE)
    return samples


def place_speed(pitch: float, time: int, amt: int, tempo_ratio: float = 1.0) -> float:
    """How fast the place moves, frames an output sample.

    pitch: the reader's speed (stock's increment, PTCH and RATE applied;
    RATE's direction included). AMT 0 plays as FLEX (the place follows the reader,
    pitch changes length); AMT 127 takes the speed from TIME alone; between,
    a straight blend. tempo_ratio is project tempo over the sample's ORIGINAL
    TEMPO under SYNC, 1.0 otherwise.
    """
    if not 0 <= amt <= 127:
        raise ValueError("AMT is 0..127")
    direction = -1.0 if pitch < 0 else 1.0
    full = direction * tempo_ratio / length_factor(time)
    return pitch + (full - pitch) * (amt / 127.0)


@dataclass
class Voice:
    """One track's state: what the C wrapper keeps in its 32-byte record."""

    place: float = 0.0          # where the note should be, frames from the sample's start
    reader: float = 0.0         # where stock's reader is
    since: int = 0              # output samples since the last cycle's end
    carry: float = 0.0          # TUNE: the part of a cycle the last restart came early or late
    restarts: list = field(default_factory=list)
    scan_reads: int = 0         # sample frames ZERO read, all cycles


def zero_target(sample, place: int, slope: int, window: int):
    """The frame nearest `place` where the sample crosses zero going the way `slope` says.

    Reads at most 2 * window + 1 frames. Returns (frame, frames read); the
    frame is `place` itself when no crossing lies within the window.
    """
    reads = 0
    best = None
    lo = max(1, place - window)
    hi = min(len(sample) - 1, place + window)
    for frame in range(lo, hi + 1):
        reads += 1
        a, b = sample[frame - 1], sample[frame]
        rising = a < 0 <= b
        falling = a >= 0 > b
        if (slope >= 0 and rising) or (slope < 0 and falling):
            if best is None or abs(frame - place) < abs(best - place):
                best = frame
    return (place if best is None else best), reads


def render_call(voice: Voice, sample, out: int, pitch: float, speed: float, cycle: int,
                algo: int, loop: bool):
    """One render call of `out` output samples. Returns the frame to restart the reader at, KEEP, or 'OVER'.

    Mirrors the wrapper: stock rendered `out` samples at `pitch`; the place
    moved at `speed`. Only a cycle's end may restart the reader.
    """
    if algo in (ALGO_NORM, ALGO_BEAT):
        voice.reader += pitch * out
        return KEEP  # stock's grains do the stretch; Retimer only passes TIME on (see PLAN.md)
    end = len(sample)
    voice.reader += pitch * out
    voice.place += speed * out
    voice.since += out
    if algo == ALGO_TUNE:
        # The cycle shrinks as the pitch rises, so the buzz follows PTCH and CHROMATIC keys.
        want = cycle / abs(pitch) + voice.carry
        if voice.since < want:
            return KEEP
        voice.carry = want - voice.since
        voice.since = 0
    else:
        if voice.since < cycle:
            return KEEP
        voice.since = 0
    place = voice.place
    if place >= end or place < 0:
        if not loop:
            return "OVER"
        place %= end
        voice.place = place
    if loop:
        voice.reader %= end
    if abs(place - voice.reader) <= TOLERANCE:
        return KEEP
    target = int(place)
    if algo == ALGO_ZERO:
        window = min(ZERO_WINDOW, cycle // 4)
        slope = 1 if pitch >= 0 else -1
        target, reads = zero_target(sample, target, slope, window)
        voice.scan_reads += reads
        # The place keeps its own course; the reader's small offset is absorbed next cycle, so no drift builds up.
    voice.reader = float(target)
    voice.restarts.append(target)
    return target


def play(sample, n_out: int, *, ptch_semitones: float = 0.0, time: int = 0, cycl: int = 78,
         amt: int = 127, algo: int = ALGO_CYC, loop: bool = False, call: int = 16, tempo_ratio: float = 1.0):
    """Play `n_out` output samples in render calls of `call` samples; returns the voice."""
    pitch = 2.0 ** (ptch_semitones / 12.0)
    speed = place_speed(pitch, time, amt, tempo_ratio)
    cycle = cycle_samples(cycl, algo)
    voice = Voice()
    done = 0
    while done < n_out:
        out = min(call, n_out - done)
        if render_call(voice, sample, out, pitch, speed, cycle, algo, loop) == "OVER":
            break
        done += out
    return voice
