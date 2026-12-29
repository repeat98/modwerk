"""KEYBUS and stream fixtures for DUCK. No Octatrack audio or OS needed."""

# Snapshot the synthetic clock before the insert overwrites its input.
# The same clock must remain valid in both calls of a split block.
FEED = """proc:
        move    r0,a
        and     #<$1f,a
        bne     fed
        move    x:(r0),x0
        move    x0,x:>$1000
        move    x:(r0+2),x0
        move    x0,x:>$1001
        move    x:(r0+4),x0
        move    #>$33e40,r1
        move    #>$ffffff,m1
        do      #16,>fed
        move    x0,y:(r1)+
        move    x0,y:(r1)+
fed:
        nop
"""


def check_key(G, gate, here, work, asm, stream):
    dry = 4000000
    peak = 2000000
    params = (100, 25, 60, 1, 5, 0)
    # Exercise both local buses and both directions across cores, right input only.
    for own in (2, 6):
        seed = 0x3bdfe if own == 2 else 0x33dfe
        for key in range(1, 9):
            if (own <= 4) == (key <= 4):
                tap = 0x7e00 + (key-1)*64
            else:
                tap = (0x33e00 if own == 2 else 0x3be00) + ((key-1)%4*4+2)*32
            bus = [(2, seed, [0x10000, 0]), (2, tap, [0, (1<<24)-peak]*16)]
            inst = G.Instance([dry]*512, knobs=(*params[:4], key))
            for blocked in (False, True):
                mask = 1 << (key-1) if blocked else 0
                x = {**stream(), 0x1001: mask, 0x420: own-1}
                out = G.run(asm, [inst], image=asm.image(extra=bus, x=x)).outputs[0][1]
                gate(f"T{own} KEY T{key} muted={blocked}", out[-1] == (dry if blocked else 0))
            bit = 1 << (key-1)
            for mode, mask, allow in [(1,bit,True), (1,bit*257,False), (64,bit,False)]:
                x = {**stream(), 0x1001: mask, 0x420: own-1}
                inst = G.Instance([dry]*512, knobs=(*params[:4], key, 0, mode))
                out = G.run(asm, [inst], image=asm.image(extra=bus, x=x)).outputs[0][1]
                gate(f"T{own} KEY T{key} SETUP {mode} mask {mask}", out[-1] == (0 if allow else dry))
    fixture = G.assemble(here/"engine.asm", work, replace={"proc:": FEED}, name="key")
    image = fixture.image(extra=[(2, 0x3bdfe, [0x10000, 0])], x={**stream(), 0x420: 1})

    def run(knobs=params, split=0, rising=False, rows=None):
        left = []
        for i in range(3300):
            since = min(i-start for start in (0, 331, 1167, 2481) if i>=start)
            hit = int(peak * 0.965**since) if i>=331 else 0
            if rising:
                hit = min(peak, i*30000)
            mute = 16 if 1100 <= i < 1180 else 0
            left.extend([(i*16)&32767, mute, hit] + [0]*13)
        inst = G.Instance(left, [dry]*len(left), knobs, rows=rows)
        result = G.run(fixture, [inst], image=image, split=split, guard=True)
        return result.outputs[0][1], result.meter

    out, _ = run()
    gate("Soft attack crosses THR", run(rising=True)[0][100*16] == 0)
    gate("Silent before first kick", min(out[:331*16]) == dry)
    gate("First and irregular kick", out[370*16] == out[2520*16] == 0)
    gate("Mute blocks kick, no retrigger on unmute", min(out[1300*16:2481*16]) == dry)
    ghost, _ = run((*params, 1))
    gate("MUTE OFF follows muted kick", ghost[1200*16] == 0 and ghost[2300*16] == dry)
    switch, _ = run(rows={500: (*params,1), 1170: (*params,0)})
    gate("Changing MUTE keeps active curves intact", switch[:1167*16] == out[:1167*16]
         and switch[1167*16:] == ghost[1167*16:])
    tail, _ = run(rows={1170: (*params,1)})
    gate("Switching to OFF during muted tail is not a new hit", tail == out)
    gate("MUTE has no effect on KEY OFF", run((*params[:4], 0, 0, 1))[0] == run((*params[:4], 0, 0, 0))[0])
    gate("Continuous gain without polarity reversal", min(out)>=0 and max(out)<=dry
         and max(abs(a-b) for a,b in zip(out,out[1:]))<=62501)
    gate("THR blocks quiet hits", min(run((*params[:5],64))[0]) == dry)
    gate("Wrong source", min(run((*params[:4],4))[0]) == dry)
    long, _ = run((100, 100, 100, 1, 5))
    gate("Long recovery extends past one division", 1500000 < long[1867*16] < 2500000)
    for split in (1,5,15):
        other, meter = run(split=split)
        gate(f"KEY split {split}", out == other, str(max(abs(a-b) for a,b in zip(out, other))))
        gate(f"KEY split {split} modeled cost", meter < 120, str(meter))
