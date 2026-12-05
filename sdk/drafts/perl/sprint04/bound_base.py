"""Private composition of a named four-record P area and a post-publication receipt.

Run with the same arguments as owner_probe.py. The regular allocator and WRITE
bounds remain in force. Boot staging finishes before the reserved words clear.
"""
import json
from pathlib import Path
import runpy
import sys

repo=Path(sys.argv.pop(1)).resolve()
spectral = "--spectral" in sys.argv
if spectral: sys.argv.remove("--spectral")
vol="--vol" in sys.argv
if vol: sys.argv.remove("--vol")
vol = vol or spectral
words_per_core = 44 if spectral else 24
output=Path(sys.argv[sys.argv.index("--output")+1])
machine=repo/"sdk/machines/octatrack"
sys.path[:0]=[str(machine/"module-adapters"),str(machine/"elekloader"),str(repo/"sdk")]
import firmware_codec
firmware_codec.use_elekloader(Path(sys.argv[sys.argv.index("--upstream")+1]))
from elekloader.sdk import build as sdk
import resident_dsp
import resident_source

def replace_once(text,old,new):
    if text.count(old)!=1: raise ValueError(f"review private binding near {old!r}")
    return text.replace(old,new)

original_build=sdk.build
def compile_base(source,*args,**kwargs):
    root=Path(source)
    if root.name=="source" and root.parent.resolve()==output.resolve():
        if vol:
            status=root/"dsp.c"
            code=replace_once(status.read_text(),"static int peeking = -1;", """static int peeking = -1;
static volatile uint8_t perl_waiting[2];
void modwerk_perl_meter_yield(unsigned c, unsigned wait) {
    if (c<2) perl_waiting[c]=wait!=0;
}""")
            site="if (!dl_publication_idle() || probing >= 0) return;"
            code=replace_once(code,site,site+"""
    /* After its own bit has been released, resume this same meter read once
     * the private performance command's WRITE has landed. */
    if (peek_bits==&modwerk_dsp_meter_bits && perl_waiting[c]) return;""")
            status.write_text(code)
        manager=root/"manager.c"
        manager.write_text(replace_once(manager.read_text(),"static uint16_t engine_reserved[2];",
                                        f"static uint16_t engine_reserved[2]={{{words_per_core},{words_per_core}}};"))
        areas=root/"resident_engines.c"
        s=replace_once(areas.read_text(),"areas[2][MW_AREA_SPANS];","""areas[2][MW_AREA_SPANS]={
            {{MODWERK_DSP_WORDS0-DL_CODE_START-24,24}},
            {{MODWERK_DSP_WORDS1-DL_CODE_START-24,24}}};
int perl_fixed_area(unsigned c,unsigned n,unsigned *at) {
    if(c>1 || n!=24 || !at || areas[c][0].count!=24) return -1;
    *at=areas[c][0].offset; return 1;
}""".replace("24", str(words_per_core)))
        s=replace_once(s,"for (unsigned k = 0; c < 2u && k < MW_AREA_SPANS; ++k)",
                        "for (unsigned k = 1; c < 2u && k < MW_AREA_SPANS; ++k)")
        areas.write_text(s)
    return original_build(source,*args,**kwargs)
sdk.build=compile_base
load_original=resident_source.load_loader
def load(*args):
    module=load_original(*args)
    generator=module.receiver_source
    def receiver(text,null,words,*args,**kwargs):
        # After the copy r0 is exactly one past its last source word.
        text=replace_once(text,"coldcopied:\n","""coldcopied:
        move    r0,a
        sub     #>24,a
        move    a1,r1
        move    #<0,x0
        do      #<24,perlcleared
        move    x0,p:(r1)+
perlcleared:
""".replace("24",str(words_per_core)))
        return generator(text,null,words,*args,**kwargs)
    module.receiver_source=receiver
    return module
resident_source.load_loader=load
place_original=resident_dsp.place_resident
trace={}
def place(ob,tag,end,work,assemble,on_demand=0):
    # r6 is reloaded by the displaced instruction on both tap return paths.
    # Absolute scratch and track receipts belong to the permanent PERL block.
    def code(start,tap,box):
        if vol:
            from vol_owner import source
            text,_=source(repo,start,tap,box,end,spectral)
            return assemble(text,start,work)[0]
        lines=[f"bsr >${(tap-start)&0xffffff:x}",f"move #>${end-1:x},r6",
               "move r0,p:(r6)","move x:>$420,r0",f"move #>${end-2:x},r6","move r0,p:(r6)"]
        # Select a track without altering the caller's condition codes.
        lines+=[f"move #>${end-10:x},r6","move sr,p:(r6)",f"move #>${end-9:x},r6","move a2,p:(r6)",f"move #>${end-8:x},r6","move a0,p:(r6)",f"move #>${end-7:x},r6","move a1,p:(r6)",
                "move r0,a","and #>3,a"]
        for i in range(3): lines += [f"cmp #>{i},a",f"beq track{i}"]
        lines+=["bra track3"]
        for i in range(4):
            lines += [f"track{i}:",f"move #>${box+6*i+5:x},r6","move p:(r6),r0",
                      f"move #>${end-6+i:x},r6","move r0,p:(r6)","bra restore"]
        lines+=["restore:",f"move #>${end-7:x},r6","move p:(r6),a1",f"move #>${end-8:x},r6","move p:(r6),a0",f"move #>${end-9:x},r6","move p:(r6),a2",f"move #>${end-10:x},r6","move p:(r6),sr",
                f"move #>${end-1:x},r6","move p:(r6),r0","move x:>$208,r6","rts",*(["nop"]*10)]
        return assemble("\n".join(l if l.endswith(":") else "        "+l for l in lines),start,work)[0]
    size=len(code(end-150,end-200,end-300))
    start=end-size
    b=place_original(ob,tag,start,work,assemble,on_demand)
    box=b["origin"]-words_per_core
    tap=b["labels"]["hsc_tap"]
    guards=[g for g in b["guards"] if g["entry"]==tap]
    w=code(start,tap,box)
    if len(guards)!=1 or len(w)!=size:raise ValueError("private owner layout changed")
    guards[0]["entry"]=start
    b["words"]+=w
    trace[tag]=dict(box=box,receipt=end-6,last_track=end-2,extra_p=size)
    if vol:
        from vol_owner import source
        trace[tag]["receipt"]=source(repo,start,tap,box,end,spectral)[1]
        del trace[tag]["last_track"]
    (output/"perl-owner.json").write_text(json.dumps(trace,indent=2))
    return b
resident_dsp.place_resident=place
runpy.run_path(str(machine/"elekloader/build_core.py"),run_name="__main__")
