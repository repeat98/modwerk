#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Cross-compatibility gate: every active Octatrack module must install beside every other.

    npm run modules:compat                 # every active module, every pair and the whole set
    npm run modules:compat -- <id>         # only what involves <id>
    npm run modules:compat -- --json       # the same, machine-readable (module:doctor reads it)
    npm run modules:compat -- --json --native-params  # include the native controls from the loaded manifests
    npm run modules:compat -- --with <id>  # also a folder under sdk/octabam/modules/ the catalogue does not list (module:doctor passes it)
    npm run modules:compat -- --base <commit> [--also <id>]  # as scripts/check-policy.json "scope" says, below

Reads declarations only, through octabam's claim model (manifests, the loader integration's port recipes
when present, the committed base package): no firmware, no emulator. Shared behaviour goes through hooks,
as in Elekloader (docs/ADAPTING.md, rule 4): the base owns each hook's stock site and modules subscribe
to it. Two owners may meet on stock bytes only where sdk/machines/octatrack/compatibility.json names both
modules and the address with a reason; the base's own exceptions are build_core.py's BASE_OWNS. Everything
else octabam's ledger refuses (DSP hooks, core-private Y, buffer regions, data ranges; FX ids only for two
replacements of one stock effect or a pinned id, since the base gives every effect its own) is checked
for every pair and for the whole active set. Two modules may not claim the same key gesture or stock screen
(compatibility.uiClaims in octamod.module.json) unless one lists the other in compatibility.conflicts, which the
configurator enforces.

