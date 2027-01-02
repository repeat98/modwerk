#!/usr/bin/env python3
"""Report necessary source-engine declarations. This check never talks to a device."""
import ast
import json
from pathlib import Path
import sys


def blockers(machine):
    sites = json.loads((machine / 'dsp-sites.json').read_text())
    binding = json.loads((machine / 'base-binding.json').read_text())
    source = next(site for site in sites['sites'] if site['name'] == 'dsp_track_source')
    features = {item['name']: item['bit'] for item in sites['features'] if item.get('packaged')}
    if features.get('amiga') not in source['features']:
        yield f"Site {source['index']} has no packaged Amiga source feature."
    if 'amiga' not in binding['controllers']:
        yield "The base binding has no Amiga controller."
    builder = machine / 'module-adapters/hook_engines.py'
    module = ast.parse(builder.read_text())
    names = {key.value for node in module.body if isinstance(node, ast.Assign)
             and any(isinstance(t, ast.Name) and t.id == 'PACKAGES' for t in node.targets)
             and isinstance(node.value, ast.Dict) for key in node.value.keys if isinstance(key, ast.Constant)}
    if 'amiga' not in names:
        yield 'The hook engine builder has no Amiga package.'


if __name__ == '__main__':
    sdk = Path(__file__).resolve().parents[4]
    machine = sdk / 'machines/octatrack'
    problems = list(blockers(machine))
    if problems:
        print('Hybrid package unavailable.')
        print(*problems, sep='\n')
        sys.exit(1)
    print('Declarations found. Validate placement, transport, admission and the exact build before a RAM trial.')
