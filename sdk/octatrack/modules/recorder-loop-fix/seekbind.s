| FLEX seek-bind A -- hooked on the bind tail's same-sample test (0x4000f8cc:
| tstb (55,sp) / beqs 0x4000f8ea, 6 bytes), reached only for a FLEX recorder
| buffer. Same slot/type/generation AND the recorder re-armed since this
| voice's last bind (d0 = the arm now, 0x46c7fa84[slot-128]; d1 = the arm the
| voice saw, its old +0x58) -> the self-recording loop: take the SAME-SAMPLE
| continuation with result 1, skipping the position compare that turns its
| re-bind into a new note. Same sample but no new arm (a buffer recorded once,
| re-trigged) -> stock's own compare at 0x4000f8d2, so a voice that has
| stopped starts again (Modwerk #2897, octabam #908/#1394). Otherwise the
| stock "different" path. Entry: (sp) = return, bind's sp@55 = (59,sp).
        .text
seekA:  tstb    (59,%sp)
        beqs    diff
        cmpl    %d0,%d1
        beqs    stock
        moveq   #1,%d0
        addql   #4,%sp
        jmp     0x4000f8ec
stock:  addql   #4,%sp
        jmp     0x4000f8d2
diff:   addql   #4,%sp
        jmp     0x4000f8ea