With --base, the modules the change since that commit reaches are scripts/changed-modules.mjs's, plus --also and --with.
Under "scope": "library" every pair is compared, and a problem of modules all outside that set ends "(not from your change:
main is broken or the branch is behind)" and is reported on one "scope shadow: differs" line. Under "changed" only the
pairs with one of them are; rooms, relations, the DELAY table and the whole-set ledger stay whole. A changed set that
cannot be had (all modules, a failed or unreadable call) means every pair. An id to report on (`-- <id>`, --with) also
compares only the pairs with it, and the same problems come out. The pairs compared are counted (scripts/work_units.py).
"""
import ast
import bisect
import contextlib
import functools
import importlib.util
import itertools
import json
import re
import subprocess
import sys
import time
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP / 'sdk/octabam/tools'))
_units = importlib.util.spec_from_file_location('modwerk_work_units', APP / 'scripts/work_units.py')
work_units = importlib.util.module_from_spec(_units); _units.loader.exec_module(work_units)
POLICY = 'scripts/check-policy.json'
SUFFIX = 'not from your change: main is broken or the branch is behind'  # as scripts/modules.mjs says it
GUIDE = 'docs/module-guides/README.md#cross-compatibility'
RELATIONS = 'sdk/machines/octatrack/compatibility.json'
EVENTS = 'sdk/machines/octatrack/events.json'
# shortcut: the event registry is being written on another branch; until EVENTS exists on this branch, these
# are its two planned sites (working names). Delete this fixture once EVENTS lands: the gate reads the file.
PLANNED_EVENTS = [dict(event='ev_play_increment', site='0x40004100', length=8),
                  dict(event='ev_voice_bind', site='0x40006820', length=8)]
PORTS = 'sdk/machines/octatrack/module-adapters/machine_ports.py'
PORTS_JSON = 'sdk/machines/octatrack/module-adapters/machine-ports.json'
RECIPES = ('sdk/machines/octatrack/module-adapters/standalone-recipes.json',
           'sdk/machines/octatrack/module-adapters/candidate-recipes.json',
           'sdk/machines/octatrack/module-adapters/machine-recipes.json')
BASE = 'the Modwerk base'
PROBE = 0x400D7000  # ledger.check's probe address for a floating cave's emit pokes
ROUTES = {
    'subscribe': ('the base owns this site as a hook: subscribe a handler to the hook (subscribe: event, fn, '
                  'order in mod.json) instead of patching it', '#hooks'),
    'contribute': ('the base owns this stock site for a table (its machine registry or menu rows): contribute a record '
                   'to the table (contribute: to, order, data in runtime.json) instead of patching it', '#tables'),
    'event': ('two module hooks meet on this stock site: request a new base hook (one reviewed entry in '
              'sdk/machines/octatrack/events.json), then subscribe to it instead of patching', '#propose-a-hook'),
    'site': ('one owner per byte: patch other bytes, or request a new base hook if you need the same behaviour',
             '#propose-a-hook'),
    'cave': ('pick free space nobody else claims, or let the build place the unit (a floating Linked unit)',
             '#cross-compatibility'),
    'table': ('this stock table already has an owner: request a new base hook or a shared table instead of '
              'relocating it again', '#propose-a-hook'),
    'copy': ('copy these stock bytes from an unpatched location (identical bytes elsewhere in stock)',
             '#cross-compatibility'),
    'row': ('only one module may replace a stock effect, and a pinned effect id (its ColdFire code names it) is that '
            'module\'s: prefer another id', '#cross-compatibility'),
    'ui': ('change one so both work together; if the clash is deliberate, add the other module to compatibility.conflicts '
           'in your octamod.module.json, and the configurator never builds the two together', '#ui-claims'),
    'other': ('claim a resource nobody else uses, or request a base-owned region or hook for shared state',
              '#cross-compatibility'),
    'relation': (f'correct {RELATIONS}; every entry needs owner review', '#cross-compatibility'),
    'room': ('the base has room for fewer modules on this take hook or table than subscribe to it, so the unit refuses '
             'the last one to install: propose more room (an owner-reviewed change to events.json and the base)',
             '#hooks'),
}
# octabam ledger findings this gate already compares by exact byte range (with relations), not by message.
SPAN_FINDINGS = ('ColdFire cave', 'hook site', 'poke site', 'kept bytes', 'grown table')
# shortcut: gestures of modules listed before compatibility.uiClaims existed; their package recipes pin the manifest, so
# each moves into its octamod.module.json at its next version, and then leaves this list.
LISTED_UI_CLAIMS = {'playmodes': ['key:TRACK+UP', 'key:TRACK+DOWN'], 'output-matrix': ['key:CUE+LEVEL']}
HOOKS = ('detour', 'hook', 'base code')  # code sites: behaviour hooks
NOT_WRITES = ('keep', 'copy')
# The stock DELAY's coefficient table: 1,024 longwords it reads as 0x400d1ce0 + 4 * (x >> 6). Entries 508 and up (from
# 0x400d24d0) are zero in stock and look like free space; it reads them at default settings and at boot
# (sdk/octabam/docs/FAILURE_MODES.md, "A cave at 0x400d24d0 changes the stock DELAY"; docs/OCTATRACK_HARDWARE_TRAPS.md).
DELAY_TABLE, DELAY_TABLE_BYTES = 0x400d1ce0, 4 * 1024


def claims(m):
    """(kind, start, length, label) for what one module writes, owns, keeps or copies from stock."""
    from remix import ledger
    out = list(m.write_spans())
    out += [('linked unit', u.cave_addr, 6, u.label) for u in m.linked if u.cave_addr is not None]
    for c in m.cf_patches:
        if c.emit is not None:
            out += [('emit poke', a, max(len(e), len(w)), c.label)
                    for a, e, w in c.emit(c.cave_addr if c.cave_addr is not None else PROBE)[1]]
    if m.runtime is not None:
        out += [('runtime write', a, n, label) for a, n, label in ledger.runtime_write_spans(m)]
    out += [('table', t.old, 4 * t.count, t.label) for t in m.tables]
    out += [('keep', k.addr, len(k.expect), k.note or 'kept stock bytes') for k in m.keeps]
    out += [('copy', c.span.address, len(c.span), f'{u.label}:{c.symbol}') for u in m.linked for c in u.stock_copies]
    return out


def span(start, length):
    return f'0x{start:08x}..0x{start + length - 1:08x}'


def route(x, y):
    """Which route fixes this meeting of two claims, or None when they compose (reads beside reads)."""
    kinds = {x[0], y[0]}
    if kinds <= set(NOT_WRITES):
        return None
    if 'copy' in kinds:
        return 'copy'
    if 'owned' in kinds:
        return 'contribute'
    if 'event' in kinds:
        return 'subscribe'
    if 'table' in kinds:
        return 'table'
    if kinds & {'cave', 'linked unit'} and 'keep' not in kinds:
        return 'cave'
    return 'event' if kinds <= set(HOOKS) else 'site'


def pairs(items, scope=None, name=lambda item: item):
    """itertools.combinations(items, 2); with a scope (a set of names), only the pairs with an item it names, in the same
    order and without visiting the others."""
    if scope is None:
        return itertools.combinations(items, 2)
    marked = [i for i, item in enumerate(items) if name(item) in scope]
    return ((a, items[j]) for i, a in enumerate(items)
            for j in (range(i + 1, len(items)) if name(a) in scope else marked[bisect.bisect_right(marked, i):]))


def overlaps(owners, scope=None):
    """Every meeting of two owners' claims: (a, x, b, y, address, route). owners: {name: claims}."""
    for (a, ca), (b, cb) in pairs(sorted(owners.items()), scope, lambda owner: owner[0]):
        for x in ca:
            for y in cb:
                if x[1] < y[1] + y[2] and y[1] < x[1] + x[2] and route(x, y):
                    yield a, x, b, y, max(x[1], y[1]), route(x, y)


