# FOLD key layout: proposal

Agreed in [#1942](https://github.com/repeat98/modwerk/issues/1942): a selectable option for Scale Quantizer, with the
stock behaviour as the default. **This is not wired into the module yet.** This file records the behaviour, the hooks it
needs and a working reference implementation.

## Behaviour

- `PROJECT > CONTROL > SEQUENCER` gains `KEY LAYOUT`: `CHROMAT` (default, unchanged behaviour) or `FOLD`.
- With `FOLD` and a scale selected on an audio track, each CHROMATIC trig key plays the next degree of the scale from
  ROOT, so no note repeats.
- Only the trig key that starts each octave lights, in yellow. Every other trig key stays off. With a 7-note scale those
  are keys 1, 8 and 15; with a 6-note scale, keys 1, 7 and 13.
- MIDI tracks, scale OFF and `CHROMAT` behave as before.

### Naming

`CHROMATIC` was the agreed name for the default. On an MKI it does not fit the highlighted value box of that row and
leaves broken pixels to its right, so this proposes `CHROMAT`.

## Hooks

| What | Where | Note |
| --- | --- | --- |
| Note mapping | `ev_chromatic_pitch`, before the quantizer's take | replaces the key index with the semitone of the k-th degree and never claims the key |
| Menu row | `ot_sequencer_rows` | one row, `KEY LAYOUT` |
| Trig lights | `0x400442e2`, 12 bytes, SHA-256 `f2207c6048aa038a13aa2db8f7499f7713387dd095bbc3bcc9081e4981d35b19` | the CHROMATIC case of the trig-light painter; **needs a base hook** (as noted on #1942, for the base draft) |

## What integration still needs

1. The base hook for the trig lights.
2. The scale read from the base's shared state (#2415) instead of `NV_SCALE` and the local mask table.
3. A claimed range in `battery-ram.json` and a project-file line for the setting; the reference keeps it in battery RAM
   only, at `0x100f9760`.
4. A version bump of the module, the package and its evidence.

## Tested

The reference was built as a separate local module (a module may not depend on another, so it is not submitted that way).
The mapping and the yellow lights were used by hand on one MKI, with the default still labelled `CHROMATIC`; the
`CHROMAT` label was then checked on the same unit and fits its box. It has not been tested inside Scale Quantizer, or with
MIDI input, live recording or an MKII.

## Reference implementation

The scale masks are the quantizer's own (Tim Hastie, MIT).

```asm
        .set    NV_SCALE, 0x100b14ec
        .set    OCT_WORD, 0x460d16fc
        .set    KF_NV,    0x100f9760
        .set    KF_FOLD,  0x4b4601fe
        .set    KF_STOCK, 0x4b4600ff

        .text
        .global kf_claims, kf_get, kf_set, kf_led

kf_claims:
        move.l  KF_NV,%d1
        cmpi.l  #KF_FOLD,%d1
        jbne    9f
        mvz.b   NV_SCALE,%d0
        jbeq    9f
        moveq   #24,%d1
        cmp.l   %d1,%d0
        jbhi    9f
        lea     -16(%sp),%sp
        movem.l %d3-%d5/%a3,(%sp)
        lea     kf_masks,%a0
        add.l   %d0,%d0
        mvz.w   -2(%a0,%d0.l),%d3
        movea.l 36(%sp),%a3
        move.l  %a3,%d4
        moveq   #0,%d5
        tst.l   OCT_WORD
        jbeq    1f
        moveq   #12,%d0
        cmp.l   %d0,%d4
        jblt    1f
        sub.l   %d0,%d4
        move.l  %d0,%d5
1:      moveq   #0,%d0
        moveq   #0,%d1
2:      btst    %d1,%d3
        jbeq    3f
        tst.l   %d4
        jbeq    4f
        subq.l  #1,%d4
3:      addq.l  #1,%d0
        addq.l  #1,%d1
        cmpi.l  #12,%d1
        jbne    5f
        moveq   #0,%d1
5:      cmpi.l  #96,%d0
        jblt    2b
4:      add.l   %d5,%d0
        move.l  %d0,36(%sp)
        movem.l (%sp),%d3-%d5/%a3
        lea     16(%sp),%sp
9:      moveq   #0,%d0
        rts

kf_led:
        tst.l   0x80000012
        jbne    8f
        move.l  KF_NV,%d1
        cmpi.l  #KF_FOLD,%d1
        jbne    8f
        mvz.b   NV_SCALE,%d0
        jbeq    8f
        moveq   #24,%d1
        cmp.l   %d1,%d0
        jbhi    8f
        lea     kf_masks,%a0
        add.l   %d0,%d0
        mvz.w   -2(%a0,%d0.l),%d3
        moveq   #0,%d6
        moveq   #11,%d0
1:      btst    %d0,%d3
        jbeq    2f
        addq.l  #1,%d6
2:      subq.l  #1,%d0
        jbpl    1b
        lea     0x400135b0,%a3
        lea     0x400131a0,%a2
        moveq   #0,%d4
        moveq   #0,%d5
3:      moveq   #0,%d3
        tst.l   %d5
        jbne    4f
        moveq   #15,%d3
4:      moveq   #2,%d2
5:      move.l  %d3,-(%sp)
        move.l  %d4,-(%sp)
        jsr     (%a3)
        move.l  %d4,-(%sp)
        jsr     (%a2)
        lea     12(%sp),%sp
        addq.l  #1,%d4
        subq.l  #1,%d2
        jbne    5b
        addq.l  #1,%d5
        cmp.l   %d6,%d5
        jbne    6f
        moveq   #0,%d5
6:      moveq   #32,%d0
        cmp.l   %d0,%d4
        jbne    3b
        moveq   #0,%d3
        jmp     0x400444f4
8:      moveq   #0,%d5
        moveq   #0,%d4
        moveq   #0,%d6
        lea     0x400135b0,%a3
        jmp     0x400442ee

kf_get:
        move.l  KF_NV,%d1
        move.l  #kf_stock,%d0
        cmpi.l  #KF_FOLD,%d1
        jbne    1f
        move.l  #kf_fold,%d0
1:      rts

kf_set:
        tst.l   8(%sp)
        jbeq    2f
        move.l  KF_NV,%d1
        cmpi.l  #KF_FOLD,%d1
        jbeq    4f
        jbra    3f
2:      tst.l   4(%sp)
        jbeq    5f
        jbmi    4f
3:      move.l  #KF_FOLD,%d0
        move.l  %d0,KF_NV
        rts
4:      move.l  #KF_STOCK,%d0
        move.l  %d0,KF_NV
5:      rts

        .data
        .balign 4
        .global kf_take, kf_rows
kf_take:
        .long   kf_claims, 0
kf_rows:
        .long   1
        .long   kf_label, kf_get, kf_set
kf_masks:
        .word   0x0ab5, 0x06ad, 0x05ab, 0x0ad5, 0x06b5, 0x05ad, 0x056b, 0x04a9, 0x0295, 0x0aad, 0x09ad, 0x0555
        .word   0x04e9, 0x05b3, 0x0b6d, 0x06db, 0x09cd, 0x018d, 0x04a3, 0x0463, 0x018b, 0x09b3, 0x055b, 0x06d5
kf_label:
        .asciz  "KEY LAYOUT"
kf_stock:
        .asciz  "CHROMAT"
kf_fold:
        .asciz  "FOLD"
```
