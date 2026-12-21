"""Build the ColdFire controller and run the actual DSP source in Octabam's voice harness."""
import argparse
import array
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
SDK = Path(os.environ.get('FLOAT_SDK', HERE.parents[1])).resolve()
sys.path.insert(0, str(SDK / 'machines/octatrack/module-adapters'))
import hook_engines as hooks
sys.path.insert(0, str(SDK / "runtime/loader"))
import build as loader

OB = Path(os.environ.get('OCTABAM', Path.home()/'.cache/modwerk-upstream/octabam'))
VENDOR = OB / 'vendor/dsp56300'
BUILD = VENDOR / 'build/source'
ASM = BUILD / 'dsp_host/dsp_asm'
MASK = 0xffffff
# Use the same address in the harness and the private development base.
STATE, WORDS = 0x7c00, 264
SEED = [0]*WORDS
SEED[0x20] = 0x5a3c69  # the noise generator needs an odd start
RECORD = 44


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def build_host(dest):
    # Octabam's host passes twelve 7-bit knobs. This build passes the whole record, with the
    # sign-extended upper byte a real 16-bit transfer leaves behind.
    text = (OB/'tools/harness/bd909_host/bd909_host.cpp').read_text()
    for old, new in [
            ('int v[13];', f'int v[{RECORD+1}];'),
            ('k < 13;', f'k < {RECORD+1};'),
            ('for (int k = 0; k < 12; ++k) mem.set(MemArea_X, PBLK + k, TWord(v[k] & 0x7f));',
             f'for (int k = 0; k < {RECORD}; ++k) mem.set(MemArea_X, PBLK + k, TWord((v[k] & 0xffff) | (k * 0x35 & 0xff) << 16));'),
            ('mem.set(MemArea_X, PBLK + 12, v[12] < 0 ? 0xffffff : TWord(v[12]));', '')]:
        if text.count(old) != 1:
            raise ValueError('The Octabam host changed: '+old)
        text = text.replace(old, new)
    source = Path(str(dest)+'.cpp')
    source.write_text(text)
    vtune = BUILD / 'vtuneSdk/libvtuneSdk.a'
    run('c++', '-O3', '-DNDEBUG', '-std=gnu++17', '-DASMJIT_STATIC', '-DDSP56300_DEBUGGER=0',
        '-I'+str(VENDOR/'source'), '-I'+str(VENDOR/'source/asmjit/src'),
        source,
        BUILD/'dsp56kEmu/libdsp56kEmu.a', BUILD/'dsp56kBase/libdsp56kBase.a',
        *([vtune, '-ldl'] if vtune.exists() else []), BUILD/'asmjit/libasmjit.a', '-lpthread', '-o', dest)


def assemble(text, origin, work):
    src, code, labels = (work/name for name in ('voice.asm','voice.bin','voice.sym'))
    src.write_text(text)
    run(ASM, '-in', src, '-org', f'{origin:x}', '-out', code, '-sym', labels, stdout=subprocess.DEVNULL)
    raw = code.read_bytes()
    words = [int.from_bytes(raw[i:i+3], 'little') for i in range(0, len(raw), 3)]
    symbols = dict(line.split() for line in labels.read_text().splitlines())
    return words, {k: int(v, 16) for k,v in symbols.items()}


def link(work, base=STATE):
    site = next(s for s in hooks.resident_dsp.LEDGER['sites'] if s['name']=='dsp_track_source')
    text = (HERE/'source.asm').read_text() + (HERE/'voice.asm').read_text()
    assert not re.search(r'^\s*rep\s', text, re.M), 'A rep holds up the host transfers on the unit: write the steps out'
    # The assembler takes plain numbers only.
    text = re.sub(r'@STATE@(?:\+\$([0-9a-f]+))?', lambda m: f'${base+int(m[1] or "0",16):x}', text)
    unit = None
    for target in site['exit'].values():
        body = text.replace('@EXIT@', target.replace('0x','$'))
        words, relocs, symbols = hooks._unit(body, work, assemble)
        assert symbols['fs01']==0
        # 0126xx and 0127xx are the unsigned multiplies the assembler picks for some operand orders.
        assert not any(w >> 9 == 0x93 for w in words), 'Unsigned multiply: swap the operands'
        exit_word, = (r & 0x7fff for r in relocs if r & 0x8000)
        assert words[exit_word-1] == hooks.BRA_LONG
        words[exit_word] = 0
        candidate = dict(words=words, relocations=[r for r in relocs if r < 0x8000], exit=exit_word)
        if unit is not None:
            assert candidate == unit
        unit = candidate
        for address in (0x1600,0x2400):
            fresh,_ = hooks.resident_dsp.assemble_authored(body,address,work,assemble)
            assert hooks.placed(unit,address,int(target,16)) == fresh
    print(f"{len(words)} P words, both core exits verified at two placements")
    # Emulate a chain call. A match drops the inner return and branches to the outer RTS.
    wrapper,_ = assemble('bsr fs01\nrts\nfs01:\nnop\n',0x2000,work)
    engine = hooks.placed(unit,0x2003,0x2002)
    (work/'test.bin').write_bytes(b''.join(w.to_bytes(3,'little') for w in wrapper[:-1]+engine))
    return unit,site['index']


