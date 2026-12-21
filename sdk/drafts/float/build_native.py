"""Private development build only. Generate a FLOAT package and its exact controller row."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import tempfile

from verify_native import SDK, HERE, SEED, hooks, link, loader, run, verify
import machine_lease_policy
import stock_hook_controllers as policy

sys.path.insert(0, str(SDK/'runtime'))
import m68k_codegen

CROSS = 'm68k-elf-'
FEATURE = 16


def controller(work, symbols):
    imports = {key: symbols[key] for key in machine_lease_policy.IMPORTS}
    source = work/'imports.s'
    source.write_text(''.join(f'.global {key}\n.set {key}, {value:#x}\n' for key,value in imports.items()))
    run(CROSS+'as','-mcpu=54455',source,'-o',work/'imports.o')
    objects = []
    for name in ['machine','native']:
        obj = work/(name+'.o')
        run(CROSS+'gcc',*loader.CFLAGS,*m68k_codegen.FLAGS,'-c',HERE/(name+'.c'),'-o',obj)
        objects.append(obj)
    m68k_codegen.check_mcf54455(objects,CROSS+'objdump')
    image, syms, bss, reloc = loader.link_units(objects+[work/'imports.o'],CROSS,0,work,anywhere=True)
    offsets = machine_lease_policy.policy_offsets(work/'0.elf',0,imports,CROSS,('float_render','end_frame'))
    decl = loader.runtime_declaration(HERE)
    entries = loader.subscribe([loader.NONE]*len(loader.HANDLERS),loader.entries(decl),syms,raises=decl['raise'])
    data = loader.package(image,bss,entries,reloc,name='float',hashed=True,title='DRSYNTH',abi=8)
    return data, offsets


def package(work, symbols, host=None):
    """(package, trust row, executed price) against one base link. Runs every check of verify_native.py first."""
    price = verify(work,host)
    site, regions = hooks.site(FEATURE)
    if site['name'] != 'dsp_track_source' or site['features'] != [4,FEATURE]:
        raise ValueError('Expected the Analog BD and FLOAT source chain')
    region, = regions
    base = int(region['start'],16)
    if (region['space']!='x' or region['cores']!=['A','B'] or int(region['words'],16)!=len(SEED)
            or base!=0x7c00 or base+len(SEED)>0x7fb0):
        raise ValueError('Unexpected FLOAT region. Check both core ledgers and stream channels.')
    unit,index = link(work,base)
    ctrl,lease = controller(work,symbols)
    (work/'float.mwrm').write_bytes(ctrl) # the controller alone, whose stock records base_bound.py checks
    data = hooks.abi9.engine(ctrl,unit['words'],unit['relocations'],index,3,unit['exit'],
                             [('x',hooks.abi9.BOTH_CORES,base,SEED)],cycles=price,kind='executed')
    files = [HERE/name for name in ('machine.c','native.c','native.h','tables.h','runtime.json')]
    for rel in ['include/modwerk_events.h','include/modwerk_page.h','module-adapters/stock_hook_write_lease.h']:
        path = Path('machines/octatrack')/rel
        if (SDK/path).read_bytes() != (HERE.parents[1]/path).read_bytes():
            raise ValueError(f'Controller header differs across checkouts: {path}')
        files.append(SDK/path)
    entries = dict(entry=lease['entry'],beginReturn=lease['begin_return'],endReturn=lease['end_return'])
    inputs = {f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in files}
    contract = dict(schema=1,module='float',feature=FEATURE,revisions=list(policy.REVISIONS),
                    sourceHashes=inputs,entries={'float_render': entries})
    digest = hashlib.sha256(json.dumps(contract,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    row = dict(module='float',moduleId=loader.module_id('float'),controllerSha256=hooks.abi9.controller_sha256(data),
               sourcePolicySha256=digest,revisions=list(policy.REVISIONS),feature=FEATURE,requiredCores=3,
               version=1,imageBytes=int.from_bytes(data[8:12],'big'),entryName='float_render',**entries)
    return data, row, price


def build(work, args):
    data, row, price = package(work,json.loads(args.symbols.read_text()),args.host)
    rows = json.loads(args.policies.read_text())
    if any(r['feature']==FEATURE or r['moduleId']==row['moduleId'] for r in rows):
        raise ValueError('FLOAT feature or module id already in use')
    if not any(r['feature']==4 and r['module']=='analog-bassdrum' for r in rows):
        raise ValueError('Expected existing Analog BD policy')
    rows.append(row)
    policy.policies_c(rows)
    args.output.mkdir(parents=True,exist_ok=False)
    (args.output/'controller-policies.json').write_text(json.dumps(rows,indent=1))
    (args.output/'float.mwrm').write_bytes(data)
    print('Private ABI 10 package:',len(data),'bytes, executed price',price,'SHA-256',hashlib.sha256(data).hexdigest())


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ['symbols','policies','output']:
        parser.add_argument('--'+key,type=Path,required=True)
    parser.add_argument('--host',type=Path)
    with tempfile.TemporaryDirectory() as tmp:
        build(Path(tmp),parser.parse_args())