def describe(a, x, b, y, at, way):
    if way == 'copy':
        (c, cn), (p, pn) = ((x, a), (y, b)) if x[0] == 'copy' else ((y, b), (x, a))
        return (f'{cn} copies stock bytes {span(c[1], c[2])} ({c[3]}), but {pn} patches {span(p[1], p[2])} '
                f'({p[0]} {p[3]}): the copy depends on install order')
    if way == 'contribute':
        (e, _), (p, pn) = ((x, a), (y, b)) if x[0] == 'owned' else ((y, b), (x, a))
        return (f'{pn} patches {span(p[1], p[2])} ({p[0]} {p[3]}), which the table {e[3]} owns '
                f'({span(e[1], e[2])}): contribute to it in runtime.json instead of patching')
    if way == 'subscribe':
        (e, _), (p, pn) = ((x, a), (y, b)) if x[0] == 'event' else ((y, b), (x, a))
        return (f'{pn} patches {span(p[1], p[2])} ({p[0]} {p[3]}), which is the hook {e[3]} '
                f'({span(e[1], e[2])}): subscribe to it in mod.json instead of patching')
    return f'{a} ({x[0]} {x[3]}, {span(x[1], x[2])}) and {b} ({y[0]} {y[3]}, {span(y[1], y[2])}) both claim 0x{at:08x}'


def ui_claim(claim):
    """(kind, what, page) of one uiClaims entry; a key gesture's held keys in any order, then the key it presses."""
    kind, _, rest = claim.partition(':')
    rest, _, page = rest.partition('@')
    if kind == 'key':
        *held, last = rest.split('+')
        return kind, (frozenset(held), last), page or None
    return kind, rest, None


def ui_clashes(manifests, scope=None):
    """(a, claim, b, claim) for two modules taking the same key gesture or screen, unless one lists the other in
    compatibility.conflicts. A gesture without @PAGE takes it on every page. manifests: {id: its compatibility}."""
    for a, b in pairs(sorted(manifests), scope):
        if b in manifests[a].get('conflicts', ()) or a in manifests[b].get('conflicts', ()):
            continue
        for x in manifests[a].get('uiClaims', ()):
            for y in manifests[b].get('uiClaims', ()):
                (kx, wx, px), (ky, wy, py) = ui_claim(x), ui_claim(y)
                if kx == ky and wx == wy and (px is None or py is None or px == py):
                    yield a, x, b, y


def ledger_findings(selected, platform):
    """octabam's ledger on these modules (+ the platform modules they bridge), minus byte-range findings."""
    from dataclasses import replace
    from remix import ledger
    need = {o.module for m in selected for o in m.overrides} | {k for m in selected for k in m.requires}
    # Kept bytes are compared above; the ledger would read stock to compare two keeps.
    # Linked sources as POSIX paths: octabam's composition signature splits them on "modules/" (Windows has "\").
    posix = lambda m: replace(m, linked=tuple(replace(u, source=str(u.source).replace('\\', '/')) for u in m.linked))
    modules = ([once('ledger input', m, lambda: posix(replace(m, keeps=()))) for m in selected]
               + [once('platform input', platform[k], lambda: posix(platform[k])) for k in sorted(need) if k in platform])
    try:
        problems = ledger.check(modules)
    except (ValueError, SystemExit) as error:
        problems = [f'composition: {error}']
    # The base gives each effect its own id at install (dsp.c choose), so a shared preferred id installs; a shared stock id
    # (two replacements) or a pinned package's id does not. The ledger's 'fx2 id' finding ends with the id.
    fixed = {m.menu.fx2_id for m in selected if m.menu and (m.menu.replaces or m.name in pinned_ids())}
    return [p for p in problems if p.split(':', 1)[0] not in SPAN_FINDINGS
            and not (p.startswith('fx2 id:') and int(p.rsplit('0x', 1)[1], 16) not in fixed)]


def ledger_pairs(native, platform, scope):
    """(the two names, finding) for each pair the scope reaches, in pair order."""
    found, walked = [], 0
    for a, b in pairs(native, scope, lambda m: m.name):
        walked += 1
        found += [((a.name, b.name), text) for text in ledger_findings([a, b], platform)]
    work_units.count('pairs', walked)
    return found


