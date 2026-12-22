#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Engines a base-bound package carries for the base's stock-DSP hook sites (ABI 10, docs/OCTATRACK_PACKAGE_DSP_HOOKS.md).

A packaged feature (dsp-sites.json "packaged": Analog BD) keeps nothing of its DSP in the base but a stub at its site,
one base word and the region its claims name. Its engine and initial words are built here, from the module's own
sources, into its package (sdk/runtime/loader/abi9.py `engine`), so a DSP change ships as a package and the base's
trust row, which pins only what is not DSP, stays as it is. Nothing here is a base input.

  analog_package(data, sdk, work, assemble)   # the Analog BD controller package (build.py's) with its engine

Authored module code only, assembled with the native toolchain (dsp_packages.assemble); no stock words.
"""
from contextlib import contextmanager
import hashlib
import importlib.util
import json
import math
import re
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import resident_dsp  # noqa: E402  (the engine-unit tools: two-origin relocations, long-form jumps)

SITES = HERE.parent / 'dsp-sites.json'
BRA_LONG = 0x0d10c0  # DSP56300 BRA with a long displacement in the next word: an exit's branch


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


abi9 = _load('hook_engines_abi9', HERE.parents[2] / 'runtime/loader/abi9.py')


@contextmanager
def analog_sources(sdk):
    """Load exact authored generators without writing their SDK/out directory."""
    paths = {'dsp909': 'modules/analog-bassdrum/dsp909.py',
             'dsp808': 'modules/analog-bassdrum/dsp808.py',
             'dsp_engine': 'modules/analog-bassdrum/dsp_engine.py',
             'ab_records': 'tools/build/ab_records.py',
             'ab_image': 'tools/build/ab_image.py'}
    old_path, previous = list(sys.path), {name: sys.modules.get(name) for name in paths}
    loaded = {}
    try:
        for name, path in paths.items():
            spec = importlib.util.spec_from_file_location(name, Path(sdk) / path)
            module = importlib.util.module_from_spec(spec)
            sys.modules[name] = module
            spec.loader.exec_module(module)
            loaded[name] = module
        yield loaded
    finally:
        sys.path[:] = old_path
        for name, module in previous.items():
            if module is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = module


def site(feature):
    """The catalogue's chain site that hosts a packaged feature, and that feature's regions (dsp-sites.json). The
    engine is built against the site's stock exit; at run time the base aims that exit at the chain's trampoline."""
    reg = json.loads(SITES.read_text())
    if not next(f for f in reg['features'] if f['bit'] == feature).get('packaged'):
        raise ValueError('Feature %d is not packaged' % feature)
    sites = [s for s in reg['sites'] if s['kind'] == 'chain' and feature in s['features']]
    if len(sites) != 1:
        raise ValueError('A packaged feature is a member of one chain site')
    return sites[0], [r for r in reg['regions'] if r['feature'] == feature]


def analog_text(sdk, cont):
    """Analog BD's authored engine text, leaving the stock source through stock P `cont`, and its initial X words."""
    with analog_sources(sdk) as loaded:
        ab = loaded['ab_image']
        layout, voices = ab.layout()
        return ab.text(cont, voices), ab.TABLES, ab.x_image(layout, voices)


def _unit(text, work, assemble):
    """`text` as a relocatable unit at base 0 (resident_dsp.engine_unit's method): words, relocations, labels."""
    a, b = resident_dsp.ENGINE_ORIGINS
    (first, labels), (other, moved) = (resident_dsp.assemble_authored(text, org, work, assemble) for org in (a, b))
    if len(first) != len(other) or {k: v - a for k, v in labels.items()} != {k: v - b for k, v in moved.items()}:
        raise ValueError('The engine assembles differently at two origins')
    words, relocations = [], []
    for i, (x, y) in enumerate(zip(first, other)):
        change = (y - x) & 0xffffff
        if change == 0:
            words.append(x)
        elif change == b - a:
            relocations.append(i); words.append((x - a) & 0xffffff)
        elif change == (a - b) & 0xffffff:
            relocations.append(i | 0x8000); words.append((x + a) & 0xffffff)
        else:
            raise ValueError('An engine word moves in a way the relocator cannot follow: %d' % i)
    return words, relocations, {k: v - a for k, v in labels.items()}


