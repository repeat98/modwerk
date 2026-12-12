"""Private DSP-bench composition of the reviewed key tap and PERL LINEAR VOL.

The harness supplies commands and allocates its own X words. No firmware address
or feature ID is assigned. Both code and scratch below exist only in the bench.
"""
from pathlib import Path
import collections
import subprocess
import sys
import tempfile

repo = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(repo/"sdk/tests"))
import test_resident_engines as t

state_base, scratch = 0x6800, 0x6840
regs = "sr r0 r3 m0 m3 x1 y0 a1 a0 a2 b1 b0 b2".split()
save = [f"move {reg},x:>${scratch+i:x}" for i,reg in enumerate(regs)]
# Write accumulator extensions after A1/B1, then restore flags last.
kernel = (repo/"sdk/drafts/perl/linear.asm").read_text()
# Only A, SR and r3 are needed to select the track. Use a linear address
# for its enable word, so the inactive path also preserves caller modulo mode.
select_regs = [0,2,7,8,9]
work_regs = [1,3,4,5,6,10,11,12]
ops = ["bsr >sctap", *[save[i] for i in select_regs], "move x:>$420,a",
       "and #>3,a", "asl #3,a,a", f"add #>${state_base+7:x},a", "move a1,r3",
       "move x:(r3),a", "tst a", "beq pdone", *[save[i] for i in work_regs],
       "move r3,a", "sub #>7,a", "move a1,r3", "move #>$ffffff,x1",
       "move x1,m3", "move x1,m0", "move #0,r0", "bsr >pramp",
       *[f"move x:>${scratch+i:x},{regs[i]}" for i in work_regs],
       "pdone:", *[f"move x:>${scratch+i:x},{regs[i]}" for i in (2,7,8,9,0)], "rts"]
wrapper = "\n".join(s if s.endswith(":") else "        "+s for s in ops)
case = t.ResidentEngines()
t.ResidentEngines.work = tempfile.TemporaryDirectory()
case.packages = t.read("perl_packages", t.ELEK/"dsp_packages.py")
case.ob = case.packages.Octabam(str(repo/"sdk/octabam"))
case.sc_cache = {}
# GO counts outer interpreter calls. A DO instruction runs its body internally.
# Use the processor instruction counter to include those nested iterations.
work = Path(case.work.name)
harness_src = (repo/"sdk/tests/resident_engines_native.cpp").read_text()
needle = 'while(n<limit && (pc=dsp.getPC().toWord())!=stop && pc>=low)'
assert harness_src.count(needle) == 1
harness_src = harness_src.replace(needle, 'auto before = dsp.getInstructionCounter();\n            '+needle)
harness_src = harness_src.replace('<<"S "<<n<<', '<<"S "<<(dsp.getInstructionCounter()-before)<<')
harness_src = harness_src.replace('std::cout<<"AR";',
    'std::cout<<"CTL "<<r.sr.var<<" "<<r.la.var<<" "<<r.lc.var<<" "<<r.sp.var<<" "<<r.sc.var<<"\\n"; std::cout<<"AR";')
assert '<<"S "<<(dsp.getInstructionCounter()-before)<<' in harness_src
(work/"counter.cpp").write_text(harness_src)
subprocess.run(['c++','-std=c++17','-O2','-DDSP56300_DEBUGGER=0','-DASMJIT_STATIC',
                '-I'+str(t.EMU/'source'),'-I'+str(t.EMU/'source/asmjit/src'),work/'counter.cpp',
                *t.LIBS,*([t.VTUNE] if t.VTUNE.is_file() else []),'-lpthread','-ldl',
                '-o',work/'resident-engines-native'],check=True,capture_output=True)