_MEMO = None  # while check() runs: {(what, id(module)): (module, value)}


def once(what, m, compute):
    """compute() the first time for this module object while check() runs; every time otherwise."""
    if _MEMO is None:
        return compute()
    key = (what, id(m))
    if key not in _MEMO:
        _MEMO[key] = m, compute()  # holding m keeps its id from naming another object meanwhile
    return _MEMO[key][1]


@contextlib.contextmanager
def memoised():
    """octabam's ledger scans a module's DSP source again for every pair it is in: scan it once per run instead, in process
    (nothing on disk). Its Module objects are frozen, and nothing changes the sources during a run."""
    global _MEMO
    from remix import ledger
    saved = private_y, data_literals, curve_bank_claims = ledger.private_y, ledger.data_literals, ledger.curve_bank_claims

    def bank(selected):  # each module adds its own name to either list or not, so the lists join module by module
        found = [once('curve bank', m, lambda: curve_bank_claims([m])) for m in selected]
        return [n for tables, _ in found for n in tables], [n for _, hard in found for n in hard]
    _MEMO = {}
    ledger.private_y = lambda m: set(once('private y', m, lambda: private_y(m)))
    ledger.data_literals = lambda m, xbus: set(once(('data literals', xbus), m, lambda: data_literals(m, xbus)))
    ledger.curve_bank_claims = bank
    try:
        yield
    finally:
        ledger.private_y, ledger.data_literals, ledger.curve_bank_claims = saved
        _MEMO = None


@functools.cache
def pinned_ids():
    """Packages whose ColdFire code names their effect id (build.py --pinned): the base gives them that id or none."""
    packages = json.loads((APP / 'src/engine/assets/octatrack-module-packages.json').read_text(encoding='utf-8'))['packages']
    return {row['id'] for row in packages if row.get('pinned')}


def room_problems(hooks, rooms):
    """(event, room, modules) for each take event or table more modules use than it has room for. hooks: {module:
    events and tables it subscribes or contributes to}; rooms: {event: room}. A module counts once per event, as the
    loader's roomless() counts it (sdk/runtime/loader/loader.c)."""
    for event, room in sorted(rooms.items()):
        users = sorted(m for m, used in hooks.items() if event in used)
        if len(users) > room:
            yield event, room, users