def placed(unit, base, target):
    """The unit's words at absolute P `base`, its exit pointed at stock P `target` (resident_engines.c's relocation)."""
    out = resident_dsp.relocate(unit, base)
    if unit['exit']:
        out[unit['exit']] = (target - (base + unit['exit'] - 1)) & 0xffffff
    return out


def exit_engine(name, feature, source, label, work, assemble, tables_p=()):
    """A packaged source that replaces the stock one, the same words on both cores: its one jump to the stock
    continuation is its site's exit, whose displacement the base writes per core. `source(cont)` is its text for stock
    P `cont`, its X address and its initial X words. `tables_p` replaces its last word, a nop under the tables' label. Proven: each core's own assembly, at the proof bases, equals
    these words placed there with that core's exit."""
    entry, regions = site(feature)
    exits = {tag: int(entry['exit'][tag], 16) for tag in ('A', 'B')}
    units = {}
    for tag, cont in exits.items():
        text, tables, init = source(cont)
        words, relocations, labels = _unit(text, work, assemble)
        if labels.get(label) != 0:
            raise ValueError(name + '\'s engine must begin with its entry ' + label)
        # Its exit: the one relocation naming a fixed address, the continuation, after a long branch.
        fixed = [r & 0x7fff for r in relocations if r & 0x8000 and (words[r & 0x7fff] + (r & 0x7fff) - 1) & 0xffffff == cont]
        if len(fixed) != 1 or words[fixed[0] - 1] != BRA_LONG:
            raise ValueError(name + '\'s engine must leave its site through one long branch to ' + hex(cont))
        exit = fixed[0]
        relocations = [r for r in relocations if r & 0x7fff != exit]
        words[exit] = 0
        units[tag] = dict(words=words, relocations=relocations, exit=exit, labels=labels, text=text)
    if (units['A']['words'], units['A']['relocations'], units['A']['exit']) != \
            (units['B']['words'], units['B']['relocations'], units['B']['exit']):
        raise ValueError(name + '\'s engine differs between the cores beyond its exit')
    unit = {k: units['A'][k] for k in ('words', 'relocations', 'exit')}
    for tag, cont in exits.items():
        for base in resident_dsp.ENGINE_PROOFS:
            fresh, _ = resident_dsp.assemble_authored(units[tag]['text'], base, work, assemble)
            if fresh != placed(unit, base, cont):
                raise ValueError('%s\'s placed engine differs from a fresh assembly at $%x on payload %s' % (name, base, tag))
    if tables_p:
        if unit['words'][-1] or unit['relocations'][-1] & 0x7fff == len(unit['words']) - 1:
            raise ValueError(name + '\'s engine must end with the nop its tables replace')
        unit['words'] = unit['words'][:-1] + list(tables_p)
    region = next(r for r in regions if r['space'] == 'x')
    if len(regions) != 1 or (tables, len(init)) != (int(region['start'], 16), int(region['words'], 16)):
        raise ValueError(name + '\'s initial words are not exactly its region (dsp-sites.json)')
    unit.update(init=init, address=tables, site=entry['index'],
                sha256=hashlib.sha256(b''.join(w.to_bytes(3, 'big') for w in unit['words'])).hexdigest())
    return unit


def analog_engine(sdk, work, assemble):
    entry, _ = site(resident_dsp.ANALOG_BD)
    return exit_engine('Analog BD', resident_dsp.ANALOG_BD, lambda cont: analog_text(sdk, cont), entry['label'], work, assemble)


