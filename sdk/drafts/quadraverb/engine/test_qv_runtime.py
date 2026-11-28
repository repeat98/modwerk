#!/usr/bin/env python3
"""runtime/qv_runtime.c against the models: built with the host cc (-DQV_HOST) and driven through ctypes in the base's
call order (stream_channel.c, the deferred record's: after chain c, lane by lane, take(c - 1) then fill(c - 1 + LAT)), every
in-block it fills checked against qvs.ColdFire fed the same out-blocks, with qvs.SplitEngine as the DSP. Also its
m68k-elf-gcc build, warnings as errors. Needs the ROM-derived inputs outside Git; skips without them.

  python3 -B engine/test_qv_runtime.py [-v]
"""
import collections
import ctypes
import itertools
import json
import pathlib
import random
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import qvcf  # noqa: E402
import qvk  # noqa: E402
import qvs  # noqa: E402

INPUTS = pathlib.Path.home() / ".cache/modwerk-local/quadraverb/engine"
PROGRAMS, LFO = INPUTS / "programs.json", INPUTS / "lfo-all"
N = 16
U16P, U32P = ctypes.POINTER(ctypes.c_uint16), ctypes.POINTER(ctypes.c_uint32)
COUNTERS = ("qv_resyncs", "qv_no_room", "qv_missing", "qv_gaps", "qv_bad_tags")
_copies = itertools.count()
CENTRE = (qvk.CENTRE,) * 4
L = qvcf.LAT  # fill(f) has every out-block up to f - L


def areas(n):
    """Synthetic areas: index i has 3 + i words, words 0 and 2 relocated (word 0 passes 24 bits once relocated)."""
    return {i: dict(words=[0xFFFFF0, *((i << 12 | j) for j in range(2 + i))], relocs=[0, 2], origin=0x100 + i)
            for i in range(n)}


class Effect(ctypes.Structure):  # struct modwerk_dsp_effect
    _fields_ = [("abi", ctypes.c_uint32), ("program_words", ctypes.c_uint32), ("program", ctypes.c_void_p),
                ("code", ctypes.c_void_p), ("stream_in", ctypes.c_uint16), ("stream_out", ctypes.c_uint16),
                ("fill", ctypes.c_void_p), ("take", ctypes.c_void_p), ("stream_use", ctypes.c_void_p)]


class Runtime:
    """A fresh copy of the built library (its own state)."""

    def __init__(self, so):
        path = so.with_name(f"copy{next(_copies)}{so.suffix}")
        shutil.copy(so, path)
        self.lib = lib = ctypes.CDLL(str(path))
        lib.qv_fill.argtypes = lib.qv_take.argtypes = [ctypes.c_uint, ctypes.c_uint32, U16P]
        lib.qv_program.argtypes, lib.qv_program.restype = [ctypes.c_uint], ctypes.c_int32
        lib.qv_code.argtypes = [ctypes.c_uint, ctypes.c_int32, ctypes.c_uint32, U32P]
        lib.qv_code.restype = ctypes.c_uint32
        lib.qv_name.argtypes, lib.qv_name.restype = [ctypes.c_uint], ctypes.c_char_p
        lib.qv_page.restype = ctypes.c_uint32
        lib.qv_label.argtypes, lib.qv_label.restype = [ctypes.c_uint, ctypes.c_uint, ctypes.c_void_p], ctypes.c_char_p
        self.effect = Effect.in_dll(lib, "qv_effect")
        self.mem = (ctypes.c_uint8 * 0x800).in_dll(lib, "qv_host_mem")
        self.blocks = {}
        for slot in range(8, 16):
            self.knobs(slot, CENTRE)

    def knobs(self, slot, kn):
        """FX2 knobs B-E of slot's frame record, both banks."""
        for bank in (0, 1):
            at = 0x110 + bank * 512 + (slot - 8) * 64 + 25
            self.mem[at:at + 4] = list(kn)

    def count(self, name):
        return ctypes.c_uint32.in_dll(self.lib, name).value

    def take(self, slot, f, block, shift=0):
        """shift: the block starts that many halfwords into its buffer (another lane before it)."""
        n = self.effect.stream_out + 2
        buf = (ctypes.c_uint16 * n)(*([0x5A5A] * n))  # junk past the block
        buf[shift:shift + len(block)] = block
        self.lib.qv_take(slot, f, ctypes.cast(ctypes.addressof(buf) + 2 * shift, U16P))

    def fill(self, slot, f, fresh=False, shift=0):
        """The slot's in-block for frame f. As the channel keeps a lane's blocks, two a slot, by f's parity, each holding
        what the fill before into it left; fresh: the lane moved to blocks of junk. shift as take's; the halfwords
        around the block must stay as they were."""
        n = self.effect.stream_in + 2
        if fresh or slot not in self.blocks:
            self.blocks[slot] = [(ctypes.c_uint16 * n)(*([0xA5A5] * n)) for _ in range(2)]
        buf = self.blocks[slot][f & 1]
        self.lib.qv_fill(slot, f, ctypes.cast(ctypes.addressof(buf) + 2 * shift, U16P))
        assert buf[:shift] == [0xA5A5] * shift and buf[shift + n - 2:] == [0xA5A5] * (2 - shift), "a write outside the block"
        return list(buf[shift:shift + n - 2])