stock = case.sc_engines("split")
def compose(tag):
    original, entries, (origin, tap) = stock[tag]
    ramp_pc = origin + len(tap)
    ramp, _ = case.packages.assemble(kernel, ramp_pc, case.work.name)
    entry_pc = ramp_pc + len(ramp)
    glue = wrapper.replace("bsr >sctap", f"bsr >${(entries['sctap']-entry_pc)&0xffffff:x}").replace(
        "        bsr >pramp", "plink:\n        bsr >$123456").replace("pramp:", "")
    try:
        _, labels = case.packages.assemble(glue, entry_pc, case.work.name)
        glue = glue.replace("$123456", f"${(ramp_pc-labels['plink'])&0xffffff:x}")
        stub, _ = case.packages.assemble(glue, entry_pc, case.work.name)
    except subprocess.CalledProcessError as error:
        print(error.stdout.decode(), error.stderr.decode(), file=sys.stderr)
        raise
    return (original, dict(entries,sctap=entry_pc), (origin,tap+ramp+stub))

def render(eng, active):
    steps, _, _ = t.sc_script(eng,(3,4),lambda n:t.SC_WALK[n%6],20)
    lines = []
    calls = []
    for line in steps:
        if line.startswith("CORE "):
            core = int(line.split()[1])
        if line.startswith("X 1056 "):
            track = int(line.split()[2])
        if line.startswith("RAMP "):
            stamp = int(line.split()[-1])
        tap = line.startswith("GO ") and int(line.split()[1]) == eng["AB"[core]][1]["sctap"]
        if tap:
            local = track%4
            start = state_base + 8*local
            # 256-sample command once per track. T3 fades out and T5 fades in.
            if not any(tk == track for tk,_ in calls):
                opening = track==4
                inc = -32768 if opening else 32768
                cmd = [0 if opening else -8388608, inc, 0, 256, 0, 256, 0, int(track in active)]
                lines.extend(f"X {start+i} {v & 0xffffff}" for i,v in enumerate(cmd))
            calls.append((track,stamp))
        lines.append(line)
        if tap:
            lines += ["REGS","DUMP x 0 32"]
    path = Path(case.work.name)/"run.txt"
    path.write_text("\n".join(lines)+"\n")
    data = subprocess.check_output([case.harness(),path],text=True).splitlines()
    stats = [int(s.split()[1]) for s in data if s.startswith("S ")]
    assert all(s.split()[2]=="1" for s in data if s.startswith("S "))
    dumps = [list(map(int,s.split()[3:])) for s in data if s.startswith("D ")]
    registers = [s for s in data if s.startswith(("G ","AR ","CTL "))]
    return calls, stats, dumps, registers

base = render(stock,set())
both = {tag:compose(tag) for tag in "AB"}
for active in (set(),{2,4},set(range(8))):
    calls, stats, dumps, regs_after = render(both,active)
    assert calls == base[0] and regs_after == base[3] and len(dumps)==len(base[2])
    expected = {}
    counts = collections.Counter()
    for track,stamp in calls:
        offset = counts[track]*16
        counts[track]+=1
        values = []
        for j in range(32):
            phase = min(offset+j//2+1,256)
            gain = phase if track==4 else 256-phase
            values.append((stamp+j)*gain//256 if track in active else stamp+j)
        expected[stamp] = values
    # Match tap outputs by event position. Other dumps include detector and MON.
    idx=0
    steps, _, _ = t.sc_script(stock,(3,4),lambda n:t.SC_WALK[n%6],20)
    call_index=0
    for line in steps:
        if line.startswith("CORE "): core=int(line.split()[1])
        if line.startswith("GO ") and int(line.split()[1])==stock["AB"[core]][1]["sctap"]:
            _,stamp=calls[call_index]
            call_index+=1
            assert dumps[idx]==expected[stamp], (idx,stamp,dumps[idx][:4],expected[stamp][:4])
            idx+=1
        if line.startswith("DUMP "):
            assert dumps[idx]==base[2][idx], ("reader",idx)
            idx+=1
    assert idx==len(dumps)
    cost=[b-a for a,b in zip(base[1],stats)]
    print("active tracks", len(active), "tap calls",len(calls),"dumps",idx,
          "added instructions per call",dict(sorted(collections.Counter(cost).items())))
print("added P words/core", len(both['A'][2][1])-len(stock['A'][2][1]), "X words/core",32+len(regs))