def check(modules, base_sites=(), events=(), copies=None, relations=(), base_owns=(), platform=None, natives=None,
          subscriptions=None, manifests=None, hooks=None, rooms=None, scope=None, memo=True):
    """Problems for these active modules: [{'modules': [...], 'text': str, 'route': str}], plus 'gone' on a stale relation's.

    modules: octabam Module objects (all active); base_sites: (start, length, kind) the base patches;
    events: registry entries {event, site, length}; copies: {module name: [(address, length, label)]}
    from port recipes and packages; relations: the reviewed entries; base_owns: modules allowed on base sites;
    natives: {name: manifest module} for octabam's own ledger, which judges native compositions (default: modules);
    subscriptions: {module name: its runtime.json entries}; manifests: {module name: its octamod.module.json
    compatibility}, for the key gestures and screens it claims. A detour a subscription `replaces` stays out of the
    module's loader package (sdk/runtime/loader/build.py replaced()), so it claims nothing here.

    scope: names; only the pairs with one of them are compared (and those a relation names), while rooms, relations, the
    DELAY table and the whole-set ledger stay whole. A whole-set finding those pairs do not explain may be an unwalked
    pair's, which the whole run reports in its place: when it names a module of the scope, every pair goes through the
    ledger, so what involves the scope comes out as in the whole run. memo=False reads each module's sources for every
    pair, as octabam's ledger does alone (the findings are the same)."""
    problems, names = [], {m.name for m in modules}
    named = lambda text: {n for n in names if re.search(rf'\b{re.escape(n)}\b', text)}
    owners = {m.name: claims(m) for m in modules}
    by_event = {e['event']: e for e in events}
    for m in modules:
        for entry in (subscriptions or {}).get(m.name, ()):
            if 'replaces' not in entry:  # nothing it patched goes (a raised event owns no stock bytes either)
                continue
            e = by_event.get(entry.get('event'))
            if not e:
                problems.append(dict(modules=[m.name], text=f'{m.name} replaces {entry["replaces"]} for '
                                     f'{entry.get("event")}, which is not a site hook in {EVENTS}', route='event'))
                continue
            site = int(e['site'], 16)
            native = (natives or {}).get(m.name, m)  # a ported module no longer has the detours it replaced
            if not any(d.symbol == entry['replaces'] and d.site == site and (d.pad_to or 6) == e['length']
                       for d in native.detours):
                problems.append(dict(modules=[m.name], text=f'{m.name}\'s runtime.json replaces {entry["replaces"]}, '
                                     f'which is not its detour at {e["event"]}\'s site 0x{site:08x}', route='subscribe'))
                continue
            owners[m.name] = [c for c in owners[m.name] if not (c[0] == 'detour' and c[1] == site)]
    for name, items in (copies or {}).items():
        if name in owners:
            owners[name] += [('copy', a, n, label) for a, n, label in items]
    owners[BASE] = [('base ' + kind, a, n, 'site') for a, n, kind in base_sites]
    owners[BASE] += [('owned' if e.get('table') else 'event', int(e['site'], 16), e['length'], e['event']) for e in events]
    known_events = {e['event'] for e in events}

    def problem(involved, text, way, gone=()):
        # gone: the inactive modules it names; main() counts them as the problem's for the shadow, then drops the key
        problems.append(dict(modules=sorted(set(involved) & names), text=text, route=way, **({'gone': gone} if gone else {})))

    allowed, pending, used = {}, set(), set()
    for entry in relations:
        pair, sites, kind = entry.get('modules', []), entry.get('sites', []), entry.get('kind')
        if (len(pair) != 2 or pair[0] == pair[1] or not str(entry.get('reason', '')).strip() or not sites
                or (kind, bool(entry.get('owner')), bool(entry.get('event') and entry.get('until')))
                not in (('group-owned', True, False), ('pending-migration', False, True))):
            problem(pair, f'relation {pair}: needs two modules, a reason, its sites and a kind: group-owned (with '
                          f'the owner) or pending-migration (with the event and until)', 'relation')
            continue
        stale = [n for n in [*pair, *([entry['owner']] if entry.get('owner') else [])] if n not in names]
        if stale:
            problem(pair, f'relation {"+".join(pair)} names {", ".join(stale)}, which is no longer an active '
                          f'module: remove the entry', 'relation', stale)
            continue
        if kind == 'pending-migration' and entry['event'] not in known_events:
            problem(pair, f'relation {"+".join(pair)} waits for {entry["event"]}, which is not in {EVENTS}',
                    'relation')
            continue
        for site in sites:
            allowed[(frozenset(pair), int(site, 16))] = entry
            if kind == 'pending-migration':  # until both subscribe, they may still patch the event's site
                pending |= {(n, int(site, 16)) for n in pair}
    # A relation's pair is compared whatever the scope, or its sites would look unused.
    for a, x, b, y, at, way in overlaps(owners, scope if scope is None else scope | {n for key in allowed for n in key[0]}):
        if BASE in (a, b):
            module, base_claim = (b, x) if a == BASE else (a, y)
            if (module, at) in pending or (base_claim[0] not in ('event', 'owned') and module in base_owns):
                continue
            problem((module,), describe(a, x, b, y, at, way) + ('' if way == 'subscribe' else f'; {BASE} patches it'),
                    way)
        elif (frozenset((a, b)), at) in allowed:
            used.add((frozenset((a, b)), at))
        else:
            problem((a, b), describe(a, x, b, y, at, way), way)
    for key, entry in allowed.items():
        if key not in used:
            problem(key[0], f'relation {"+".join(entry["modules"])}: nothing meets at 0x{key[1]:08x} any more; '
                            f'remove the site', 'relation')
    for event, room, users in room_problems(hooks or {}, rooms or {}):
        problem(users, f'{", ".join(users)} use {event}, which has room for {room} module{"s" * (room != 1)}: '
                       f'{len(users)} cannot install together', 'room')
    for a, x, b, y in ui_clashes(manifests or {}, scope):
        problem((a, b), f'{a} ({x}) and {b} ({y}) take the same {"key gesture" if x.startswith("key:") else "screen"}', 'ui')
    # What a module's package and the base write, as they install on the base; a native manifest's pins are not built.
    for name, items in owners.items():
        for c in items:
            if c[0] not in NOT_WRITES and c[1] < DELAY_TABLE + DELAY_TABLE_BYTES and DELAY_TABLE < c[1] + c[2]:
                problem((name,), f'{name} writes {span(c[1], c[2])} ({c[0]} {c[3]}), inside the coefficient table the stock '
                                 f'DELAY reads ({span(DELAY_TABLE, DELAY_TABLE_BYTES)}): the zero run from 0x400d24d0 belongs '
                                 f'to it and is not free space, and anything written there changes how DELAY sounds', 'cave')
    native = [(natives or {}).get(m.name, m) for m in modules]
    with memoised() if memo else contextlib.nullcontext():
        whole = ledger_findings(native, platform or {})
        found = ledger_pairs(native, platform or {}, scope)
        told = {p['text'] for p in problems} | {text for _, text in found}
        if scope is not None and any(scope & named(text) for text in whole if text not in told):
            found = ledger_pairs(native, platform or {}, None)
    for pair, text in found:
        problem(pair, text, 'row' if text.startswith('fx2 id') else 'other')
    seen = {p['text'] for p in problems}
    for text in whole:
        if text not in seen:
            problem(named(text), f'whole set: {text}', 'row' if text.startswith('fx2 id') else 'other')
    return problems