def render(work, host, signature, script, passthrough=False):
    # The harness writes the record at X:100, eight words after the source header.
    with (work/'memory').open('w') as f:
        for addr, values in [(STATE,SEED),(0x209,[0xf8]),(0xf8,signature)]:
            print('X',f'{addr:x}',*(f'{v&MASK:x}' for v in values),file=f)
    (work/'blocks').write_text(script)
    options = []
    if passthrough:
        (work/'input').write_bytes(array.array('i', range(1,17)).tobytes())
        options = ['-input',work/'input']
    run(host,'-code',work/'test.bin','-org','2000','-entry','2000','-data',work/'memory',
        '-script',work/'blocks','-out',work/'audio','-meter',work/'meter',*options)
    return array.array('i',(work/'audio').read_bytes())


def signed(v, bits):
    return v - (1 << bits) if v >> (bits-1) else v


def model(script):
    """The same voice in floating point, from the same record."""
    phase, state = [[0,0] for _ in range(4)], [[0.0,0.0,0.0] for _ in range(4)]
    noise, out, high = SEED[0x20], [], [0.0,0.0]
    for line in script.splitlines():
        w = list(map(int,line.split()))[:RECORD]
        osc = [[signed(v,16)/2**15 for v in w[i:i+5]] for i in (0,5)]
        share, osc[1][0] = w[5]/2**15, -1.0
        block = [0.0]*16
        for i in range(4):
            v = w[12+8*i:20+8*i]
            steps = [(v[0]<<16 | v[1]) & MASK, (v[2]<<16 | v[3]) & MASK]
            g, a, h, gain = v[4]/2**15, v[5]/2**15, v[6]/2**13, v[7]/2**15
            band, low, now = state[i]
            if not gain and not now:
                state[i] = [0.0,0.0,0.0]
                continue
            if not now:
                for o in range(2):
                    phase[i][o] = -(w[0],0x8000)[o]*2**7 & MASK if osc[o][3] or osc[o][4] else 0
            for n in range(16):
                x = signed(w[11],16)/2**15
                for o in range(2):
                    p = phase[i][o] = (phase[i][o]+steps[o]) & MASK
                    for weight,at in ((osc[o][1],p), (osc[o][2],(p+round(osc[o][0]*2**23)) & MASK)):
                        past = ((at+2**23) & MASK)/steps[o]
                        x += weight*(1-2*past if past < 1 else signed(at,24)/2**23)
                    s = signed(p,24)/2**23
                    d = (osc[o][0]*2**15 % 2**16)/2**16
                    tri = (d-abs(s))/(d if abs(s) < d else 1-d)
                    x += osc[o][3]*tri + osc[o][4]*math.sin(math.pi/2*tri)
                if w[10]:
                    noise = noise*0x19660d & MASK
                    x += signed(noise,24)/2**23*w[10]/2**15
                hp = (x-h*band-low)*a
                v1 = g*hp; bp = v1+band; band = bp+v1
                v2 = g*bp; lp = v2+low; low = lp+v2
                block[n] += lp*(now+(gain-now)*(n+1)/16)
            state[i] = [band,low,gain]
        if not share or not any(s[2] for s in state):
            high = [0.0,0.0]
        else:
            for n in range(16):
                for i in range(2):
                    past, block[n] = high[i], block[n]-high[i]
                    high[i] = past+share*block[n]
        out += block
    return out


def check_audio(script, audio):
    want = model(script)
    assert len(audio) == 2*len(want) and list(audio[::2]) == list(audio[1::2])
    got = [v/2**23 for v in audio[::2]]
    worst = max(abs(x-y) for x,y in zip(got,want))
    rms = math.sqrt(sum((x-y)**2 for x,y in zip(got,want))/len(want))
    peak = max(map(abs,got))
    print(f'{len(want)} stereo frames, peak {peak:.4f}, error rms {20*math.log10(rms or 1e-9):.1f} dBFS, worst {20*math.log10(worst or 1e-9):.1f} dBFS')
    assert peak < .99 and max(got) > .02 and min(got) < -.02 and worst < 2e-4, 'DSP differs from the model'
    assert not any(audio[-32:]), 'A released voice still sounds'


def verify(work, host):
    flags = ['-std=c99','-Wall','-Wextra','-Werror']
    run('m68k-elf-gcc','-mcpu=54455','-Os','-ffreestanding','-fno-builtin',*flags,
        '-c',HERE/'native.c','-o',work/'control.o')
    assert not run('m68k-elf-nm','-u',work/'control.o',stdout=subprocess.PIPE).stdout
    run('m68k-elf-size',work/'control.o')
    run('cc','-O2',*flags,HERE/'native.c',HERE/'native_test.c','-o',work/'test')
    script = run(work/'test',text=True,stdout=subprocess.PIPE).stdout
    run('cc','-O2',*flags,HERE/'native.c',HERE/'machine_test.c','-o',work/'machine')
    run(work/'machine')
    unit,site = link(work)
    if not host:
        host = work/'host'
        build_host(host)
    pass_cost = 0
    for header in ([0x464c,0,0],[0,0,0x4f54],[0xab09,0,0x0909]):
        audio = render(work,host,header,script.splitlines()[102]+'\n',True)
        pass_cost = max(pass_cost, int((work/'meter').read_text()))
        assert list(audio)==[s for s in range(1,17) for _ in range(2)]
    check_audio(script,render(work,host,[0x464c,0,0x4f54],script))
    # Hardware host transfers can leave bit 23 set in bits 16..23 of header words; verify magic still matches.
    check_audio(script,render(work,host,[0xff464c,0,0x804f54],script))
    maximum = max(map(int,(work/'meter').read_text().split()))
    return math.ceil((maximum + 3*pass_cost)/16)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host',type=Path,help='Existing Octabam bd909_host binary')
    with tempfile.TemporaryDirectory() as folder:
        verify(Path(folder),parser.parse_args().host)
