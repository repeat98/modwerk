| From Sam Banks, sambanks/octabam modules/lfo-rest/rest.s at 1eb9a511 (MIT, see LICENSE.octabam).
/*
 * LFO REST: an LFO at depth 0 leaves out its waveform, its store and its write to the destination.
 *
 * The frame builder evaluates all 24 track LFOs every frame (docs/firmware/LFO.md): the phase advance,
 * the TRIG mask, the waveform handler (`jsr` through 0x400d6210), the store of its output into the live
 * (+8) or held (+4) word, and `dest + DEP * value`, saturated, written back to the destination. At
 * DEP = 0 that write gives the destination its own value back, so only the records the handler and the
 * store keep can differ. They are left alone only where nothing later reads them stale while WAVE and TRIG
 * stay as they are. Changed at depth 0, EXP, iEXP or a HOLD mode starts from an older output than stock's,
 * until the next trig or, for EXP and iEXP, the next cycle:
 *
 *   - DEP's word is 0;
 *   - the TRIG mode stores live (record byte 12 = 8) with the trig bit clear and with it set, so +8 is
 *     written again in the first frame DEP is not 0, before it is read (a HOLD mode keeps +8 from the
 *     trig, and a trig taken at depth 0 would be lost);
 *   - MODWERK: the waveform reads the phase alone (0..5, 8, 9 and the designer's 11..18). EXP (6) and
 *     iEXP (7) decay their own last output, RND (10) keeps a generator other LFOs share and a module's
 *     wave (19..31) may keep anything;
 *   - PMTR is below 30: CX OSC's destinations 30..34 keep a target and a scratch word of their own
 *     through the depth site (cx_lfo_apply), which must see depth 0;
 *   - MODWERK: it is not track 1's LFO 3 while a module takes the depth site: FM Synth counts its clock
 *     there, once a frame.
 *
 * The phase still advances: the phase value (+0, which the next frame's `mac` loads and steps) and its
 * fraction (+24) are stored before this detour, TRIG's restart included, so the LFO is where stock's
 * would be when its depth is raised.
 *
 *   lfo_rest  0x4000d014  after the phase store, at the waveform's dispatch: a1 the handler table, d7
 *                         WAVE, d2 the LFO, a2 the page record, a3 the state record, fp the TRIG record;
 *                         d0/d3 the handler's flags. Free here: d4, d6, a0. A rest goes to the loop's
 *                         tail (0x4000d080) with a3 stepped as stock's `lea -28(%a3),%a3` (0x4000d068)
 *                         does; acc0 is clear (movclr at 0x4000cfd2). a4 is 0x80004858 + 8 * track.
 */
        .text
        .global lfo_rest
lfo_rest:
        mvs.w   0x12(%a2,%d2.l*2),%d4   /* DEP */
        bne.s   9f
        move.l  #0x7fb3f,%d4            /* the waves that read the phase alone */
        btst    %d7,%d4
        beq.s   9f
        mvs.b   0x1e(%a2,%d2.l),%d4     /* PMTR */
        moveq   #30,%d6
        cmp.l   %d6,%d4
        bcc.s   9f                      /* MODWERK: exclude invalid signed indices too */
        .ifdef MW_LFO_DEPTH_ROW
        cmpa.l  #0x80004858,%a4         /* track 1 */
        bne.s   1f
        moveq   #2,%d4
        cmp.l   %d4,%d2                 /* LFO 3 */
        bne.s   1f
        movea.l modwerk_runtime_event_row+MW_LFO_DEPTH_ROW,%a0
        tst.l   (%a0)
        bne.s   9f
1:
        .endif
        mvz.b   0x27(%a2,%d2.l),%d4     /* TRIG */
        lsl.l   #4,%d4
        lea     0x80006190,%a0          /* record n, byte 12 */
        moveq   #8,%d6
        cmp.b   (%a0,%d4.l),%d6
        bne.s   9f
        lea     0x80006210,%a0          /* record n + 8, byte 12 */
        cmp.b   (%a0,%d4.l),%d6
        bne.s   9f
        lea     -28(%a3),%a3
        /* MODWERK owns 0x4000d07a..7f for contributed destinations.
         * Replay the loop counter here and rejoin after the entire jump. */
        subq.l  #1,4(%sp)
        jmp     0x4000d080
9:      movea.l (%a1,%d7.l*4),%a1       /* displaced */
        or.l    %d3,%d0                 /* displaced */
        jmp     0x4000d01a