def active_ids():
    """Catalogue modules the library offers (beta included), as src/catalog/availability.ts decides."""
    source = (APP / 'src/catalog/availability.ts').read_text(encoding='utf-8')
    lists = {}
    for name in ('BETA_MODULE_IDS', 'PAUSED_MODULE_IDS'):
        found = re.search(rf'export const {name}: readonly string\[\] = \[([^\]]*)\]', source)
        if not found:
            raise SystemExit(f'src/catalog/availability.ts: cannot read {name}; update scripts/module-compat.py')
        lists[name] = set(re.findall(r"'([^']+)'", found.group(1)))
    catalog = json.loads((APP / 'sdk/catalog.json').read_text(encoding='utf-8'))['modules']
    return [row['id'] for row in catalog
            if row['id'] not in lists['PAUSED_MODULE_IDS'] or row['id'] in lists['BETA_MODULE_IDS']]


def read_events():
    """The base's event sites and the sites its tables own: [{event, site, length, table}]. An event a module raises
    (no site) owns no stock bytes."""
    if not (APP / EVENTS).exists():
        return PLANNED_EVENTS
    out = []
    for e in json.loads((APP / EVENTS).read_text(encoding='utf-8'))['events']:
        if e.get('kind') == 'table':
            out += [dict(event=e['event'], site=s['site'], length=s['length'], table=True) for s in e.get('sites', [])]
        elif e.get('site') is not None:
            out.append(dict(event=e['event'], site=e['site'], length=e['length']))
    if not all(isinstance(e.get('event'), str) and re.fullmatch(r'0x[0-9a-fA-F]{8}', str(e.get('site')))
               and type(e.get('length')) is int and e['length'] > 0 for e in out):
        raise SystemExit(f'{EVENTS}: every hook needs event (its name), site (0x… stock address) and length; '
                         f'update read_events() in scripts/module-compat.py if the registry changed shape')
    return out


def read_rooms():
    """{event: room} for every take event and table, resolved as the base's generator resolves it (events.py)."""
    spec = importlib.util.spec_from_file_location('modwerk_events', APP / 'sdk/machines/octatrack/events.py')
    registry = importlib.util.module_from_spec(spec); spec.loader.exec_module(registry)
    return {e['event']: e['room'] for e in registry.load()['events'] if e.get('room') is not None}


def ported(modules):
    """Each module as its runtime package installs it: what its runtime.json (or its machine port,
    sdk/machines/octatrack/module-adapters/machine-ports.json) subscribes or contributes in place of a patch is the
    base's, so it is not the module's claim. A declaration that does not match the manifest is a problem."""
    spec = importlib.util.spec_from_file_location('modwerk_machine_ports', APP / PORTS)
    machine_ports = importlib.util.module_from_spec(spec); spec.loader.exec_module(machine_ports)
    out, problems = [], []
    for m in modules:
        try:
            out.append(machine_ports.ported(m))
        except (ValueError, KeyError) as error:
            out.append(m)
            problems.append(dict(modules=[m.name], text=f'{m.name}: its runtime.json or machine port does not match '
                                                        f'its manifest: {error}', route='subscribe'))
    return out, problems


