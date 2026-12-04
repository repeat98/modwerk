#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The Octatrack's hooks at base-owned stock sites, from events.json.

    python3 -B sdk/machines/octatrack/events.py --check   # generated files are current
    python3 -B sdk/machines/octatrack/events.py --write   # regenerate them

Generates the base's dispatch (elekloader/runtime_events.s), the loader's
table header (elekloader/runtime_events.h), the SDK header modules include
(include/modwerk_events.h), the reference table (HOOKS.md) and the hook
kinds the site checks packages against (site-events.json, read by
src/engine/elekloader/module-set.ts). The base patches each site with a jmp to
its dispatch; a runtime package subscribes (loader.h's hook words past
RUNTIME_ENC, build.py) and never patches the site. A hook with
no site ("site": null) is raised by a module instead: it calls the base's
modwerk_raise_<hook>(), which runs every handler and returns their answers OR'd
("results": "or"); one with "results": "each" (ev_in_use) the base asks itself, each
module on its own.
A raised hook with "after": a base-owned site at a stock routine's entry is raised
by the base instead, when that routine returns: the site's tail keeps the caller's
return address in modwerk_return_<site> and puts modwerk_after_<site> in its place,
so the routine must not run twice at once.
Its package asks for the entry by the hook's index (runtime.json "raise"): the
loader writes the address into a zero word of its image at install, so no package is
bound to one base build. A call event marked "rests" leaves out the handlers of a module
that answers ev_in_use 0 (the loader's RUNTIME_SITE_EVENT_RESTS, loader.c rest_poll).
A table marked "judged" (one at most) names the modules the base answers ev_in_use for: a contributor that does not
subscribe ev_in_use rests when the base says no track uses it (RUNTIME_SITE_EVENT_JUDGED, modwerk_machine_in_use).

Four kinds of hook (HOOKS.md): a `call` hook (the default) runs C handlers at
its site (a notification may name `base`, the base's own C function, which runs first); a `take` hook gives its site to one subscriber, whose detour-ABI entry
runs with the site's registers (modules whose handlers replay stock themselves);
a `table` has no site: modules contribute records (Elekloader's `contribute`) and
base code reads them, in (order, module id) order. A table may own stock sites the
base patches for its reader (the machine registry's chooser seams).
An `accessor` has no site or subscribers: its raise slot points at one base-owned
C provider, preserving its arguments and result rather than OR-ing handlers. To the
package builder it is a raised call event (load() gives it kind `call` and
`accessor`), so a module raises it exactly as any other; the loader and the site
refuse a subscription to it.

The registry and this file keep their names (events.json, events.py, runtime_events.*,
modwerk_events.h) until the next base build: the base's build_core.py and the loader's
build.py, both inputs of the base identity, load them by those paths.
"""
import argparse
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
REGISTRY = HERE / 'events.json'
FIRST = 4  # loader.h: RUNTIME_TICK, RUNTIME_DRAW, RUNTIME_KEY, RUNTIME_ENC come first
SAVED = 20  # d0-d1/a0-a2 the dispatch keeps for the stock continuation
KINDS = ('call', 'take', 'table', 'accessor')  # an accessor loads as a raised call (accessor: True)
REGISTERS = {'d0': 0, 'd1': 4, 'a0': 8, 'a1': 12, 'a2': 16}  # in the dispatch's saved frame
ROOM = 16  # a take hook's or table's subscribers, unless it says (call hooks: every module)
OUTPUTS = {'elekloader/runtime_events.s': 'asm', 'elekloader/runtime_events.h': 'loader',
           'include/modwerk_events.h': 'sdk', 'HOOKS.md': 'markdown',
           'site-events.json': 'browser'}


def load(path=REGISTRY):
    """The validated registry: {'sites': {address: site}, 'events': [event, ...]} with ints for addresses."""
    doc = json.loads(Path(path).read_text())
    if doc.get('schema') != 1 or doc.get('device') != 'octatrack' or doc.get('os') != '1.40C':
        raise ValueError('events.json: schema 1 for the Octatrack 1.40C')
    sites = {}
    for s in doc['sites']:
        at = int(s['site'], 16)
        if at in sites or at & 1 or s['length'] < 6 or s['length'] & 1 or not re.fullmatch('[0-9a-f]{64}', s['guard']):
            raise ValueError('events.json: site %s needs an even length of 6 or more and a SHA-256 guard' % s['site'])
        for action in ('head', 'tail', 'done'):
            lines = s[action] or []
            if any(not isinstance(x, str) for x in lines[1:]) or (lines and not isinstance(lines[0], str) and not (
                    action != 'head' and set(lines[0]) == {'stock'} and type(lines[0]['stock']) is int
                    and 2 <= lines[0]['stock'] <= s['length'] and not lines[0]['stock'] & 1)):
                raise ValueError('events.json: site %s %s is instructions; a tail or done may start with {"stock": n}: '
                                 'the site\'s first n stock bytes, copied from the user\'s OS at the base build' % (s['site'], action))
        sites[at] = dict(s, site=at)
    events, owned = [], []
    for i, e in enumerate(doc['events']):
        kind = e.get('kind', 'call')
        name = e.get('event', '')
        if kind not in KINDS or e.get('index') != FIRST + i:
            raise ValueError('events.json: %s needs a kind (%s) and the next hook index' % (name, ', '.join(KINDS)))
        room = e.get('room', 1 if kind == 'accessor' else ROOM if kind != 'call' else None)
        if room is not None and (type(room) is not int or not 1 <= room <= 128):
            raise ValueError('events.json: %s room is 1-128 subscribers' % name)
        if type(e.get('rests', False)) is not bool or (e.get('rests') and (kind != 'call' or e.get('site') is None)):
            raise ValueError('events.json: %s rests (true or false) only as a call event at a site' % name)
        if type(e.get('judged', False)) is not bool or (e.get('judged') and kind != 'table'):
            raise ValueError('events.json: %s judged (true or false) only as a table' % name)
        if kind == 'accessor':
            # A single base-owned C function. No subscriber may supply or replace it.
            # One empty row lets the existing loader admit any number of callers:
            # their raise slots are resolved and removed before the live row is built.
            if (e.get('site') is not None or e.get('length') or e.get('room') is not None or e.get('args')
                    or e.get('after') or e.get('subscribers') or e.get('results') != 'direct'
                    or not re.fullmatch('ev_[a-z0-9_]+', name)
                    or not re.fullmatch('modwerk_[a-z0-9_]+', e.get('provider', ''))
                    or not re.fullmatch(r'(?:int|unsigned) f\((?:void|(?:int|unsigned) [a-z_][a-z0-9_]*(?:, (?:int|unsigned) [a-z_][a-z0-9_]*)*)\)',
                                        e.get('prototype', ''))):
                raise ValueError('events.json: accessor %s needs one base provider, a C integer prototype, direct result '
                                 'and no site, arguments, room or subscribers' % name)
            events.append(dict(e, kind='call', accessor=True, site=None, length=0, room=1))
            continue
        if kind == 'call' and e.get('site') is None:  # raised by a module through modwerk_raise_<event>, or asked by the base ("each")
            if e.get('length') or e['args'] or e['results'] not in ('or', 'each') or not re.fullmatch('ev_[a-z0-9_]+', name) or room is not None:
                raise ValueError('events.json: raised event %s needs the next hook index, no length, room or arguments, '
                                 'and results "or" (raised) or "each" (the base asks each module)' % name)
            after = e.get('after')
            if after is not None and (e['results'] != 'or' or int(after, 16) not in sites or any(x.get('after') == int(after, 16) for x in events)):
                raise ValueError('events.json: %s is raised after a declared site no other event is raised after' % name)
            events.append(dict(e, kind=kind, site=None, length=0, room=None, after=after and int(after, 16)))
            continue
        if kind == 'table':
            if (e.get('site') is not None or not re.fullmatch('ot_[a-z0-9_]+', name) or type(e.get('record')) is not int
                    or e['record'] < 4 or e['record'] & 1 or (e.get('key') is not None and not (type(e['key']) is int and
                                                                                             0 <= e['key'] <= e['record'] - 4))):
                raise ValueError('events.json: table %s has no site, an ot_ name, a record size and an optional key offset' % name)
            for s in e.get('sites', []):
                at = int(s['site'], 16)
                if (at & 1 or not 2 <= s['length'] <= 32 or s['length'] & 1 or not re.fullmatch('[0-9a-f]{64}', s['guard'])
                        or s['op'] not in ('jmp', 'ptr', 'lea', 'own') or (s['op'] != 'own') != bool(s.get('target'))
                        or (s['op'] == 'jmp' and s['length'] < 6) or (s['op'] in ('ptr', 'lea') and s['length'] != (4 if s['op'] == 'ptr' else 6))):
                    raise ValueError('events.json: %s site %s: even address and length, a guard, op jmp/ptr/lea with its '
                                     'target or own' % (name, s['site']))
                owned.append(dict(s, site=at, table=name))
            events.append(dict(e, kind=kind, site=None, length=0, room=room))
            continue
        at = int(e['site'], 16)
        if (at not in sites or e['length'] != sites[at]['length'] or not re.fullmatch('ev_[a-z0-9_]+', name)):
            raise ValueError('events.json: %s needs the next hook index and a declared site' % name)
        if kind == 'take':
            arg = e.get('arg')
            if (e.get('entry') not in ('jmp', 'jsr') or (arg is not None and arg not in REGISTERS and
                                                          not re.fullmatch(r'd[2-7]|a[3-6]|u8:0x[0-9a-f]{8}', arg))):
                raise ValueError('events.json: take event %s needs entry jmp or jsr and arg null, a register or u8:0x...' % name)
            if any(x['site'] == at for x in events):
                raise ValueError('events.json: take event %s needs a site of its own' % name)
            events.append(dict(e, kind=kind, site=at, room=room))
            continue
        if e['results'] == 'mask':
            if (e['args'] != ['&scratch'] or e.get('maskRegister') not in ('d3', 'd4')
                    or not re.fullmatch(r'0x[0-9a-f]{8}', e.get('wide', ''))):
                raise ValueError('events.json: %s mask needs &scratch, d3/d4 and a wide target' % name)
        elif e['results'] != 'notify' and (e['results'].get('0') != 'next' or e['results'].get('*') not in ('tail', 'done')
                                         or any(v not in ('tail', 'done') for k, v in e['results'].items() if k != '0')):
            raise ValueError('events.json: %s results map 0 to next and every other value to tail or done' % name)
        if any(v == 'done' for v in (e['results'].values() if isinstance(e['results'], dict) else ())) and not sites[at]['done']:
            raise ValueError('events.json: %s drops calls at a site with no done code' % name)
        if e.get('base') is not None and (e['results'] != 'notify' or e['args'] or
                                          not re.fullmatch('modwerk_[a-z0-9_]+', str(e['base']))):
            raise ValueError('events.json: %s base handler is a modwerk_ C function on a notification with no arguments' % name)
        for a in e['args']:
            if a not in ('&d0', '&scratch') and a not in REGISTERS and not re.fullmatch(r'site\+\d+|d[2-7]|a[3-6]', a):
                raise ValueError('events.json: %s argument %s is &d0, site+N or a register at the site' % (name, a))
        events.append(dict(e, kind=kind, site=at, room=room))
    spans = sorted([(at, s['length']) for at, s in sites.items()] + [(s['site'], s['length']) for s in owned])
    if any(a + n > b for (a, n), (b, _) in zip(spans, spans[1:])):
        raise ValueError('events.json: two base-owned sites overlap')
    if any(e['kind'] == 'take' for e in events for x in events if x['kind'] == 'call' and x['site'] == e['site']):
        raise ValueError('events.json: a take event shares no site with call events')
    if sum(e.get('results') == 'each' for e in events) > 1:
        raise ValueError('events.json: one event the base asks each module (results "each"), at most')
    if sum(bool(e.get('judged')) for e in events) > (1 if any(e.get('results') == 'each' for e in events) else 0):
        raise ValueError('events.json: one judged table at most, and only beside the event the base asks each module')
    return dict(sites=sites, events=events, owned=owned)


def index(name, registry=None):
    """The hook index a package carries for an event."""
    for e in (registry or load())['events']:
        if e['event'] == name:
            return e['index']
    raise ValueError('No event %s in sdk/machines/octatrack/events.json' % name)


def raised(registry=None):
    """The events modules raise themselves: {event name: the base's entry symbol}."""
    return {e['event']: 'modwerk_raise_' + e['event'] for e in (registry or load())['events'] if by_modules(e)}


def by_modules(e):
    """A raised hook a module may raise: not one the base raises itself (after a stock routine returns, or on its own),
    and not one the base asks each module (results "each", ev_in_use)."""
    return bool(e.get('accessor')) or (_raised(e) and not e.get('after') and not e.get('raisedByBase'))


def _raised(e):
    """A raised hook: no site, the handlers' answers OR'd (by a module, or by the base)."""
    return e['kind'] == 'call' and e['site'] is None and e['results'] == 'or'


def base_sites(registry=None):
    """The patches the base build writes: (address, length, guard SHA-256, the dispatch symbol it jumps to)."""
    reg = registry or load()
    return [(at, s['length'], s['guard'], 'modwerk_site_%08x' % at) for at, s in sorted(reg['sites'].items())]


def owned_sites(registry=None):
    """The stock sites tables own, which the base's table readers patch: dicts with site, length, guard, op
    (jmp: a jmp to target; ptr: the 4-byte word becomes target's address; lea: an lea's operand, its opcode kept;
    own: the base leaves the stock bytes and its code rewrites them at run time), target, table."""
    return list((registry or load())['owned'])


def table(name, registry=None):
    """A table's entry."""
    for e in (registry or load())['events']:
        if e['event'] == name and e['kind'] == 'table':
            return e
    raise ValueError('No table %s in sdk/machines/octatrack/events.json' % name)


def _call(out, name, e, k):
    loop, end = '.L%s_%s' % (name, e['event']), '.L%s_%s_end' % (name, e['event'])
    if e.get('base'):  # the base's own C handler, before every module's (a notification with no arguments)
        out.append('        jsr     %s\n' % e['base'])
    out.append('| %s: %s\n        movea.l modwerk_runtime_event_row+%d,%%a2\n%s:\n'
               '        move.l  (%%a2)+,%%d0\n        beq     %s\n' % (e['event'], e['prototype'], 4 * k, loop, end))
    pushed = 0
    for a in reversed(e['args']):
        if a == '&scratch':
            out.append('        pea     %d(%%sp)\n' % (SAVED + pushed))
        elif a == '&d0':
            out.append('        pea     %d(%%sp)\n' % pushed)
        elif a in REGISTERS:  # the site's d0-d1/a0-a2, in the dispatch's saved frame
            out.append('        move.l  %d(%%sp),-(%%sp)\n' % (REGISTERS[a] + pushed))
        elif a[0] in 'da':  # d2-d7/a3-a6: the dispatch and every handler keep them
            out.append('        move.l  %%%s,-(%%sp)\n' % a)
        else:
            out.append('        move.l  %d(%%sp),-(%%sp)\n' % (SAVED + int(a[5:]) + pushed))
        pushed += 4
    out.append('        movea.l %%d0,%%a0\n        jsr     (%%a0)\n        lea     %d(%%sp),%%sp\n' % pushed)
    if e['results'] in ('notify', 'mask'):
        out.append('        bra     %s\n' % loop)
    else:
        out.append('        tst.l   %%d0\n        beq     %s\n' % loop)
        for value, action in sorted((k, v) for k, v in e['results'].items() if k not in ('0', '*')):
            out.append('        cmpi.l  #%d,%%d0\n        beq     .L%s_%s\n' % (int(value), name, action))
        out.append('        bra     .L%s_%s\n' % (name, e['results']['*']))
    out.append('%s:\n' % end)
    if e['results'] == 'mask':
        out.append('        move.l  %d(%%sp),%%d0\n        beq     .L%s_tail\n'
                   '        move.l  %%d0,%%%s\n        movem.l (%%sp),%%d0-%%d1/%%a0-%%a2\n'
                   '        lea     %d(%%sp),%%sp\n        jmp     %s\n'
                   % (SAVED, name, e['maskRegister'], SAVED + 4, e['wide']))


def _take(out, name, e, k, at):
    """One taker: each record {claims, entry} in order; claims 0 or nonzero takes. The entry then runs with every
    register and the stack as at the site (jsr: its rts returns past the site); entry 0 or no taker: stock."""
    loop = '.L%s_take' % name
    out.append('| %s (take, %s entry): the first record that claims the call\n'
               '        movea.l modwerk_runtime_event_row+%d,%%a2\n%s:\n        move.l  (%%a2)+,%%d0\n'
               '        beq     .L%s_tail\n        movea.l %%d0,%%a0\n        move.l  (%%a0),%%d0\n        beq     .L%s_entry\n'
               % (e['event'], e['entry'], 4 * k, loop, name, name))
    arg = e.get('arg')
    if arg in REGISTERS:
        out.append('        move.l  %d(%%sp),-(%%sp)\n' % REGISTERS[arg])
    elif arg and arg.startswith('u8:'):
        out.append('        mvz.b   %s,%%d1\n        move.l  %%d1,-(%%sp)\n' % arg[3:])
    elif arg:
        out.append('        move.l  %%%s,-(%%sp)\n' % arg)
    out.append('        movea.l %%d0,%%a0\n        jsr     (%%a0)\n%s        tst.l   %%d0\n        beq     %s\n'
               '.L%s_entry:\n        movea.l -4(%%a2),%%a0\n        move.l  4(%%a0),%%d0\n        beq     .L%s_tail\n'
               % ('        addq.l  #4,%sp\n' if arg else '', loop, name, name))
    if e['entry'] == 'jmp':
        out.append('        move.l  %%d0,%d(%%sp)\n        movem.l (%%sp),%%d0-%%d1/%%a0-%%a2\n        lea     %d(%%sp),%%sp\n'
                   '        rts\n' % (SAVED + 4, SAVED + 4))
    else:
        out.append('        move.l  %%d0,%d(%%sp)\n        lea     %#010x,%%a0\n        move.l  %%a0,%d(%%sp)\n        movem.l (%%sp),%%d0-%%d1/%%a0-%%a2\n'
                   '        lea     %d(%%sp),%%sp\n        rts\n' % (SAVED, at + e['length'], SAVED + 4, SAVED))


def _line(at, line):
    """A tail's line; {"stock": n}: a zero placeholder the base build fills with the site's own first n stock bytes
    (build_core.py: every global modwerk_stock_<address>_<n> is a stock reference, so no stock byte is carried)."""
    if isinstance(line, str):
        return '        %s\n' % line
    label = 'modwerk_stock_%08x_%d' % (at, line['stock'])
    return '        .globl  %s\n%s:\n        .space  %d | the site\'s own stock bytes\n' % (label, label, line['stock'])


def asm(reg):
    out = ['| SPDX-License-Identifier: GPL-3.0-or-later\n'
           '| Generated by sdk/machines/octatrack/events.py from events.json: do not edit.\n'
           '| The base owns these stock sites: each is a jmp here. Handlers come from the\n'
           '| loader\'s ordered tables (modwerk_runtime_event_row, one per event, 0-ended):\n'
           '| a call event\'s with the C convention, a take event\'s records {claims, entry};\n'
           '| d0-d1/a0-a2 are kept for the stock continuation.\n'
           '        .text\n        .globl  modwerk_events_code, modwerk_events_code_end\n'
           'modwerk_events_code:\n']
    for at, s in sorted(reg['sites'].items()):
        name = '%08x' % at
        here = [e for e in reg['events'] if e['site'] == at]
        take = here[0]['kind'] == 'take'
        frame = SAVED + (8 if take else 4 if here[0]['results'] == 'mask' else 0)
        out.append('\n| ---- %#010x: %s\n        .globl  modwerk_site_%s\nmodwerk_site_%s:\n' % (
            at, ', '.join(e['event'] for e in here), name, name))
        out += ['        %s\n' % line for line in s['head']]
        out.append('        lea     -%d(%%sp),%%sp\n        movem.l %%d0-%%d1/%%a0-%%a2,(%%sp)\n' % frame)
        if not take and here[0]['results'] == 'mask':
            out.append('        clr.l   %d(%%sp)\n' % SAVED)
        for e in here:
            (_take(out, name, e, e['index'] - FIRST, at) if take else _call(out, name, e, e['index'] - FIRST))
        for action in ('tail', 'done'):
            if s[action]:
                out.append('.L%s_%s:\n        movem.l (%%sp),%%d0-%%d1/%%a0-%%a2\n        lea     %d(%%sp),%%sp\n' % (name, action, frame))
                out += [_line(at, line) for line in s[action]]
    raised = list(filter(_raised, reg['events']))
    for e in raised:  # one short entry each; the loop is shared, so a hook costs the base ten bytes
        out.append('\n| ---- raised (by a module, or by the base): %s: %s; every handler runs, the answers OR\'d\n'
                   '        .globl  modwerk_raise_%s\nmodwerk_raise_%s:\n'
                   '        lea     modwerk_runtime_event_row+%d,%%a0\n        bra.w   modwerk_raise_row\n'
                   % (e['event'], e['prototype'], e['event'], e['event'], 4 * (e['index'] - FIRST)))
    if raised:
        out.append('\n| a0: the hook\'s row pointer. C convention: d0 the answers OR\'d, d2-d7/a2-a6 kept.\n'
                   'modwerk_raise_row:\n        lea     -8(%sp),%sp\n        movem.l %d2/%a2,(%sp)\n        moveq   #0,%d2\n'
                   '        movea.l (%a0),%a2\n.Lraise_next:\n        move.l  (%a2)+,%d0\n        beq     .Lraise_end\n'
                   '        movea.l %d0,%a0\n        jsr     (%a0)\n        or.l    %d0,%d2\n        bra     .Lraise_next\n'
                   '.Lraise_end:\n        move.l  %d2,%d0\n        movem.l (%sp),%d2/%a2\n        lea     8(%sp),%sp\n        rts\n')
    after = [e for e in reg['events'] if e.get('after')]
    for e in after:
        at = '%08x' % e['after']
        out.append('\n| ---- raised by the base when the routine at %#010x returns: %s\n'
                   '        .globl  modwerk_after_%s\nmodwerk_after_%s:\n        move.l  modwerk_return_%s,-(%%sp)\n'
                   '        pea     modwerk_runtime_event_row+%d\n        bra.w   modwerk_after_row\n'
                   % (e['after'], e['event'], at, at, at, 4 * (e['index'] - FIRST)))
    if after:
        out.append('\n| (sp): the hook\'s row pointer, 4(sp): the routine\'s caller. d0-d1/a0-a1 reach it as the routine left them.\n'
                   'modwerk_after_row:\n        lea     -16(%sp),%sp\n        movem.l %d0-%d1/%a0-%a1,(%sp)\n'
                   '        movea.l 16(%sp),%a0\n        bsr.w   modwerk_raise_row\n'
                   '        movem.l (%sp),%d0-%d1/%a0-%a1\n        lea     20(%sp),%sp\n        rts\n')
    for e in reg['events']:
        if e.get('accessor'):
            out.append('\n| ---- base accessor: %s; tail-call preserves every C argument and the result\n'
                       '        .globl  modwerk_raise_%s\nmodwerk_raise_%s:\n        jmp     %s:l\n'
                       % (e['event'], e['event'], e['event'], e['provider']))
    out.append('modwerk_events_code_end:\n')
    slots = ['modwerk_return_%08x' % e['after'] for e in reg['events'] if e.get('after')]
    if slots:  # the callers' return addresses, one per wrapped routine
        out.append('        .data\n        .balign 4\n' + ''.join('        .globl  %s\n%s: .long 0\n' % (x, x) for x in slots))
    return ''.join(out)


def loader(reg):
    spans = ', '.join('{%#010xu, %du}' % (e['site'] or 0, e['length']) for e in reg['events'])  # raised and tables: no span
    raised = [e for e in reg['events'] if by_modules(e)]
    raises = ', '.join('(uintptr_t)modwerk_raise_%s' % e['event'] if e in raised else '0' for e in reg['events'])
    names = ', '.join('%d %s' % (e['index'], e['event']) for e in reg['events'])
    rows, calls, words = [], 0, 0  # one flat row store: a call event a word per module, others their room
    for e in reg['events']:
        rows.append('(r) + %du * (RUNTIME_MODULES + 1u) + %du' % (calls, words))
        if e['room'] is None:
            calls += 1
        else:
            words += e['room'] + 1
    room = ', '.join('RUNTIME_MODULES' if e['room'] is None else '%du' % e['room'] for e in reg['events'])
    tables = ', '.join('1' if e['kind'] == 'table' else '0' for e in reg['events'])
    rests = ', '.join('1' if e.get('rests') else '0' for e in reg['events'])
    asked = [e['index'] - FIRST for e in reg['events'] if e.get('results') == 'each']
    judged = [e['index'] - FIRST for e in reg['events'] if e.get('judged')]
    owned = reg['owned']
    accessors = ('#define RUNTIME_SITE_EVENT_ACCESSORS { %s }\n' %
                 ', '.join('1' if e.get('accessor') else '0' for e in reg['events'])
                 if any(e.get('accessor') for e in reg['events']) else '')
    return ('/* SPDX-License-Identifier: GPL-3.0-or-later\n'
            ' * Generated by sdk/machines/octatrack/events.py from events.json: do not edit.\n'
            ' * The Octatrack\'s events at base-owned stock sites and its tables, as hook\n'
            ' * indices after loader.h\'s RUNTIME_ENC: %s. */\n'
            '#ifndef MODWERK_RUNTIME_EVENTS_H\n#define MODWERK_RUNTIME_EVENTS_H\n'
            '#define RUNTIME_SITE_EVENTS %du\n'
            '#define RUNTIME_SITE_EVENT_SPANS { %s }\n'
            '#define RUNTIME_SITE_EVENT_ROOM { %s }\n'
            '#define RUNTIME_SITE_EVENT_TABLES { %s }\n'
            '#define RUNTIME_SITE_EVENT_RESTS { %s }\n'
            '%s'
            '#define RUNTIME_SITE_EVENT_WORDS (%du * (RUNTIME_MODULES + 1u) + %du)\n'
            '#define RUNTIME_SITE_EVENT_ROWS(r) { %s }\n'
            '#define RUNTIME_OWNED_SITES %du\n'
            '#define RUNTIME_OWNED_SPANS { %s }\n'
            '%s'
            '#endif\n') % (names, len(reg['events']), spans, room, tables, rests,
                           accessors + ''.join('/* the event the base asks each module from the UI tick (loader.c rest_poll) */\n'
                                   '#define RUNTIME_SITE_EVENT_IN_USE %du\n' % k for k in asked) +
                           ''.join('/* the table whose contributors the base answers ev_in_use for (loader.c judged) */\n'
                                   '#define RUNTIME_SITE_EVENT_JUDGED %du\n' % k for k in judged), calls, words, ', '.join(rows), len(owned),
                           ', '.join('{%#010xu, %du, %du}' % (s['site'], s['length'], index(s['table'], reg) - FIRST)
                                     for s in owned) or '{0u, 0u, 0u}',
                           ''.join('extern const unsigned char modwerk_raise_%s[];\n' % e['event'] for e in raised) +
                           ('/* raised events: the base\'s entry a package\'s RUNTIME_RAISE hook word receives */\n'
                            '#define RUNTIME_SITE_EVENT_RAISES { %s }\n' % raises if raised else ''))


def sdk(reg):
    out = ['/* SPDX-License-Identifier: GPL-3.0-or-later\n'
           ' * Generated by sdk/machines/octatrack/events.py from events.json: do not edit.\n'
           ' * The Octatrack\'s hooks at stock sites the Modwerk base owns, and its tables\n'
           ' * (HOOKS.md). Subscribe or contribute with a module\'s runtime.json; never patch\n'
           ' * these sites. Call-hook handlers use the C convention: arguments on the\n'
           ' * stack, d0-d1/a0-a1 free, everything else kept, the result in d0. */\n'
           '#ifndef MODWERK_EVENTS_H\n#define MODWERK_EVENTS_H\n#include <stdint.h>\n\n'
           '#define MODWERK_EV_PASS 0  /* the next handler, then stock */\n'
           '#define MODWERK_EV_DROP 1  /* ev_voice_bind: stock does nothing */\n'
           '#define MODWERK_EV_STOCK 2 /* ev_voice_bind: stock now, no later handler */\n']
    if any(e['kind'] == 'take' for e in reg['events']):
        out.append('\n/* A take hook\'s subscription names one of these. claims (C convention) 0: it takes every call;\n'
                   ' * otherwise it takes the calls it returns nonzero for. entry: the code that gets the site, with every\n'
                   ' * register and the stack as there (it replays what the site held and returns to stock itself; a jsr\n'
                   ' * entry returns with rts); 0: stock runs at once and no later record is asked. */\n'
                   'struct modwerk_take { int (*claims)(unsigned arg); const void *entry; };\n')
    for e in reg['events']:
        if e.get('accessor'):
            out.append('\n/* %s (base-owned accessor): %s. %s. %s */\n#define MODWERK_%s %d\ntypedef %s;\n'
                       '/* Define `modwerk_%s *raise_%s` as a zero word in initialized data and list "%s" under '
                       '"raise" in runtime.json. Call through it; subscriptions are refused. */\n' % (
                           e['event'], e['when'], e['context'], e['contract'], e['event'].upper(), e['index'],
                           re.sub(r'^([\w ]+) f\(', r'\1 modwerk_%s(' % e['event'], e['prototype']),
                           e['event'], e['event'], e['event']))
            continue
        if e['kind'] == 'table':
            out.append('\n/* %s (table, contribute {"to": "%s", "order", "data"}): %s. %s. %s */\n#define MODWERK_%s %d\n%s\n' % (
                e['event'], e['event'], e['when'], e['context'][0].upper() + e['context'][1:], e['contract'],
                e['event'].upper(), e['index'], e['declaration']))
            continue
        where = ('raised by the base' if e['site'] is None and (e.get('after') or e.get('raisedByBase')) else
                 'asked by the base' if e['site'] is None and e['kind'] == 'call' and e['results'] == 'each' else
                 'raised by a module' if e['site'] is None else
                 '%#010x' % e['site'] + (', take: subscribe a struct modwerk_take' if e['kind'] == 'take' else '') +
                 (', rests: left out while the module answers ev_in_use 0' if e.get('rests') else ''))
        out.append('\n/* %s (%s): %s. %s. %s */\n#define MODWERK_%s %d\n' % (
            e['event'], where, e['when'], e['context'][0].upper() + e['context'][1:], e['contract'], e['event'].upper(), e['index']))
        if e['kind'] == 'call':
            out.append('typedef %s;\n' % re.sub(r'^(\w+(?: \*)?)\s*f\(', r'\1 modwerk_%s(' % e['event'], e['prototype']))
        if by_modules(e):  # runtime.json "raise": the loader points this zero word of the image at the base's entry
            out.append('/* Raise it: define `modwerk_%s *raise_%s` as a zero word in your image (initialized data, '
                       'not bss), list "%s" under "raise" in runtime.json and call through it; every handler\'s answer, OR\'d. */\n'
                       % (e['event'], e['event'], e['event']))
    out.append('\n#endif\n')
    return ''.join(out)


def markdown(reg):
    out = ['# Octatrack hooks at base-owned stock sites\n\n'
           'Generated by `sdk/machines/octatrack/events.py` from `events.json`: edit the registry, then run\n'
           '`python3 -B sdk/machines/octatrack/events.py --write`.\n\n'
           'The Modwerk base owns these stock sites and turns them into hooks, as Elekloader\'s core does for\n'
           '`ev_tick` and the others (rule 4: do not patch the shared sites, subscribe). A runtime package subscribes\n'
           'with `{"event", "fn", "order"}` (a module\'s `runtime.json`, or `build.py --subscribe HOOK:FN:ORDER`);\n'
           'the loader keeps each hook\'s handlers in (order, module id) order and refuses any package that\n'
           'patches one of these sites. Handlers use the C convention: arguments on the stack, d0-d1/a0-a1 free,\n'
           'everything else kept, the result in d0. C modules include `include/modwerk_events.h`.\n\n'
           'A **take** hook gives its site to one subscriber: its `fn` names a `struct modwerk_take` {claims, entry}.\n'
           'The records are asked in order; the first whose `claims` is 0 or returns nonzero for the call gets the site:\n'
           'its `entry` runs with every register and the stack as at the site (code that replays what the site held and\n'
           'returns to stock itself, as a detour does; a `jsr` entry returns with rts past the site), or with `entry` 0\n'
           'stock runs at once. With no taker stock runs. A **table** has no site: modules contribute records\n'
           '(`{"to", "order", "data"}` in runtime.json, `data` a symbol of the record) and base code reads them in\n'
           '(order, module id) order. Each take hook and table has a room: the loader refuses a package past it.\n\n'
           'A module **rests** until a track uses it: one that subscribes `ev_in_use` and answers 0 is left out of\n'
           'every hook whose kind says `rests`, so the frame interrupt never enters its code there; its other hooks\n'
           '(keys, pages, tables, project files) stay, so its setup still works. The base asks each module on its own\n'
           'from the UI tick and puts it back, in its (order, module id) place, at the first nonzero answer. A module\n'
           'that contributes a machine (`ot_machines`) and does not subscribe is answered for by the base: it rests while\n'
           'no track of any Part of the project, working or saved, is that machine, and wakes before a pick of it\n'
           'commits. So is a module with a DSP effect: it rests while no slot of the project names its effect id and no\n'
           'live slot runs it, and wakes before a pick of it is written. Any other module that does not subscribe never\n'
           'rests. Installing, replacing or removing a module wakes its position.\n'
           'A module can let its own detours rest too: `"rests": ["0x…"]` in its runtime.json names them, and while it\n'
           'answers 0 the base puts stock\'s bytes back there, then its patch at the next nonzero answer (never under a\n'
           'paused task\'s resume address). Stock runs those sites unpatched until the next UI tick wakes the module, so\n'
           'name only detours whose stock path is safe with the module\'s settings present for that tick.\n\n'
           'The names `events.json`, `events.py`, `modwerk_events.h` and runtime.json\'s `"event"` key stay until the\n'
           'next base build, which renames them; the base loads them by those paths.\n\n'
           '| hook | kind | site | when | prototype or record | result | order | context |\n|---|---|---|---|---|---|---|---|\n']
    for e in reg['events']:
        site = ('none' if e['kind'] != 'call' else 'none: the base raises it when the routine at %#010x returns' % e['after'] if e.get('after') else
                'none: the base raises it' if e.get('raisedByBase') else
                'none: the base asks each module from the UI tick' if e['results'] == 'each' else
                'none: a module calls the base\'s `modwerk_raise_%s` through a word the loader fills' % e['event']) if e['site'] is None else '%#010x' % e['site']
        proto = e['prototype'] if e['kind'] == 'call' else ('struct modwerk_take, %s entry, claims(%s)' % (e['entry'], e.get('arg') or 'nothing')
                                                            if e['kind'] == 'take' else '%d-byte record' % e['record'])
        out.append('| `%s` | %s | %s | %s | `%s` | %s | %s | %s |\n' % (
            e['event'], ('accessor' if e.get('accessor') else e['kind']) + (', rests' if e.get('rests') else ''), site, e['when'], proto,
            e['contract'], e['order'], e['context']))
    out.append('\n## Reviewed subscribers\n\n| hook | module | handler | order | what it does | evidence |\n|---|---|---|---|---|---|\n')
    for e in reg['events']:
        for s in e['subscribers']:
            out.append('| `%s` | %s | `%s` | %d | %s | %s |\n' % (e['event'], s['module'], s['fn'], s['order'], s['does'], s['evidence']))
    raisers = [(e, r) for e in reg['events'] for r in e.get('raisers', ())]
    if raisers:
        out.append('\n## Reviewed raisers\n\nA raised hook has no stock site: these modules call the base\'s entry and act on the answer.\n\n'
                   '| hook | module | where | what it does with the answer | evidence |\n|---|---|---|---|---|\n')
        out += ['| `%s` | %s | `%s` | %s | %s |\n' % (e['event'], r['module'], r['fn'], r['does'], r['evidence']) for e, r in raisers]
    out.append('\n## Why this order\n\n')
    out += ['- `%s`: %s\n' % (e['event'], e['orderEvidence']) for e in reg['events']]
    out.append('\n## The sites\n\n| site | bytes | stock SHA-256 | routine |\n|---|---|---|---|\n')
    out += ['| %#010x | %d | `%s` | %s |\n' % (at, s['length'], s['guard'], s['routine']) for at, s in sorted(reg['sites'].items())]
    if reg['owned']:
        out.append('\n## Sites the tables own\n\nThe base patches these for its table readers; no package may patch them: '
                   'contribute to the table instead.\n\n| site | bytes | table | base patch | stock SHA-256 | what |\n|---|---|---|---|---|---|\n')
        out += ['| %#010x | %d | `%s` | %s | `%s` | %s |\n' % (s['site'], s['length'], s['table'],
                                                              s['op'] + (' ' + s['target'] if s.get('target') else ''), s['guard'], s['what'])
                for s in sorted(reg['owned'], key=lambda s: s['site'])]
    return ''.join(out)


def browser(reg):
    """What the site checks of a package's hook words before it stages one (src/engine/elekloader/module-set.ts):
    each word's kind by hook index, a take hook's or table's room, a table's record size. No sites or guards."""
    kinds = {'call': lambda e: 'raise' if _raised(e) else 'call', 'take': lambda e: 'take', 'table': lambda e: 'table'}
    rows = []
    for e in reg['events']:
        row = dict(index=e['index'], event=e['event'], kind='accessor' if e.get('accessor') else kinds[e['kind']](e))
        if e['room'] is not None and not e.get('accessor'):
            row['room'] = e['room']
        if e['kind'] == 'table':
            row['record'] = e['record']
        rows.append(row)
    return json.dumps(dict(about='Generated by sdk/machines/octatrack/events.py from events.json: do not edit. The hook '
                                 'words an ABI 8 package may carry after the four core handlers, by hook index.',
                           events=rows), indent=1) + '\n'


def generate(reg=None):
    reg = reg or load()
    make = dict(asm=asm, loader=loader, sdk=sdk, markdown=markdown, browser=browser)
    return {path: make[kind](reg) for path, kind in OUTPUTS.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--write', action='store_true')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    stale = []
    for path, text in generate().items():
        target = HERE / path
        if args.write:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text)
        elif not target.is_file() or target.read_text() != text:
            stale.append(path)
    if stale:
        sys.exit('Stale generated event files (run events.py --write): ' + ', '.join(stale))


if __name__ == '__main__':
    main()
