#!/usr/bin/env python3
"""La voz DSP contra el motor en C, muestra por muestra: cada DIST, mandos en movimiento y al azar, VOIC
cambiando, frames sin mandos, extremos de PTCH y ocho pistas (cuatro por nucleo) a la vez."""
import numpy as np
from rig import FIELDS, G, Rig, as_machine

FAIL = []


def check(rig, rows, label, seed=0x5a5a):
    ref, packets = rig.prepare(rows)
    (audio,), cost = rig.run([packets], seed)
    bad = np.nonzero((ref != audio).any(axis=1))[0]
    ok = not len(bad)
    if not ok:
        FAIL.append(label)
    print("%-4s %-34s %6d muestras, %5d distintas%s | DSP media %.1f pico %.1f | pico de senal %d" %
          ("OK" if ok else "FAIL", label, len(ref), len(bad), "" if ok else " (la primera %d)" % bad[0],
           cost.means[0], cost.meter, np.abs(ref).max()), flush=True)
    return packets, ref, cost


def random_rows(rig, n, seed, hold):
    """mandos al azar; cada uno cambia de media cada `hold` bloques (con hold grande hay frames quietos)."""
    rng = np.random.default_rng(seed)
    rows = rig.rows(n)
    ranges = dict(ptch=(4 << 8, (124 << 8) + 1), rtio=(0, 128), rtio_frac=(0, 256), dept=(0, 128), beat=(0, 128),
                  fdbk=(0, 128), dist=(0, 128), voic=(0, 4), brng=(0, 2), move=(0, 128), dtyp=(0, 4), sprd=(0, 128))
    for field, (lo, hi) in ranges.items():
        col = FIELDS.index(field)
        value = rng.integers(lo, hi)
        for i in range(n):
            if rng.random() < 1.0 / hold:
                value = rng.integers(lo, hi)
            rows[i, col] = value
    return rows


def main():
    with G.workdir("fd-dsp-") as work:
        rig = Rig(work)
        print(len(rig.asm.words), "palabras de codigo,", rig.table_words, "de tablas")
        (silent,), cost = rig.run([np.zeros((20, 32), np.uint16)])
        assert not silent.any()
        print("OK   reposo (sin paquete activo): %.1f por muestra" % cost.meter)

        n = 2400
        for d, name in enumerate(("FOLD", "ASYM", "CRSH", "HARD")):
            for dist in (0, 5, 127):
                check(rig, as_machine(rig.rows(400, dtyp=d, dist=dist, dept=90)), "%s DIST %d" % (name, dist))
            rows = rig.rows(n, dtyp=d, dept=70)
            i = np.arange(n)
            rows[:, FIELDS.index("dist")] = (i // 3) % 128
            rows[:, FIELDS.index("fdbk")] = (i // 5) % 128
            rows[:, FIELDS.index("rtio")] = (i // 7) % 128
            rows[:, FIELDS.index("rtio_frac")] = (i * 37) % 256
            rows[:, FIELDS.index("voic")] = 3 - (i // 170) % 4
            rows[:, FIELDS.index("sprd")] = (i // 11) % 128
            check(rig, as_machine(rows), "%s barridos, VOIC cambiando" % name)
        for k in range(4):
            check(rig, as_machine(random_rows(rig, n, 100 + k, 3)), "azar rapido %d" % k)
            check(rig, as_machine(random_rows(rig, n, 200 + k, 120)), "azar lento %d (frames quietos)" % k)
        rows = random_rows(rig, n, 7, 9)
        rows[:, 12] = np.random.default_rng(7).integers(1, 3, n)          # fresh 1 y 2 sin orden (lo que pasa la maquina)
        check(rig, rows, "frames de mandos saltados al azar")
        for p in (4, 124):
            check(rig, as_machine(rig.rows(800, ptch=p << 8, dept=127, fdbk=127, dist=127, move=127, beat=127, brng=1)),
                  "extremo PTCH %d, todo a tope" % p)
        check(rig, as_machine(rig.rows(12000, dept=60, dist=20, move=90)), "largo (4,4 s), MOVE")
        check(rig, as_machine(random_rows(rig, 1200, 5, 20)), "estado sucio, otra semilla", seed=0x3c96e1)

        packets, refs = [], []
        for t in range(8):
            rows = as_machine(random_rows(rig, 600, 300 + t, 25))
            rows[:, FIELDS.index("voic")] = 3
            ref, p = rig.prepare(rows)
            packets.append(p), refs.append(ref)
        mixed, cost = rig.run(packets, seed=0x65a55a)
        for t, ref in enumerate(refs):
            ok = np.array_equal(mixed[t], ref)
            if not ok:
                FAIL.append("pista %d de 8" % t)
            print("%-4s pista %d de 8 a la vez" % ("OK" if ok else "FAIL", t))
        print("cuatro pistas por nucleo, 4 pares: media", cost.means, "pico", cost.meters)
        print("FALLOS:", FAIL if FAIL else "ninguno")
        raise SystemExit(bool(FAIL))


if __name__ == "__main__":
    main()