def repository_inputs(extra=()):
    """Everything check() needs, read from this checkout. Problems loading a manifest are returned, not raised.
    `extra` names folders under sdk/octabam/modules/ to compare as if listed: an unlisted module, or the draft copy
    module:doctor --draft makes, so a clash shows before the catalogue entry exists (Track Mutes found its 23 in CI, #931)."""
    from remix import registry
    ids, load = active_ids(), []
    ids += [i for i in extra if i not in ids]
    try:
        known = registry.modules()
    except (ValueError, SystemExit) as error:  # the registry refuses duplicate keys and FX ids by name
        text = str(error)
        return ids, [], {}, [dict(modules=[i for i in ids if re.search(rf'\b{re.escape(i)}\b', text)], text=text,
                                  route='row' if 'FX2 id' in text else 'other')]
    # Stock effects share the registry and some share a module's name (stock FLANGER is "flanger"): map modules only,
    # or the gate judges the stock effect's declarations in the module's place.
    by_name = {m.name: m for m in known.values() if not m.is_stock}
    platform = {m.key: m for m in known.values() if m.name in registry.PLATFORM_NAMES}
    for i in ids:
        if i not in by_name:
            load.append(dict(modules=[i], text=(f'{i} has' if i in extra else f'{i} is in the catalogue but has')
                             + f' no sdk/octabam/modules/{i}/manifest.py', route='other'))
    base = json.loads((APP / 'src/engine/assets/octatrack-base.elemod').read_text(encoding='utf-8'))
    copies = {}
    for path in RECIPES:  # the loader integration's runtime ports; absent on branches without them
        if (APP / path).exists():
            for name, recipe in json.loads((APP / path).read_text(encoding='utf-8'))['ports'].items():
                rows = recipe.get('copies', []) + [c for t in recipe.get('tables', []) for c in t.get('copies', [])]
                copies.setdefault(name, []).extend((c['address'], c['length'], f'{Path(path).name} copy') for c in rows)
    for layout in json.loads((APP / 'src/engine/assets/usb-audio-packages.json').read_text(encoding='utf-8'))['layouts']:
        copies.setdefault('usb-audio-out-' + layout['id'], []).extend(
            (c['source'], c['bytes'], f'{o["label"]}:{c["section"]}') for o in layout['objects'] for c in o.get('stockCopies', []))
    owns = next(node.value for node in ast.parse((APP / 'sdk/machines/octatrack/elekloader/build_core.py').read_text(encoding='utf-8')).body
                if isinstance(node, ast.Assign) and any(getattr(t, 'id', '') == 'BASE_OWNS' for t in node.targets))
    subscriptions, hooks = {}, {}
    for i in ids:
        path = APP / 'sdk/octabam/modules' / i / 'runtime.json'
        if path.is_file():
            runtime = json.loads(path.read_text(encoding='utf-8'))
            subscriptions[i] = runtime.get('subscribe', [])
            hooks[i] = {e['event'] for e in subscriptions[i]} | {c['to'] for c in runtime.get('contribute', [])}
    for name, port in json.loads((APP / PORTS_JSON).read_text(encoding='utf-8'))['ports'].items():
        if name in ids:
            hooks.setdefault(name, set()).update({e['event'] for e in port.get('subscribe', [])}
                                                 | {c['to'] for c in port.get('contribute', [])})
    inputs = dict(base_sites=[(int(s['addr'], 16), s['len'], s['kind']) for s in base['sites']], events=read_events(),
                  subscriptions=subscriptions, hooks=hooks, rooms=read_rooms(),
                  copies=copies, relations=json.loads((APP / RELATIONS).read_text(encoding='utf-8'))['relations'],
                  base_owns=ast.literal_eval(owns), platform=platform,
                  manifests={i: {'uiClaims': LISTED_UI_CLAIMS.get(i, []), **json.loads(p.read_text(encoding='utf-8'))['compatibility']}
                             for i in ids if (p := APP / 'sdk/octabam/modules' / i / 'octamod.module.json').is_file()})
    natives = [by_name[i] for i in ids if i in by_name]
    modules, mismatched = ported(natives)
    inputs['natives'] = {m.name: m for m in natives}
    return ids, modules, inputs, load + mismatched


def changed_set(base):
    """Octatrack module ids changed since `base` (scripts/changed-modules.mjs), or None for every module: when the change
    reaches the whole library, and when the call fails, times out or answers something unreadable."""
    try:
        run = subprocess.run(['node', 'scripts/changed-modules.mjs', '--base', base, '--json'], cwd=APP, capture_output=True,
                             encoding='utf-8', timeout=120)
        result = json.loads(run.stdout) if run.returncode == 0 else None
        if result['all'] is False and isinstance(result['modules'], list) and all(
                isinstance(m, dict) and isinstance(m.get('id'), str) and isinstance(m.get('machine'), str)
                for m in result['modules']):
            return {m['id'] for m in result['modules'] if m['machine'] == 'octatrack'}
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, KeyError):
        pass
    return None