def engine_price(name):
    """A DSP machine's price per voice for its engine header (<name>_dsp_price.json): the voice's, with the fixed
    per-core cost folded in (owner, 13 November 2026: it over-reserves at most three voices' share on a core and never
    under-charges), and the evidence's kind. Read here, not from machine-ports.json, so it is no controller source."""
    price = json.loads((Path(__file__).with_name(name + '_dsp_price.json')).read_text())
    kind = price['kind'].removesuffix('-instructions')  # machine_ports.py's spelling: <kind>-instructions
    if kind not in abi9.ENGINE_KINDS:
        raise ValueError('%s\'s price must be executed or hardware evidence, not %r.' % (name, price['kind']))
    return price['perVoice'] + price['perCoreWhileEnabled'], kind


def analog_price():
    return engine_price('analog_bd')


def analog_package(data, sdk, work, assemble):
    """The Analog BD controller package (build.py's, no DSP) as ABI 10, carrying its engine, initial words and price."""
    unit = analog_engine(sdk, work, assemble)
    cycles, kind = analog_price()
    return abi9.engine(data, unit['words'], unit['relocations'], unit['site'], 3, unit['exit'],
                       [('x', abi9.BOTH_CORES, unit['address'], unit['init'])], cycles=cycles, kind=kind)


def amiga_package(data, sdk, work, assemble):
    """The paired Amiga controller preprocesses FLEX and always returns to the chain."""
    entry, regions = site(16)
    if entry['index'] != 5 or len(regions) != 1 or regions[0]['space'] != 'x' or \
            (int(regions[0]['start'], 16), int(regions[0]['words'], 16)) != (0x3700, 0x140):
        raise ValueError('Amiga needs the source chain and its reserved X memory')
    root = Path(sdk) / 'modules/amiga/hybrid'
    text = (root / 'dispatch.asm').read_text() + '\n' + (root / 'engine.asm').read_text()
    words, relocations, labels = _unit(text, work, assemble)
    if labels['amiga_source'] != 0:
        raise ValueError('Amiga source must be the first word')
    unit = dict(words=words, relocations=relocations, exit=0)
    for base in resident_dsp.ENGINE_PROOFS:
        fresh, _ = resident_dsp.assemble_authored(text, base, work, assemble)
        if fresh != placed(unit, base, 0):
            raise ValueError('Amiga placement differs from assembly at $%x' % base)
    init = json.loads((root / 'initial-x.json').read_text())
    if len(init) != 0x140 or any(type(v) is not int or not 0 <= v < 1 << 24 for v in init):
        raise ValueError('Amiga needs a complete X initializer')
    return abi9.engine(data, words, relocations, entry['index'], 3, 0,
                       [('x', abi9.BOTH_CORES, 0x3700, init)], cycles=640, kind='executed')  # a record filled to its end runs 619 (hybrid/README.md)


def fm_x():
    """FM Synth's initial X words: poly.s's sine table, its slopes for one fractional multiply, and cleared state."""
    sine = [round(16384 * math.sin(i * math.tau / 256)) for i in range(257)]
    return [w & 0xffffff for w in sine[:256] + [(b - a) << 7 for a, b in zip(sine, sine[1:])]] + [0] * 0x40


def resting(data, addresses):
    """`data` with these 4-byte data sites resting with the module (octatrack-module-packages.py resting_references). A
    package row's "restingReferences" would come too late here: the flags are in the controller digest the base trusts."""
    host = _load('octatrack_module_packages_host', HERE.parents[3] / 'scripts/octatrack-module-packages.py')
    return host.resting_references(data, addresses)


def fm_package(data, sdk, work, assemble):
    """The paired FM Synth controller with its oscillators (modules/synth/dsp), which replace the track's source."""
    data = resting(data, ['0x400d6434', '0x400d6458'])  # the STATIC renderer and FLEX start entries (TESTING.md)
    text = (Path(sdk) / 'modules/synth/dsp/engine.asm').read_text()
    cycles, kind = engine_price('fm')
    unit = exit_engine('FM Synth', 32, lambda cont: (text.replace('@CONT@', '$%x' % cont), 0x7c00, fm_x()), 'fms_entry', work, assemble)
    return abi9.engine(data, unit['words'], unit['relocations'], unit['site'], 3, unit['exit'],
                       [('x', abi9.BOTH_CORES, unit['address'], unit['init'])], cycles=cycles, kind=kind)


