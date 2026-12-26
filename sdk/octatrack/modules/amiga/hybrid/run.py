#!/usr/bin/env python3
"""From the Modwerk root, run python3 -B /path/to/run.py [--frames 640]."""
import argparse, json, os, subprocess as sp, sys, tempfile
from pathlib import Path
src = Path(__file__).resolve().parent
repo = Path.cwd()
mod = repo/'sdk/octatrack/modules/amiga'
sys.path.insert(0,str(repo/'sdk/octatrack/tools'))
import dsp_gate as G

def coldfire(tmp, mode):
    c=mod/'amiga.c'
    elf=tmp/(mode+'.elf')
    image=tmp/(mode+'.bin')
    flags='-mcpu=5475 -msoft-float -O2 -ffreestanding -fno-builtin -fno-common -fno-jump-tables -fno-asynchronous-unwind-tables -fno-ident -fomit-frame-pointer'.split()
    if mode=='candidate':
        flags.append('-DAMIGA_HYBRID_DSP')
    sp.run(['m68k-elf-gcc',*flags,'-I',src,'-I',repo/'sdk/machines/octatrack/module-adapters','-I',repo/'sdk/machines/octatrack/include','-c',c,'-o',tmp/'cf.o'],check=True)
    sp.run(['m68k-elf-ld','-Ttext=0x47031000','--defsym=modwerk_controller_write_begin=0x4702f000',
            '--defsym=modwerk_controller_write_end=0x4702f100','-e','amiga_render',tmp/'cf.o','-o',elf],check=True)
    sp.run(['m68k-elf-objcopy','-O','binary','-j','.text','-j','.rodata','-j','.data',elf,image],check=True)
    syms={l.split()[-1]:l.split()[0] for l in sp.check_output(['m68k-elf-nm',elf],text=True).splitlines()}
    return [image, syms['amiga_start'],syms['amiga_render'],syms.get('rejected','0')]

def host(tmp):
    emu=Path(os.environ.get('OT_EMU_BUILD',Path.home()/'.cache/modwerk-upstream/octabam/out/emu'))
    d=emu/'CMakeFiles/ot_tapeecho_cpu_test.dir'
    flags=[w for l in (d/'flags.make').read_text().splitlines() if l.startswith('CXX_') for w in l.split()[2:]]
    links=(d/'link.txt').read_text().split(' -o ot_tapeecho_cpu_test')[1].split()
    binary=tmp/'bench'
    if not binary.exists() or binary.stat().st_mtime < max((src/k).stat().st_mtime for k in ('bench.cpp','observer.h')):
        sp.run(['c++',*flags,'-flto=4',src/'bench.cpp','-o',binary,*links],cwd=emu,check=True)
    return binary

def check_tables():
    # Keep the interpreter's reference setup and the installed X image in sync.
    words = [0] * 320
    for voice in range(4):
        words[24*voice] = 65536
    for k in range(128):
        words[0x80+k] = 1048576 // (16+k)
    for k in range(13):
        words[0x100+k] = (65535 << (12-k)) & 65535
        words[0x110+k] = 0 if k == 12 else (1 << (11-k))-1
    for k in range(2,17):
        words[0x120+k] = 8388608 // k
    if json.loads((src/'initial-x.json').read_text()) != words:
        raise ValueError('Package X image differs from the DSP reference setup')


def run(tmp,args):
    check_tables()
    binary=host(tmp)
    cf=[str(x) for k in ('current','candidate') for x in coldfire(tmp,k)]
    engine=(src/'engine.asm').read_text()
    engine=(src/'dispatch.asm').read_text()+'\n'+engine
    a=G.assemble(engine,tmp)
    issues=G.trap_problems(a)
    if issues: raise RuntimeError(issues[:20])
    if len(a.words) > 2048:
        sys.exit('DSP implementation exceeds engine capacity')
    print(f'{len(a.words)} DSP P words. Assembly round-trip passed.',flush=True)
    (tmp/'listing').write_text('\n'.join(l.text for l in G.disassemble(a)))
    result=sp.run([binary,*cf,a.blob,str(args.frames)],cwd=tmp,text=True,capture_output=True)
    for l in result.stderr.splitlines():
        print(l,file=sys.stderr)
    result.check_returncode()
    rows=json.loads(result.stdout[result.stdout.index('[\n'):])
    for r in rows:
        r['saved_pct']=round(100*(1-r['candidate']/r['current']),1)
        print(r,flush=True)
    report={'frames_per_case':args.frames,'dsp_p_words':len(a.words),'rows':rows}
    if args.report: Path(args.report).write_text(json.dumps(report,indent=2)+'\n')
    if any(r['mismatch'] for r in rows):
        sys.exit('unexpected audio difference')

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--frames',type=int,default=640)
    p.add_argument('--report')
    p.add_argument('--build',type=Path,help='Keep intermediates in this private scratch directory')
    args=p.parse_args()
    if args.frames<1: p.error('Choose a positive frame count')
    if args.build:
        args.build.mkdir(exist_ok=True,parents=True)
        run(args.build.resolve(),args)
    else:
        with tempfile.TemporaryDirectory() as d: run(Path(d),args)