def policy_scope():
    """"library" or "changed", from scripts/check-policy.json (scripts/check-policy.mjs explains the switches)."""
    scope = json.loads((APP / POLICY).read_text(encoding='utf-8')).get('scope')
    if scope not in ('library', 'changed'):
        raise SystemExit(f'{POLICY}: scope is {json.dumps(scope)}; it takes "library" or "changed". '
                         f'Restore it from main: git checkout origin/main -- {POLICY}')
    return scope


def native_params(ids, modules):
    return {module_id: [dict(slot=slot, name=p.name.decode('ascii', 'replace') if p.name is not None else None,
                             default=p.default, count=p.count, formatter=p.formatter.value if p.formatter else None,
                             labels=list(p.labels) if p.labels else None, mode=slot == getattr(module, 'mode_slot', None),
                             widget=p.widget_word if getattr(p, 'only_widget_word', False) and p.widget_word else None)
                        for slot, p in enumerate(module.params) if p.active]
            for module_id, module in zip(ids, modules)}


def main(argv):
    started = time.perf_counter()
    sys.stdout.reconfigure(encoding='utf-8')  # the report prints '✗'; a Windows pipe defaults to the ANSI code page
    valued = {i + 1 for i, a in enumerate(argv) if a in ('--base', '--also')}
    if any(i == len(argv) or argv[i].startswith('--') for i in valued):
        raise SystemExit('--base takes a commit and --also a module id: npm run modules:compat -- --base <commit> --also <id>')
    as_json, only = '--json' in argv, [a for i, a in enumerate(argv) if not a.startswith('--') and i not in valued]
    extra = [argv[i + 1] for i, a in enumerate(argv[:-1]) if a == '--with']
    base = [argv[i] for i in sorted(valued) if argv[i - 1] == '--base'][-1:]
    changed = changed_set(base[0]) if base else None
    reached = None if changed is None else changed | set(extra) | {
        re.sub(r'^octatrack[/:]', '', argv[i]) for i in valued if argv[i - 1] == '--also'}
    narrowed = reached is not None and policy_scope() == 'changed'
    ids, modules, inputs, problems = repository_inputs(extra)
    if modules:
        problems += check(modules, **inputs, scope=set(only) if only else reached if narrowed else None)
    if only:
        problems = [p for p in problems if set(only) & set(p['modules'])]
    named = [{*p['modules'], *p.pop('gone', ())} for p in problems]
    outside = [p for p, n in zip(problems, named) if reached is not None and p['modules'] and not reached & n]
    for p in outside:
        p['text'] += f' ({SUFFIX})'
    if outside:
        print('scope shadow: differs (' + '; '.join(dict.fromkeys(f"{'+'.join(p['modules'])} outside the change"
                                                                  for p in outside)) + ')', file=sys.stderr)
        work_units.count('scopeShadow')
    for p in problems:
        p['fix'], anchor = ROUTES[p['route']]
        p['guide'] = GUIDE.split('#')[0] + anchor
    k = len(reached & set(ids)) if narrowed and not only else len(ids)  # under "changed": the pairs with a changed module
    summary = dict(active=len(ids), pairs=k * (len(ids) - 1) - k * (k - 1) // 2, relations=len(inputs.get('relations', [])),
                   events=len(inputs.get('events', [])), problems=len(problems),
                   seconds=round(time.perf_counter() - started, 2), notActive=[i for i in only if i not in ids],
                   full=[dict(event=e, room=r, modules=u) for e, r in sorted(inputs.get('rooms', {}).items())
                         if len(u := sorted(m for m, used in inputs.get('hooks', {}).items() if e in used)) == r],
                   pending=[dict(modules=r['modules'], event=r['event'], until=r['until'])
                            for r in inputs.get('relations', []) if r.get('kind') == 'pending-migration'])
    if as_json:
        report = dict(problems=problems, summary=summary)
        if '--native-params' in argv:
            report['nativeParams'] = native_params(ids, modules)
        print(json.dumps(report))
    else:
        for p in problems:
            print('✗ ' + p['text'])
            print('    fix: ' + p['fix'] + ' (' + p['guide'] + ')')
        for f in summary['full']:
            print(f"· {f['event']} is full: room for {f['room']} ({', '.join(f['modules'])}); another module that uses it "
                  f"needs more room first ({GUIDE.split('#')[0]}#hooks)")
        for i in summary['notActive']:
            print(f'· {i} is not an active catalogue module (paused or unlisted), so it is not compared')
        print(f"Cross-compatibility: {summary['active']} active Octatrack modules, {summary['pairs']} pairs and the "
              f"whole set, {summary['events']} hooks, {summary['relations']} reviewed relations; "
              f"{len(problems)} problem(s) in {summary['seconds']}s")
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