CX_X = [0] * 0xb8  # 44 words a track and 8 to work in


def cx_tables():
    """CX OSC's P tables: the sine in Q14 with its forward differences in pairs, then the morphs' weights (sy_pcw)."""
    sine = [round(16384 * math.sin(i * math.tau / 256)) for i in range(257)]
    return [w & 0xffffff for a, b in zip(sine, sine[1:]) for w in (a, b - a)] + [((i * 1057021 >> 19) * 33026 >> 7) << 8 for i in range(64)]


def cx_package(data, sdk, work, assemble):
    """The CX OSC controller with its oscillators (modules/cx-osc/dsp), which replace the track's source."""
    text = (Path(sdk) / 'modules/cx-osc/dsp/engine.asm').read_text()
    cycles, kind = engine_price('cx')
    unit = exit_engine('CX OSC', 64, lambda cont: (text.replace('@CONT@', '$%x' % cont), 0x7e40, CX_X), 'cx_entry', work, assemble, cx_tables())
    return abi9.engine(data, unit['words'], unit['relocations'], unit['site'], 3, unit['exit'],
                       [('x', abi9.BOTH_CORES, unit['address'], unit['init'])], cycles=cycles, kind=kind)


GRAIN_X, GRAIN_WORDS = 0x7b92, 0x6e  # scratch for one track at a time


def grain_tables():
    """Grain's windows in P, Q23: NORMAL's first half and PERC, from the module's gran_tables.h."""
    text = (HERE.parents[2] / 'octatrack/modules/grain/gran_tables.h').read_text()
    hann, perc = ([int(v) for v in re.findall(r'\d+', text.split(name + '[256] = {')[1].split('}')[0])] for name in ('gran_hann', 'gran_perc'))
    if len(hann) != 256 or len(perc) != 256 or hann != hann[::-1]:
        raise ValueError('Grain\'s windows are not what its engine folds')
    return [v << 8 for v in hann[:128] + perc]


def grain_package(data, sdk, work, assemble):
    """The Grain controller with its mix (modules/grain/dsp): as Amiga, it fills the FLEX packet and returns to the chain."""
    entry, regions = site(128)
    if [(r['space'], int(r['start'], 16), int(r['words'], 16)) for r in regions] != [('x', GRAIN_X, GRAIN_WORDS)]:
        raise ValueError('Grain\'s scratch is not exactly its region (dsp-sites.json)')
    text = (Path(sdk) / 'modules/grain/dsp/engine.asm').read_text()
    words, relocations, labels = _unit(text, work, assemble)
    if labels['gr_entry'] != 0 or labels['gr_tables'] != len(words) - 1 or words[-1]:
        raise ValueError('Grain\'s engine must begin with its entry and end with the nop its windows replace')
    unit = dict(words=words, relocations=relocations, exit=0)
    for base in resident_dsp.ENGINE_PROOFS:
        fresh, _ = resident_dsp.assemble_authored(text, base, work, assemble)
        if fresh != placed(unit, base, 0):
            raise ValueError('Grain\'s placed engine differs from a fresh assembly at $%x' % base)
    cycles, kind = engine_price('grain')
    return abi9.engine(data, words[:-1] + grain_tables(), relocations, entry['index'], 3, 0,
                       [('x', abi9.BOTH_CORES, GRAIN_X, [0] * GRAIN_WORDS)], cycles=cycles, kind=kind)


PACKAGES = {'analog-bassdrum': analog_package, 'amiga': amiga_package, 'synth': fm_package,
            'cx-osc': cx_package, 'grain': grain_package}  # base-bound modules whose packages carry an engine
