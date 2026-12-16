#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a Model:Cycles runtime module from C sources that patches stock code at declared sites, contributes a
record to one of the base's tables, or both.

    python3 -B sdk/machines/model-cycles/tools/build_sites.py MODULE.c [MORE.c ...] --sites SITES.json -o MODULE.mwrm
    python3 -B sdk/machines/model-cycles/tools/build_sites.py MACHINE.c --contribute mw_machines=RECORD:50 -o M.mwrm

The runtime loader's build.py (sdk/runtime/loader) links the module; each site in SITES.json, in a machine base's
base.json format (addr, len, stockSha256, op jsr or jmp, target: a function of the module), becomes an ABI 7 site:
the op to the target, NOPs after it, the target word a relocation. The package carries the stock bytes' SHA-256 and
no stock byte; the base checks the running code against it before it patches, and puts the stock bytes back at an
undo or a removal. --contribute TABLE=SYMBOL:ORDER puts the record SYMBOL into the table (events.json: mw_machines,
include/mc/machine.h) by the Model:Cycles' own registry (events.py), where build.py reads the Octatrack's. build.py
itself stays as it is: it is one of the files the Octatrack base is built from.
"""
import argparse
import importlib.util
import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
_spec = importlib.util.spec_from_file_location('runtime_loader_build', ROOT / 'sdk/runtime/loader/build.py')
build = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(build)
_spec = importlib.util.spec_from_file_location('model_cycles_events', ROOT / 'sdk/machines/model-cycles/events.py')
events = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(events)

OPCODES = {'jsr': b'\x4e\xb9', 'jmp': b'\x4e\xf9'}  # absolute long: the target word follows at offset 2


def c_sites(declared, symbols):
    """The package's sites: (address, stock SHA-256, new bytes, relocated offsets, flags, length)."""
    sites = []
    for site in declared:
        address, length, op, target = int(site['addr'], 16), site['len'], site.get('op'), site.get('target')
        if op not in OPCODES or target not in symbols or symbols[target] & 1 or length < 6 or length & 1:
            raise ValueError('Site %s: op jsr or jmp to a function of the module, at least 6 bytes, an even length.'
                             % site.get('addr'))
        code = OPCODES[op] + struct.pack('>I', symbols[target]) + b'\x4e\x71' * ((length - 6) // 2)
        sites.append((address, bytes.fromhex(site['stockSha256']), code, [2], 0, length))
    return sites


def contributions(specs):
    """--contribute TABLE=SYMBOL:ORDER, each a table of the Model:Cycles' registry, as build.py's entries."""
    tables = {e['event'] for e in events.load()['events'] if e['kind'] == 'table'}
    entries = []
    for spec in specs:
        table, _, rest = spec.partition('=')
        symbol, _, order = rest.partition(':')
        if table not in tables or not symbol or not order.isdigit() or not 0 <= int(order) < 255:
            raise ValueError('--contribute TABLE=SYMBOL:ORDER, TABLE one of %s, ORDER 0-254: %r' % (sorted(tables), spec))
        entries.append({'event': table, 'fn': symbol, 'order': int(order)})
    return entries


def build_sited(sources, cross, module, declared, contribute=()):
    """build.py's build_c, with the declared sites added to its package (hashed, titled by the module's name) and
    its records in the Model:Cycles' tables."""
    found = {}
    link_units, package, site_events = build.link_units, build.package, build.site_events

    def linked(*args, **kwargs):
        result = link_units(*args, **kwargs)
        found['symbols'] = result[1]
        return result

    def packed(image, bss, hooks, offsets, sites=(), **kwargs):
        sites = list(sites) + c_sites(declared, found['symbols'])
        kwargs.update(hashed=True, title=module[:15])
        return package(image, bss, hooks, offsets, sites, **kwargs)

    build.link_units, build.package, build.site_events = linked, packed, events.load
    try:
        return build.build_c(sources, cross, module, subscriptions=contributions(contribute))
    finally:
        build.link_units, build.package, build.site_events = link_units, package, site_events


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('sources', type=Path, nargs='+')
    parser.add_argument('--sites', type=Path, help='a JSON list of stock-code sites (base.json format)')
    parser.add_argument('--contribute', action='append', default=[], metavar='TABLE=SYMBOL:ORDER',
                        help="a record for one of the base's tables (mw_machines), repeatable")
    parser.add_argument('-o', '--output', type=Path, required=True)
    parser.add_argument('--cross', default='m68k-elf-')
    args = parser.parse_args()
    if not args.sites and not args.contribute:
        parser.error('--sites, --contribute or both')
    declared = json.loads(args.sites.read_text()) if args.sites else []
    try:
        data = build_sited(args.sources, args.cross, args.output.stem, declared, args.contribute)
    except ValueError as error:
        sys.exit(str(error))
    args.output.write_bytes(data)
    print('%s: %d bytes, %d stock-code sites, %d records' % (args.output, len(data), len(declared), len(args.contribute)))


if __name__ == '__main__':
    main()