class Dsp:
    """One slot's DSP code: waits `wait` frames ([tag, 0xffff]), then runs the plan on noise with K from 0. ref is
    qvs.ColdFire fed the same out-blocks; from frame `skip` of the program on, every in-block must equal its compose
    and be zero past it. The program's first L frames may carry the stream before it (the latency: the runtime learns
    the program from its first out-block, L frames on), which the DSP's copy takes as zeros (qvs.stream_code, Q); a
    waiting frame past them must get only zeros. joining: the runtime had no room; check zeros until join(K) names the
    out-block it first filed, then a ref that starts there."""

    def __init__(self, test, idx, plan, wait, seed, skip=0, joining=False, kk=lambda c: CENTRE):
        self.t, self.idx, self.plan, self.skip, self.joining, self.kk = test, idx, plan, skip, joining, kk
        self.eng, self.ref = qvs.SplitEngine(plan, index=idx), qvs.ColdFire(plan, idx)
        self.k, self.age, self.rnd, self.checked, self.sent = -wait, 0, random.Random(seed), 0, {}
        if joining:
            self.skip = 1 << 30

    def join(self, K):
        self.ref = qvs.ColdFire(self.plan, self.idx)
        self.ref.newest = N * K - 1
        for k in sorted(k for k in self.sent if k >= K):  # what the DSP sent since, too
            self.ref.receive(k, self.sent[k])
        self.skip, self.joining = K + L, False

    def frame(self, inb, c=0):
        tag, self.age = 0x5100 | self.idx, self.age + 1
        zero = [0] * self.t.stream_in
        if self.k < 0:
            self.k += 1
            if self.age > L:
                self.t.assertEqual(inb, zero, f"index {self.idx}: a waiting frame's in-block")
            return [tag, 0xFFFF]
        k, self.k = self.k, self.k + 1
        if k >= self.skip and self.age > L:
            want = self.ref.compose(k, self.kk(c))
            self.t.assertEqual(inb[:len(want)], want, f"index {self.idx}, frame {k}")
            self.t.assertEqual(inb[len(want):], zero[len(want):], f"index {self.idx}, frame {k}: past its words")
            self.checked += 1
        elif self.joining:
            self.t.assertEqual(inb, zero, f"index {self.idx}, frame {k}: no room, so silent")
        _, ob = self.eng.frame(inb, [round(0.45 * (1 << 23) * (2 * self.rnd.random() - 1)) for _ in range(N)], self.kk(c))
        self.ref.receive(k, ob)
        self.sent[k] = ob
        self.sent.pop(k - 8, None)
        return [tag, k & 0x7FFF] + ob


def run(rt, dsps, frames, events=None):
    """Chains 0 .. frames - 1. dsps {slot: Dsp} (a slot removed: its lane closed); events {chain: fn} at its start."""
    filled, wrote = {}, {}
    for c in range(frames):
        if events and c in events:
            events[c]()
        for slot, d in dsps.items():
            wrote[slot, c] = d.frame(filled.pop((slot, c), None), c)
        for slot in sorted(dsps):
            if (slot, c - 1) in wrote:
                block, before = wrote.pop((slot, c - 1)), rt.count("qv_no_room")
                rt.take(slot, c - 1, block)
                if dsps[slot].joining and block[1] != 0xFFFF and rt.count("qv_no_room") == before:
                    dsps[slot].join(block[1])
            if slot in dsps:
                rt.knobs(slot, dsps[slot].kk(c - 1 + L))
            filled[slot, c - 1 + L] = rt.fill(slot, c - 1 + L)


