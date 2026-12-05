"""Private P-memory specialization of PERL's existing LINEAR phase accumulator."""
import math
import re

def source(repo,start,tap,box,end,spectral=False):
    lines=[]
    def add(*ops):lines.extend(ops)
    def slot(base,offset,reg,store=False):
        add(f"lua ({base}+{offset}),r6" if offset else f"move {base},r6",
            f"move {reg},p:(r6)" if store else f"move p:(r6),{reg}")
    regs="sr r0 r3 m0 m3 m6 x0 x1 y0 y1 a1 a0 a2 b1 b0 b2".split()
    receipt=end-len(regs)-4
    stride = 28 if spectral else 11
    record = 11 if spectral else 6
    state=receipt-4*stride
    def saved(reg,load=False):
        add(f"move #>${end-len(regs)+regs.index(reg):x},r6",
            f"move p:(r6),{reg}" if load else f"move {reg},p:(r6)")
    add(f"bsr >${(tap-start)&0xffffff:x}")
    for reg in regs:saved(reg)
    add("move #>$ffffff,x1","move x1,m0","move x1,m3","move x1,m6",
        "move x:>$420,a","and #>3,a")
    for i in range(3):add(f"cmp #>{i},a",f"beq track{i}")
    add("bra track3")
    for i in range(4):
        add(f"track{i}:",f"move #>${box+record*i:x},r0",f"move #>${state+stride*i:x},r3",
            f"move #>${receipt+i:x},r6","move p:(r6),y1","bra observe")
    add("observe:")
    slot("r0",record-1,"a")
    add("tst a","beq restore","cmp y1,a","beq render","move a1,y0")
    slot("r0",1,"a")
    if spectral:
        # Separate mode and curve. The producer emits modes 0..4 and curves 0..2.
        add("lsr #16,a","cmp #>3,a","bge restore")
        slot("r3",27,"a1",True)
        slot("r0",1,"a")
        add("and #>$ff00,a","cmp #>$500,a","bge restore")
        slot("r3",16,"a1",True)
        for k in range(5):
            slot("r0",5+k,"x1");slot("r3",11+k,"x1",True)
    else:
        add("and #>$fffffe,a","bne restore")
    add("move y1,a","tst a","bne current","move #>$800000,x1")
    slot("r3",7,"x1",True)
    add("current:")
    slot("r3",7,"x1")
    slot("r3",8,"x1",True)
    for src,dst in [(1,9),(2,3),(2,5),(3,1),(4,2)]:
        slot("r0",src,"x1")
        if spectral and src == 1:
            add("move x1,a","and #>1,a","move a1,x1")
        slot("r3",dst,"x1",True)
    for dst,value in [(0,0x800000),(4,0),(6,1)]:
        add(f"move #>${value:x},x1");slot("r3",dst,"x1",True)
    # Reconstruct receipt address from local track using the stock index.
    add("move x:>$420,a","and #>3,a",f"add #>${receipt:x},a","move a1,r6","move y0,p:(r6)")
    add("render:","move #0,r0")
    text=(repo/"sdk/drafts/perl/linear.asm").read_text()
    accumulator=text[text.index("        do "):text.index("apply:")]
    for line in accumulator.splitlines():
        line=line.split(";")[0].strip()
        match=re.fullmatch(r"move\s+x:\(r3(?:\+(\d+))?\),(\w+)",line)
        store=re.fullmatch(r"move\s+(\w+),x:\(r3(?:\+(\d+))?\)",line)
        if match:slot("r3",int(match[1] or 0),match[2])
        elif store:slot("r3",int(store[2] or 0),store[1],True)
        elif line:add(line)
    add("apply:")
    slot("r3",0,"y0")
    if spectral:
        # The accumulator stores p-1 in Q1.23. Shape time before interpolating
        # between the latched reversal level and its new target. At p=1 the
        # positive phase cannot be stored, so retain the exact endpoint.
        slot("r3",27,"a")
        add("tst a","beq shaped","move y0,b","tst b","beq shaped",
            "eor #>$800000,b","move b1,x1","cmp #>1,a","bne smooth_curve",
            "move x1,b","and #>$3ffff,b","lsl #5,b","move b1,y1",
            "move x1,a","lsr #18,a","asl a","add #>exp_table,a","move a1,r6",
            "lua (r6+1),r6","move p:(r6),x0","lua (r6+2),r6","move p:(r6),a","sub x0,a","move a1,x1",
            "mpy x1,y1,a","add x0,a","move a1,y0","bra shaped",
            "smooth_curve:","move x1,y1","mpy x1,y1,a","move a1,x1",
            "move y0,b","neg b","move b1,y1",
            "mac x1,y1,a","mac x1,y1,a","move #>$800000,x0",
            "add x0,a","move a1,y0","shaped:")
    slot("r3",8,"x1");slot("r3",9,"a")
    add("tst a","bne opening","mpy -x1,y0,a","bra scaled","opening:",
        "move #>$800000,a","sub x1,a","move a1,x1","mpy x1,y0,a",
        "move #>$800000,x1","add x1,a","scaled:","move a1,y0")
    slot("r3",7,"y0",True)
    if spectral:
        slot("r3",16,"a")
        add("tst a","beq volume")
        # Translate the existing Q2.22 biquad to this owner's private P span.
        # r0 advances exactly once per channel after dry/wet mixing.
        kernel=(repo/"sdk/drafts/perl/filter.asm").read_text()
        body=kernel[kernel.index("        clr     a"):kernel.index("done:")]
        for channel in range(2):
            for line in body.splitlines():
                op=line.split(";")[0].strip()
                read=re.fullmatch(r"move\s+x:\(r([23])(?:\+(\d+))?\),(\w+)",op)
                write=re.fullmatch(r"move\s+(\w+),x:\(r3(?:\+(\d+))?\)",op)
                if read:
                    base=11 if read[1]=="2" else 17+5*channel
                    slot("r3",base+int(read[2] or 0),read[3])
                elif write:
                    slot("r3",17+5*channel+int(write[2] or 0),write[1],True)
                elif "(r0)+n0" in op:
                    add("move a,x0")
                elif op: add(op)
            slot("r3",7,"y0")
            # Both gains are negative Q1.23. Their sum is exactly minus one,
            # including both representable endpoints. Keep a single final store.
            add("move #>$800000,a","sub y0,a","move a1,y1",
                "move x:(r0),x1","mpy -x1,y0,a","mac -x0,y1,a")
            # VOL+LP / VOL+HP apply the same envelope once more as amplitude.
            # The pure-filter endpoints keep their original dry/wet transfer.
            add("move a,x1")
            slot("r3",16,"b")
            add("cmp #>$300,b",f"blt store_ch{channel}","mpy -x1,y0,a",
                f"store_ch{channel}:","move a,x:(r0)+")
        add("bra end_sample","volume:")
    add("move x:(r0),x1","mpy -x1,y0,a","move a,x:(r0)+",
        "move x:(r0),x1","mpy -x1,y0,a","move a,x:(r0)+")
    if spectral: add("end_sample:","nop")
    add("done:","restore:")
    for reg in "b1 b0 b2 a1 a0 a2 y1 y0 x1 x0 m6 m3 m0 r3 r0 sr".split():saved(reg,True)
    add("move x:>$208,r6","rts")
    if spectral:
        add("exp_table:")
        for i in range(33):
            phase = math.expm1(i / 8) / math.expm1(4)
            add(f"move #>${round((phase - 1) * (1 << 23)) & 0xffffff:06x},x0")
    add(*(["nop"]*(end-state)))
    return "\n".join(l if l.endswith(":") else "        "+l for l in lines),receipt