def frames_for(plan):
    """At least 600 frames, and every ring filled once and wrapped."""
    return max(600, max((len(r) for r in qvs.ColdFire(plan).ring.values()), default=0) // N + 200)   # a program with nothing to stream has no ring


class FakeWindow:
    kind, knob = "static", None

    def __init__(self, line, dmin, W):
        self.line, self.dmin, self.W = line, dmin, W


class FakePlan:
    """A hand-made plan with no knobs, for the copy code's shapes: windows (line, start B, length W)."""

    def __init__(self, wins):
        self.lat, self.knobs, self.kwords = qvcf.LAT, None, []
        self.windows = [FakeWindow(*w) for w in wins]
        self.streamed = sorted({x.line for x in self.windows})
        self.in_words, self.out_words = sum(x.W for x in self.windows), N * len(self.streamed)


M32 = 0xFFFFFFFF


class Oracle:
    """qv_take and qv_fill on one slot, a halfword at a time (the runtime's rings: sample t at ~t & mask in each), for
    plans with no knobs: what the copy code must send, edges included (a sample not yet received, or from before the
    stream started), and zeros past the program's words."""

    def __init__(self, plans, stream_in):
        self.stream_in, self.progs = stream_in, []
        for pl in plans:
            ring, lines, at = qvs.ColdFire(pl).ring, [], 0
            for w in pl.streamed:
                lines.append((at, len(ring[w]) - 1))
                at += len(ring[w])
            self.progs.append((lines, [(pl.streamed.index(x.line), x.dmin, x.W) for x in pl.windows]))
        self.pool, self.prog, self.known, self.unsynced = collections.defaultdict(int), 0, 0, 0
        self.base = self.kn = self.have = 0
        self.counts = dict.fromkeys(COUNTERS, 0)
        self.starts = collections.defaultdict(set)    # (program, line) -> each window's first ring offset seen
        self.cuts = set()                             # (first part, second part) of each run the ring's end cut

    def take(self, f, block):
        tag, K = block[0], block[1]
        if tag >> 8 != 0x51 or (tag & 0xFF) >= len(self.progs):
            self.unsynced = 1
            self.counts["qv_bad_tags"] += 1
            return
        self.unsynced = 0
        if self.prog != (tag & 0xFF) + 1:
            self.prog, self.known = (tag & 0xFF) + 1, 0
        if K == 0xFFFF:
            return
        if not self.known or ((f - self.base) & 0x7FFF) != K:
            if self.known:
                self.counts["qv_resyncs"] += 1
            self.base, self.known, self.kn, self.have = (f - K) & M32, 1, (K - 1) & M32, 0
        k = (f - self.base) & M32
        if k != (self.kn + 1) & M32:
            self.counts["qv_gaps"] += 1
        for j, (at, mask) in enumerate(self.progs[self.prog - 1][0]):
            for i in range(N):
                self.pool[at + (~(N * k + N - 1 - i) & mask)] = block[2 + N * j + i]
        self.kn = k
        self.have = min(self.have + N, 0x40000000)

    def fill(self, f):
        out = []
        if self.known and not self.unsynced:
            k = (f - self.base) & M32
            lines, wins = self.progs[self.prog - 1]
            for line, B, W in wins:
                at, mask = lines[line]
                n, age = (N * k + N - 1 - B) & M32, ((N * (self.kn - k)) & M32) + B
                age = age - (1 << 32) if age >= 1 << 31 else age
                if 0 <= age and age + W <= self.have:
                    self.starts[self.prog - 1, line].add(~n & mask)
                    if (~n & mask) + W > mask + 1:
                        self.cuts.add((mask + 1 - (~n & mask), (~n & mask) + W - mask - 1))
                for i in range(W):
                    if age + i < 0:
                        out.append(0)
                        self.counts["qv_missing"] += 1
                    else:
                        out.append(self.pool[at + (~(n - i) & mask)] if age + i < self.have else 0)
        return out + [0] * (self.stream_in - len(out))


@unittest.skipUnless(PROGRAMS.exists() and LFO.exists(), "no ROM-derived inputs in ~/.cache/modwerk-local")
@unittest.skipUnless(shutil.which("cc"), "no host cc")
class TestRuntime(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()  # its headers hold ROM-derived plans: outside the repository
        cls.dir = pathlib.Path(cls.tmp.name)
        cls.plans = qvcf.plans(PROGRAMS, LFO)
        cls.areas = areas(len(cls.plans))
        cls.header = cls.dir / "qv_tables.h"
        cls.header.write_text(qvcf.tables(cls.plans, cls.areas))
        cls.names = cls.dir / "qv_names.h"
        cls.names.write_text(qvcf.names(PROGRAMS))
        cls.so = cls.build(cls.header, "lib")
        cls.stream_in = max(pl.in_words for pl in cls.plans)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    @classmethod
    def build(cls, header, name, *defs):
        so = cls.dir / f"{name}.so"
        subprocess.run(["cc", "-DQV_HOST", f'-DQV_TABLES="{header}"', f'-DQV_NAMES="{cls.names}"', *defs, "-O2",
                        "-Wall", "-Wextra", "-Werror",
                        "-shared", "-fPIC", "-o", str(so), str(qvcf.SRC)], check=True)
        return so

    def assertQuiet(self, rt, **expect):
        self.assertEqual({c: rt.count(c) for c in COUNTERS}, {c: expect.get(c, 0) for c in COUNTERS})

    def test_real_areas(self):
        """The real areas (gen/areas.json, qvarea.py areas): code() writes what qvarea.relocate gives, which
        verify_area.py runs bit-exact in dsp_host."""
        path = qvcf.GEN / "areas.json"
        if not path.exists():
            self.skipTest("no gen/areas.json: python3 -B engine/qvarea.py areas <programs.json> <lfo_dir>")
        import json
        import qvarea
        real = {int(k): v for k, v in json.loads(path.read_text()).items()}
        header = self.dir / "qv_real.h"
        header.write_text(qvcf.tables(self.plans, real))
        rt = Runtime(self.build(header, "real"))
        self.assertEqual(rt.effect.program_words, max(len(a["words"]) for a in real.values()))
        for i, ar in real.items():
            for at in (0x1234, 0x3c00):
                buf = (ctypes.c_uint32 * rt.effect.program_words)()
                n = rt.lib.qv_code(8, i, at, buf)
                self.assertEqual(list(buf[:n]), qvarea.relocate(ar, at), f"index {i} at {at:#x}")

    def test_record(self):
        rt = Runtime(self.so)
        e, addr = rt.effect, lambda fn: ctypes.cast(fn, ctypes.c_void_p).value
        self.assertEqual((e.abi, e.program_words, e.stream_in, e.stream_out),
                         (3, max(len(a["words"]) for a in self.areas.values()), 352, 146))
        self.assertEqual((e.program, e.code, e.fill, e.take, e.stream_use),
                         tuple(addr(f) for f in (rt.lib.qv_program, rt.lib.qv_code, rt.lib.qv_fill, rt.lib.qv_take, rt.lib.qv_use)))

    def test_stream_use(self):
        """stream_use: all of both blocks until an out-block names the program the DSP runs; then the most of that one's
        and PROG's (its in-block, and its out-block with the tag and K), so a switch to a smaller one shrinks only once
        its out-blocks arrive; FX1 and PROG past the list as the list's last."""
        rt = Runtime(self.so)
        use = lambda slot: rt.lib.qv_use(slot)
        rt.lib.qv_use.argtypes, rt.lib.qv_use.restype = [ctypes.c_uint], ctypes.c_uint32
        need = lambda i: (self.plans[i].in_words, self.plans[i].out_words + 2)
        most = lambda *ps: max(need(i)[0] for i in ps) | max(need(i)[1] for i in ps) << 16
        rt.lib.qv_take.argtypes = [ctypes.c_uint, ctypes.c_uint32, U16P]
        ix = {p: qvcf.PROGRAMS.index(p) for p in (10, 40, 53)}
        whole = rt.effect.stream_in | rt.effect.stream_out << 16
        self.assertEqual(use(8), whole)
        self.assertEqual(use(3), whole)                                   # FX1: never ours
        self.set_prog(rt, 8, ix[40])
        self.assertEqual(use(8), whole)                                   # no out-block yet
        rt.take(8, 0, [0x5100 | ix[40], 0xFFFF])                          # the area waits: it runs 40
        self.assertEqual(use(8), most(ix[40]))
        self.set_prog(rt, 8, ix[53])                                      # PROG turns to a plate: grows before the switch
        self.assertEqual(use(8), most(ix[40], ix[53]))
        rt.take(8, 1, [0x5100 | ix[53], 0xFFFF])                          # the DSP runs it
        self.assertEqual(use(8), most(ix[53]))
        self.set_prog(rt, 8, ix[10])                                      # back to a smaller one: no shrink yet
        self.assertEqual(use(8), most(ix[10], ix[53]))
        rt.take(8, 2, [0x5100 | ix[10], 0xFFFF])
        self.assertEqual(use(8), most(ix[10]))
        self.set_prog(rt, 8, 200)                                         # past the list: its last
        self.assertEqual(use(8), most(ix[10], len(self.plans) - 1))

    def set_prog(self, rt, slot, v):
        """PROG (FX2 knob A) of slot's frame record, both banks."""
        for bank in (0, 1):
            rt.mem[0x110 + bank * 512 + (slot - 8) * 64 + 24] = v

    def test_every_program(self):
        total = 0
        for idx, pl in enumerate(self.plans):
            rt, slot, wait = Runtime(self.so), 8 + idx % 8, 3 + idx % 5
            d = Dsp(self, idx, pl, wait, seed=idx)
            run(rt, {slot: d}, frames_for(pl) + wait)
            self.assertGreaterEqual(d.checked, 600)
            self.assertQuiet(rt)
            total += d.checked
        print(f"\n{len(self.plans)} programs, {total} frames bit-exact against qvs.ColdFire", file=sys.stderr)

    def test_steady_bounds(self):
        """fill's steady path (every out-block filed, the rings full) takes no window's age: each starts at least
        16 * LAT back, at every TIME, ends inside its line's ring and is not empty, in every program."""
        for idx, pl in enumerate(self.plans):
            ring = qvs.ColdFire(pl).ring
            for x in pl.windows:
                if x.kind != "static":
                    continue
                Bs = [max(x.b_at(k), N * qvcf.LAT) for k in range(128)] if getattr(x, "knob", None) else [x.dmin]
                self.assertGreaterEqual(min(Bs), N * qvcf.LAT, f"index {idx}")
                self.assertGreaterEqual(x.W, 1, f"index {idx}")
                self.assertLessEqual(max(Bs) - N * qvcf.LAT + x.W, len(ring[x.line]), f"index {idx}")

    def test_knobs_stream(self):
        """Every program with knobs turning (B-E through both ends, a step every 7 frames): the in-blocks (TIME's
        windows, the knob words) equal qvs.ColdFire's for the same knobs, and the DSP model runs on them."""
        rnd = random.Random(5)
        for idx, pl in enumerate(self.plans):
            if not pl.knobs:
                continue
            steps = [tuple(rnd.randrange(128) for _ in range(4)) for _ in range(40)] + [(0,) * 4, (127,) * 4]
            kk = lambda c, steps=steps: steps[(c // 7) % len(steps)]
            rt, d = Runtime(self.so), Dsp(self, idx, pl, 3, seed=idx, kk=kk)
            run(rt, {8 + idx % 8: d}, 400)
            self.assertGreaterEqual(d.checked, 390)
            self.assertQuiet(rt)

    def test_knob_words(self):
        """Each knob position asks for the parameter value qvk.value gives, and the words the runtime sends for it are
        the firmware's own for that value (extract_knobs.mjs, the edit page or recalls): LEN's coefficient on each of
        its steps, TIME's taps 42 a ms from the factory ones, the sweep's rate, depth and centre from its curves."""
        for idx, pl in enumerate(self.plans):
            kn = pl.knobs
            for k in range(128):
                for g, (st, f, lo, hi, kind) in enumerate(kn.len_):
                    v = qvk.value(k, f, lo, hi)
                    self.assertEqual(kn.oracle("len", g, v), [kn.coef(g, v)] * len(st), f"index {idx} LEN {k}")
                    if pl.kwords:
                        self.assertEqual(qvs.knob_values(pl, idx, (k, 64, 64, 64))[1 + g], kn.coef(g, v) << 4)
            for g, (st, f, lo, hi, side) in enumerate(kn.time_):
                name = {"pre": "predelay", "delay": ("dtimeL", "dtimeR")[g]}[kn.time_kind]
                vals = kn.row["params"][name]["values"]       # every value (the page), or a stride (recalls)
                base = kn.oracle("time", g, f) if str(f) in vals else None
                for k in range(128):
                    ms = kn.time_values(k)[g]
                    if base is not None and str(ms) in vals:
                        self.assertEqual(kn.oracle("time", g, ms), [(a + 42 * (ms - f)) & 0xFFFF for a in base],
                                         f"index {idx} TIME {k}: {ms} ms")
            if kn.sweep:
                sw = kn.sweep
                for k in (0, 1, 30, 63, 64, 65, 100, 127):
                    s, d, rate, dep, cen = kn.sweep_values(k, 127 - k)
                    data = json.loads(qvk.KNOBS.read_text()) if not hasattr(self, "_kd") else self._kd
                    self._kd = data
                    self.assertEqual((rate, dep), (data["rate"][s], data["depth"][s][d // sw["B"]]), f"index {idx}")
                self.assertEqual(kn.sweep_values(64, 64)[2:4], (sw["rate"], sw["depth"]), f"index {idx}: the centre")

    def test_glide(self):
        """LEN's coefficients and DEP's depth word glide: a knob jumping end to end moves the word the DSP reads by at most
        1/8 of the way every other frame (so at most 1/256 of the full range a sample), never past its target, and lands
        on the firmware's own value exactly, within 128 frames, and stays there (qvs.SplitEngine, which verify_area.py holds the
        areas to)."""
        turns = [(0, 64, 64, 0), (127, 64, 64, 127), (40, 64, 64, 90), (64,) * 4]
        for idx, pl in enumerate(self.plans):
            eng = qvs.SplitEngine(pl, index=idx)
            if not eng.glide:
                continue
            pos = sum(x.W for x in pl.windows)
            full = {k: (1 << 23 if k[0] == "len" else 255 << 8) for k in eng.glide}
            for kn in turns:
                vals = qvs.knob_values(pl, idx, kn, words=qvs.knob_list(pl))
                for f in range(160):
                    before = {k: g[0] for k, g in eng.glide.items()}
                    eng.knobs([0] * pos + vals if pl.kwords else [0] * pos, pos, 64, 0, kn)
                    eng.k += 1
                    for k, g in eng.glide.items():
                        cur, tgt, step = g[0], g[1], g[0] - before[k]
                        self.assertLessEqual(abs(step), max(abs(tgt - before[k]) // 8 + 1, g[2]), f"index {idx} {k} frame {f}")
                        self.assertLessEqual(abs(step), full[k] // 8, f"index {idx} {k}")
                        self.assertLessEqual(abs(tgt - cur), abs(tgt - before[k]), f"index {idx} {k}: past its target")
                        if f >= 128:
                            want = (pl.knobs.coef(k[1], pl.knobs.len_values(kn[0])[k[1]]) << 12 if k[0] == "len"
                                    else pl.knobs.sweep_values(kn[2], kn[3])[3] << 8)
                            self.assertEqual(cur, want, f"index {idx} {k}: settles on the firmware's value")

    def test_show(self):
        """qv_show: on every program, knobs B-E that do nothing there (qvk: no LEN, no TIME, no sweep, or nobody hears
        it) lose their name and enable bits in the page's descriptor, the others keep the builder's; A and F stay."""
        lib = Runtime(self.so).lib
        lib.qv_show.argtypes = [ctypes.c_void_p, ctypes.c_uint]
        page = (ctypes.c_uint8 * 0x200)()
        names = [b"PROG", b"LEN", b"TIME", b"SPD", b"DEP", b"MIX"]
        for i, n in enumerate(names):
            page[0x16 + 6 * i:0x16 + 6 * i + len(n)] = list(n)
        page[0x18e:0x192] = list((0x00111111).to_bytes(4, "big"))       # slots 0-5 drawn, as the builder sets them
        for idx in [*range(len(self.plans)), 0]:
            lib.qv_show(ctypes.addressof(page), idx)
            pl = self.plans[idx]
            bits = int.from_bytes(bytes(page[0x18e:0x192]), "big")
            for s in range(6):
                heard = {1: bool(pl.knobs.len_), 2: bool(pl.knobs.time_), 3: pl.ksweep, 4: pl.ksweep}.get(s, True)
                name = bytes(page[0x16 + 6 * s:0x16 + 6 * s + 6]).split(b"\0")[0]
                self.assertEqual((name, bits >> 4 * s & 15), (names[s], 1) if heard else (b"", 0), f"index {idx} slot {s}")

    def test_labels(self):
        """qv_label: knobs B-E name what they set on the program PROG picks, as qvk.Program.text, in 19 characters."""
        rt = Runtime(self.so)
        part = (ctypes.c_uint8 * 8)()
        for idx, pl in enumerate(self.plans):
            part[0] = idx
            for slot in range(1, 5):
                for k in range(128):
                    part[slot] = k
                    got = rt.lib.qv_label(slot, k, ctypes.addressof(part) + slot).decode()
                    self.assertEqual(got, pl.knobs.text(slot, k), f"index {idx} slot {slot} value {k}")
                    self.assertLessEqual(len(got), 19)
            self.assertEqual(rt.lib.qv_label(0, idx, ctypes.addressof(part)).decode(), rt.lib.qv_name(idx).decode())

    def test_absent_knobs(self):
        """A knob a program lacks moves nothing in the in-block (TIME's windows, the knob words)."""
        for idx, pl in enumerate(self.plans):
            kn = pl.knobs
            for slot, absent in ((0, not kn.len_), (1, not kn.time_), (2, not pl.ksweep), (3, not pl.ksweep)):
                if not absent:
                    continue
                cf = qvs.ColdFire(pl, idx)
                for kv in (0, 127):
                    kb = [64] * 4
                    kb[slot] = kv
                    self.assertEqual(cf.compose(0, tuple(kb)), cf.compose(0, CENTRE), f"index {idx} knob {slot}")
                if pl.ktables:
                    tab = qvs.knob_tables(pl)
                    self.assertEqual(len(tab), 128 * len(pl.ktables))

    def test_moving_window(self):
        """No release program streams a moving read; SMALL ROOM with its swept line forced out does (qvs --force 34)."""
        forced = qvs.make_plan(PROGRAMS, 10, LFO, lat=qvcf.LAT, force=(0x34,))
        at = qvcf.PROGRAMS.index(10)
        self.assertTrue(any(x.kind == "moving" for x in forced.windows))
        plans = list(self.plans)
        plans[at] = forced
        header = self.dir / "moving.h"
        header.write_text(qvcf.tables(plans, self.areas))
        rt, d = Runtime(self.build(header, "moving")), Dsp(self, at, forced, 4, seed=7)
        run(rt, {9: d}, frames_for(forced) + 4)
        self.assertGreaterEqual(d.checked, 600)
        self.assertQuiet(rt)

    def test_switch_two_slots(self):
        """Two chambers stream side by side; then one switches to a room mid-run and starts afresh."""
        rt = Runtime(self.so)
        a, b, room = (qvcf.PROGRAMS.index(p) for p in (21, 20, 10))      # two chambers, SMALL ROOM
        dsps = {8: Dsp(self, a, self.plans[a], 3, seed=1), 9: Dsp(self, b, self.plans[b], 4, seed=2)}
        first = dsps[9]

        def switch():
            dsps[9] = Dsp(self, room, self.plans[room], 3, seed=3)
        run(rt, dsps, 1300, {400: switch})
        self.assertGreaterEqual(first.checked, 390)
        self.assertGreaterEqual(dsps[9].checked, 890)
        self.assertGreaterEqual(dsps[8].checked, 1290)
        self.assertQuiet(rt)

    def test_resync(self):
        """The DSP starts the same program again with no wait: its K jumps to 0. The three in-blocks filled before
        the runtime sees it carry the old stream (the latency); from then on it equals a fresh model."""
        i = qvcf.PROGRAMS.index(15)
        rt, dsps = Runtime(self.so), {10: Dsp(self, i, self.plans[i], 3, seed=4)}

        def restart():
            dsps[10] = Dsp(self, i, self.plans[i], 0, seed=5, skip=L)
        run(rt, dsps, 1300, {500: restart})
        self.assertGreaterEqual(dsps[10].checked, 790)
        self.assertQuiet(rt, qv_resyncs=1)

    def test_pool_full(self):
        """The dearest program takes the whole pool: a chamber beside it stays silent, counted, until the first
        slot's lane closes and its rings go back (STALE frames with no fill); then the chamber streams."""
        rt = Runtime(self.so)
        big = max(range(len(self.plans)), key=lambda i: qvs.ColdFire(self.plans[i]).ring_words)
        room = qvcf.PROGRAMS.index(20)
        dsps = {8: Dsp(self, big, self.plans[big], 3, seed=6), 9: Dsp(self, room, self.plans[room], 5, seed=7, joining=True)}
        plate = dsps[8]
        run(rt, dsps, 1200, {300: lambda: dsps.pop(8)})
        self.assertGreaterEqual(plate.checked, 290)
        self.assertGreaterEqual(dsps[9].checked, 850)
        self.assertGreater(rt.count("qv_no_room"), 290)
        self.assertQuiet(rt, qv_no_room=rt.count("qv_no_room"))

    def test_bad_tag(self):
        """A block that is not ours unsyncs the slot (zeros) until the next one that is."""
        rt, pl = Runtime(self.so), self.plans[12]
        out = [0x1234] * pl.out_words
        for f in range(1000):
            rt.take(8, f, [0x5100 | 12, f & 0x7FFF] + out)
            blk = rt.fill(8, f + L)
        self.assertTrue(any(blk))
        rt.take(8, 1000, [0x0000, 0x1234])
        self.assertEqual(rt.fill(8, 1000 + L), [0] * self.stream_in)
        rt.take(8, 1001, [0x5100 | len(qvcf.PROGRAMS), 1001])        # an index past the list
        self.assertEqual(rt.fill(8, 1001 + L), [0] * self.stream_in)
        rt.take(8, 1002, [0x5100 | 12, 1002] + out)
        self.assertTrue(any(rt.fill(8, 1002 + L)))
        self.assertQuiet(rt, qv_bad_tags=2, qv_gaps=1)

    def test_k_wraps(self):
        """K counts modulo 0x8000: its wrap is neither a gap nor a resync, and the stream goes on."""
        rt, pl = Runtime(self.so), self.plans[12]
        out = [0x1234] * pl.out_words
        for f in range(5, 0x8000 + 2000):                # base 5, so f = 5 + K
            rt.take(8, f, [0x5100 | 12, (f - 5) & 0x7FFF] + out)
            blk = rt.fill(8, f + L)
        self.assertTrue(any(blk))
        self.assertQuiet(rt)

    def test_copy_shapes(self):
        """The longword copies against a halfword-at-a-time oracle on hand-made plans: 16 windows on a 512-halfword
        ring, one a residue of 16, start at every offset of it, the ring's end cutting them 1-16 halfwords in and leaving
        1-4; odd lengths and an odd total; the first blocks, gaps, a bad tag, a resync, waits, a switch to a shorter
        program and back (the words past it zeroed), the lane's blocks moving, and blocks that start mid-longword, each
        way. Windows start 16 * LAT back or more, as every plan's (test_steady_bounds)."""
        a = FakePlan([("r", N * L + 17 * j, (16 - j or 16) + 1 + j % 4) for j in range(16)] +
                     [("s", N * L, 41), ("s", 176, 37), ("s", 266, 25)])
        b = FakePlan([("t", N * L + 2, 7), ("t", 90, 64)])
        plans = [a, b] + list(self.plans[2:])
        header = self.dir / "shapes.h"
        header.write_text(qvcf.tables(plans, self.areas))
        so = self.build(header, "shapes")
        for shift_in, shift_out in ((0, 0), (1, 0), (0, 1), (1, 1)):
            rt, rnd = Runtime(so), random.Random(2 * shift_in + shift_out)
            ref, idx, K, wait, wrote = Oracle(plans[:2], rt.effect.stream_in), 0, 0, 3, {}
            for c in range(2400):
                if c in (700, 1500):                       # the DSP picks the other program and waits
                    idx, K, wait = 1 - idx, 0, 2 + c % 3
                elif c == 1100:                            # starts it again at once: a resync
                    K = 0
                block = [0x5100 | idx, 0xFFFF if wait else K & 0x7FFF]
                wait, K = (wait - 1, K) if wait else (0, K + 1)
                block += [rnd.randrange(1 << 16) for _ in range(plans[idx].out_words)]
                if c == 900:
                    block[0] = 0x1234                      # not ours
                wrote[c] = block
                if c and not (300 <= c < 303 or rnd.random() < 0.01):   # takes the channel lost: gaps
                    rt.take(8, c - 1, wrote[c - 1], shift_out)
                    ref.take(c - 1, wrote[c - 1])
                got = rt.fill(8, c - 1 + L, fresh=c in (400, 1800), shift=shift_in)
                self.assertEqual(got, ref.fill(c - 1 + L), f"shift {shift_in}/{shift_out}, chain {c}")
            self.assertEqual({n: rt.count(n) for n in COUNTERS}, ref.counts)
            self.assertEqual(ref.starts[0, 0], set(range(512)), "a start at every offset of the ring")
            self.assertTrue(set(range(1, 17)) <= {c[0] for c in ref.cuts} and {1, 2, 3, 4} <= {c[1] for c in ref.cuts},
                            sorted(ref.cuts))
            self.assertGreater(ref.counts["qv_missing"], 0)
            self.assertGreater(ref.counts["qv_gaps"], 10)

    def test_code(self):
        lib = Runtime(self.so).lib
        for i, a in self.areas.items():
            for at in (0x2000, 0x10):
                out = (ctypes.c_uint32 * 2048)(*([0xDEADBEEF] * 2048))
                n = lib.qv_code(8 + i % 8, i, at, out)
                want = [(w + (at - a["origin"] if j in a["relocs"] else 0)) & 0xFFFFFF for j, w in enumerate(a["words"])]
                self.assertEqual((n, list(out[:n + 1])), (len(want), want + [0xDEADBEEF]))
        for p in (-1, len(self.plans), 0x7FFFFF):
            self.assertEqual(lib.qv_code(8, p, 0x2000, (ctypes.c_uint32 * 2048)()), 0)

    def test_program(self):
        lib = Runtime(self.so).lib
        mem = (ctypes.c_uint8 * 0x800).in_dll(lib, "qv_host_mem")
        count = ctypes.c_uint32.from_buffer(mem, 0xE0)
        for t in range(8):
            mem[0x110 + t * 64 + 24] = 5                          # bank 0
            mem[0x110 + 512 + t * 64 + 24] = (3 * t, 200)[t == 6]   # bank 1; 200 clamps to the last index
        count.value = 0x12345671
        self.assertEqual([lib.qv_program(8 + t) for t in range(8)], [0, 3, 6, 9, 12, 15, len(qvcf.PROGRAMS) - 1, 21])
        count.value = 0x12345672
        self.assertEqual([lib.qv_program(8 + t) for t in range(8)], [5] * 8)
        self.assertEqual([lib.qv_program(s) for s in (*range(8), 16, 99)], [-1] * 10)

    def test_names(self):
        """Every value PROG can store (and past the list, as a lock or an old project could hold) names in stock's
        message box the program qv_program then picks: its number on the original as the dial shows it (the manifest's
        label), then its ROM name, in at most 19 characters."""
        import json
        from manifest import MODULE
        rom = {p["p"]: p["name"] for p in json.loads(PROGRAMS.read_text())}
        labels = MODULE.params[0].labels
        lib = Runtime(self.so).lib
        mem = (ctypes.c_uint8 * 0x800).in_dll(lib, "qv_host_mem")
        ctypes.c_uint32.from_buffer(mem, 0xE0).value = 0
        self.assertEqual(len(labels), len(qvcf.PROGRAMS))
        for v in range(256):
            mem[0x110 + 24] = v                                   # T1's FX2 knob A, bank 0
            i = lib.qv_program(8)
            self.assertEqual(i, min(v, len(qvcf.PROGRAMS) - 1), f"PROG {v}")
            line, p = lib.qv_name(v).decode(), qvcf.PROGRAMS[i]
            self.assertEqual(line, qvcf.short_name(p, rom[p]), f"PROG {v}")
            self.assertTrue(line.startswith(labels[i] + " ") and line[3:] == " ".join(rom[p].upper().split())[:16].rstrip()
                            and len(line) <= 19, f"PROG {v}: {line!r}")
            self.assertIn(f"/* {i}: program {p} */", self.header.read_text())   # the area code() writes for it

    def test_committed_names(self):
        """gen/qv_names.h is what qvcf.py gen writes for manifest.PROGRAMS."""
        self.assertEqual((qvcf.GEN / "qv_names.h").read_text(), qvcf.names(PROGRAMS))

    def test_page(self):
        """qv_page: the page address the base keeps at recipe + 48, the 'MWPG' recipe the nearest below the image."""
        def page(at, value):
            lib = Runtime(self.so).lib
            image = (ctypes.c_uint8 * 0x4000).in_dll(lib, "qv_host_image")
            if at is not None:
                image[at:at + 4] = list(b"MWPG")
                image[at + 48:at + 52] = list(value.to_bytes(4, "big"))
            return lib.qv_page()
        self.assertEqual(page(None, 0), 0)                        # no recipe
        self.assertEqual(page(0x3f00, 0x4012_3456), 0x4012_3456)
        self.assertEqual(page(0, 0x47FF_FFFC), 0x47FF_FFFC)       # 16 KiB below the image
        self.assertEqual(page(0x3f00, 0), 0)                      # not built yet
        self.assertEqual(page(0x3f00, 0x4800_0000), 0)

    @unittest.skipUnless(shutil.which("m68k-elf-gcc") and shutil.which("m68k-elf-as"), "no m68k-elf-gcc")
    def test_coldfire_build(self):
        """The unit as the builder assembles it (sdk/runtime/loader/build.py: a DRAM unit, -mcpu=54455): the C, then
        qv_entry.s, whose displaced instructions are the site's stock bytes (events.json ev_knob_store's guard)."""
        import hashlib
        unit, obj = self.dir / "unit.s", self.dir / "unit.o"
        unit.write_text(qvcf.unit(f'-DQV_TABLES="{self.header}"', f'-DQV_NAMES="{self.names}"'))
        subprocess.run(["m68k-elf-as", "-mcpu=54455", "--defsym", "MODWERK_EVENTS=1", str(unit), "-o", str(obj)], check=True)
        dump = subprocess.run(["m68k-elf-objdump", "-d", str(obj)], check=True, stdout=subprocess.PIPE, text=True).stdout
        entry = dump[dump.index("<qv_knob_entry>:"):]
        code = [line.split("\t")[1].split() for line in entry.splitlines()[1:] if line.count("\t") >= 2]
        end = code.index(["4e75"])                                                # its rts
        tail = bytes.fromhex("".join(w for words in code[end - 3:end] for w in words))   # the three before it
        self.assertEqual(hashlib.sha256(tail).hexdigest(),
                         "dc6543d672cdf223fc2ec7cc3c04b8a584dbd6e7bb1e3590b91cd3e469e0b324")


if __name__ == "__main__":
    unittest.main()
