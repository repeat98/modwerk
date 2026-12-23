| KITS -- 255 Kits per project; a Kit is a saved Part.
|
| Sam Banks wrote this file for octabam (modules/kits at f7d72906, MIT), after
| Em's Octakit design (MIT, Copyright (c) 2026 June Kiff), with
| bkkbrls-del's slot-case fixes. Modwerk's port (16 November 2026): the
| project events come from the base's hooks instead of octabam's STORE (the
| section at the end), the 2 MB library and edit pool live in sample memory
| the base lends (ot_sample_memory: KBASE, EDBASE), the module reads the
| loaded project when it is installed (ev_modules_ready), a Kit carries no
| MIDI scene locks (kits.work version 1 only), the battery-RAM copy is tagged
| with the project, and FUNC+YES and the boot's blank path are left to stock.
|
| The stock Part engine is untouched: four working Part slots per bank, the
| pattern's Part byte (+0x8e57) names one of them, the sequencer and the
| frame ISR apply it. KITS keeps a library of 255 Parts (KLIB) and, per
| pattern, the Kit it plays (ASSIGN). Before a pattern is scheduled its
| Kit is copied into one of its bank's slots that no engine track names,
| and the pattern's Part byte is pointed at that slot. RESID says which Kit
| each of the 64 slots holds.
|
| * Staging: the schedule routine 0x400a0570 (every pattern request: the
|   panel, chains' first entry, program change, the project load, the
|   arranger) and the chain append 0x4009c634 (each later chain entry; the
|   switch at 0x400a4534 queues those without the schedule routine). Task
|   context only: a request with an interrupt level set (the arranger and
|   repeat publishers run in the tick) is counted (CNT_ISR) and plays what
|   is resident.
| * A slot is free when no engine track byte (0x8000182a/0x80001832) names
|   it while the transport runs, no queued or chained pattern's Part byte
|   names it, and its working Part is the Kit RESID names for it, or, with
|   no Kit there, the stock default Part (a NEW PROJECT's slots). No free
|   slot: counted (CNT_NOSLOT), the pattern plays what is resident.
| * LOAD KIT writes the Kit into the saved Part and runs the stock Part
|   Reload 0x4004aab4 on it (working copy, CS1 copy, engine apply, machine
|   transitions). SAVE KIT runs the stock Part Save 0x4004a908; its tail
|   (0x4004a9c4) copies the saved Part into the slot's Kit, so a plain Part
|   Save and SAVE ALL update the resident Kits too. FUNC+CUE is stock Part
|   Reload and reloads the Kit.
| * Files: kits.work / kits.strd in the project directory, the image at
|   KBASE as it is (header, ASSIGN, VALID, RESID, KLIB). Written where stock
|   writes the banks (0x400917c8) and on SAVE PROJECT (0x4008ee74), read at
|   the project load (0x40090504), at a masked bank load (0x400905d4) and
|   when the module is installed (ev_modules_ready). No kits.work: Em's
|   kits3a/b.work are imported when present, else the stock Parts migrate
|   (kit = bank*4 + part).
| * Between those, a changed Kit goes to a small log (kitslog1/2.work) by a
|   card job of Kits' own: no SYNC TO CARD, no project file or bank written.
| * CS1 keeps RESID and ASSIGN over a power-off (KCS1A, KCS1B), with the
|   project's id and the card's Kit order in its sum.
| * Until the base lends the pages (KBASE 0) Kits is inactive: READY stays 0,
|   no hook reads or writes a file. PART waits for the base's decision.
|
| No `illegal`; a refused or failed step takes the stock path and counts.

        .set    BLOB,       0x400e21e0
        .set    BSTRIDE,    0x9b340
        .set    PSTRIDE,    0x8ed8
        .set    PARTSZ,     0x18b2
        .set    WORKOFF,    0x8ed80         | bank: working Parts
        .set    SAVEDOFF,   0x9504a         | bank: saved Parts
        .set    MODBITS,    0x95048         | bank byte: bit p = Part p unsaved
        .set    SVALID,     0x9b312         | bank bytes: Part p has a saved copy
        .set    PNAMES,     0x9b316         | bank: Part names, 7 B each
        .set    BDIRTY,     0x9b332         | bank long: written by the bank writer
        .set    PBYTE,      0x8e57          | pattern: its Part
        .set    CS1_WORK,   0x100a4ece      | the current bank's copies in CS1
        .set    CS1_SAVED,  0x100ab196
        .set    CS1_MOD,    0x100b145e
        .set    CS1_SVALID, 0x100b145f
        .set    CS1_PTN,    0x1001614e
        .set    CS1_NAMES,  0x100b1463      | the Part names, 7 B each
        .set    GDIRTY,     0x100f8598
        .set    CUR_BANK,   0x80000002
        .set    CUR_PART,   0x80000003
        .set    CUR_PTN,    0x80000004
        .set    TRK_BANK,   0x8000182a
        .set    TRK_PART,   0x80001832
        .set    SCHED,      0x800065b8      | long: 1 while the sequencer queues
        .set    PE_OPEN,    0x4002dc74      | (): the Part Edit opener stock's MKI FUNC+BANK jumps to from its Part window
        .set    KCUE,       0x2a            | module_key codes (as Arr Rows)
        .set    KLEFT,      0x34
        .set    KRIGHT,     0x21
        .set    Q_BANK,     0x800065bf
        .set    Q_PTN,      0x800065c0
        .set    P_BANK,     0x800065bd      | the playing pattern
        .set    CHAINED,    0x80006546
        .set    CHAIN_N,    0x8000654e
        .set    CHAIN,      0x80006552      | longs, pattern in the low byte
        .set    MEMCPY,     0x40020898      | (dst, src, n)
        .set    DIRTYEV,    0x40027e00      | stock's edited-state refresh
        .set    HASCONT,    0x4009a464      | (pattern, bank) -> nonzero
        .set    P_SAVE,     0x4004a908      | (part): working -> saved
        .set    P_RELOAD,   0x4004aab4      | (part): saved -> working, applied
        .set    P_SET,      0x4004a8a4      | (part): current pattern's Part, applied
        .set    PART_INIT,  0x40005638      | (part): the default Part (Part Clear's, 0x4004a9fe)
        .set    PUSHED,     0x4003171c      | (key) -> nonzero while held
        .set    KFUNC,      0x2d
        .set    NOTIFY,     0x4005a2b8      | (str, ticks)
        .set    M_OPEN,     0x4006d94c      | (count, sel, &sel, labels, callbacks)
        .set    M_OBJ,      0x460e5e30      | long: the open callback menu
        .set    M_CBS,      0x460e5e28      | long: its callbacks, stored by M_OPEN
        .set    M_STATE,    0x460e5e38      | its scroll state
        .set    M_DOWN,     0x4007eca4      | (&state): one row down
        .set    M_UP,       0x4007ec7c      | (&state): one row up
        .set    M_CLOSE,    0x4006d754
        .set    T_OPEN,     0x4007e664      | (max, title, buffer, 1, done(confirmed))
        .set    T_OBJ,      0x460e7612
        .set    T_DONE,     0x460e761a      | long: the open editor's done callback
        .set    T_CANCEL,   0x4007d950      | closes the editor, done(0)
        .set    SPRINTF,    0x40013a08
        .set    ERR_TEXT,   0x4001fcb8      | (code) -> stock's words for a card error
        .set    DIALOG,     0x4006d57c      | (title, count, lines, 0, 0): stock's message window, YES or NO closes it
        .set    DIALOG_W,   0x460e5cd0      | long: it is open
        .set    DIALOG_N,   0x460e5d24      | long: its lines
        .set    DIALOG_L3,  0x460e5d66      | its third line's text
        .set    F_OPEN,     0x40016864      | (fo, path, mode, buffer, size)
        .set    F_READ,     0x40016564      | (fo, dst, n) -> 1
        .set    F_WRITE,    0x400166b8      | (fo, src, n) -> 1
        .set    F_CLOSE,    0x4001677c      | (fo)
        .set    F_COPY,     0x40016388      | (dst, src, 0)
        .set    PROJDIR,    0x40025230      | (0, 0) -> the project directory
        .set    IOB_LEN,    0x1000
        .set    NKITS,      256             | records in kits.work
        .set    NUSE,       255             | Kits 1-255: index 255 (0xff) is "no Kit" in ASSIGN and RESID
        .set    NEDIT,      64              | the edit pool: edited Parts of Kits whose slot was taken
        .set    REC,        6338            | name 8, flags 4, reserved 4, payload (no MIDI scene locks)
        .set    R_PAY,      16
        .set    HDR_LEN,    64
        .set    O_ASSIGN,   HDR_LEN
        .set    O_VALID,    O_ASSIGN+256
        .set    O_RESID,    O_VALID+32
        .set    O_LIB,      O_RESID+64
        .set    IMG_LEN,    O_LIB+NKITS*REC | 1,622,944 bytes at KBASE
        .set    ED_LEN,     NEDIT*REC       | 405,632 bytes at EDBASE = KBASE + IMG_LEN
        .set    PAGES,      (IMG_LEN+ED_LEN+6143)/6144 | ot_sample_memory pages: 331
        .set    EMAGIC,     0x4b454454      | 'KEDT': kitsedit.work, the edit pool
        .set    EVERSION,   1
        .set    EHDR_LEN,   16              | EMAGIC, EVERSION, CRC of EDK, CRC of the records
        .set    MAGIC,      0x4b495453      | 'KITS'
| kits.work's header words past the CRC (zero or anything before 0.1.3):
        .set    H_GEN,      20              | the write's number (SEQ), so a log names the kits.work it adds to
        .set    H_ORDER,    24              | the Kit order's number: changes with every move and duplicate
        .set    H_MARK,     28              | HMARK when the two words above are meant
        .set    HMARK,      0x4b474e31      | 'KGN1'
| kitslog1.work / kitslog2.work: what changed since kits.work was written
| whole (the changes log section): JHDR, JTAB, the changed records.
        .set    JMAGIC,     0x4b4c4f47      | 'KLOG'
        .set    JH_SEQ,     8               | long offsets in JHDR: magic, version, then
        .set    JH_GEN,     12              | kits.work's H_GEN and CRC
        .set    JH_BASE,    16
        .set    JH_ORDER,   20
        .set    JH_TCRC,    24              | CRC-32 of JTAB
        .set    JH_RCRC,    28              | CRC-32 of the records
        .set    JH_HCRC,    32              | CRC-32 of the header up to here
        .set    JHDR_LEN,   36
        .set    JT_EDK,     352             | JTAB: ASSIGN, VALID, RESID, then EDK,
        .set    JT_BITS,    JT_EDK+NEDIT    | then a bit per Kit and per pool entry in the file
        .set    JTAB_LEN,   JT_BITS+40
        .set    NLOG,       NKITS+NEDIT
        .set    LOG_QUIET,  300             | UI ticks (5 s) stopped with no key or knob before a write
        .set    BAD_QUIET, LOG_QUIET/5   | UI ticks, 1 s: KITS FILE ERROR after a reload
        .set    MESSAGE_UP, 0x460d1e70      | long: a message box is open
        .set    JOB_RUNNING, 0x80000088     | long: 1 while a project job runs
        .set    SAVE_PENDING, 0x100f847c    | long: a save is pending
        .set    PROJ_OPEN,  0x400255ec      | () -> nonzero with a project on the card
        .set    CARD_QUEUE, 0x460d17ce      | the card task's job queue
        .set    QUEUE_POST, 0x40000c3c      | (queue, record)
        .set    LROWS,      NUSE           | the Kit list: the 255 Kits
        .set    CLIPBUF,    0x460c8122      | stock's clipboard
        .set    UNDOBUF,    0x460bf218      | stock's undo buffer
        .set    M_ROW,      0x460e5e40      | long: the open list's cursor
        .set    M_REDRAW,   0x4006d784      | the open list's draw
        .set    M_SETSEL,   0x4007edb0      | (&state, sel): cursor and scroll window
        .set    REQUEST,    0x400a1030      | (bank, pattern): the pattern request
        .set    PTN_USED,   0x460d173e      | nonzero: PTN's release opens no SELECT PATTERN
        .set    KSTOP,      0x27
        .set    KPTN,       0x2e
        .set    VERSION,    1
        .set    KCS1A,      0x100f85a0      | CS1: magic, RESID, sum (72 B; battery-ram.json)
        .set    KCS1B,      0x100fbf00      | CS1: ASSIGN (256 B; battery-ram.json)
        .set    CS1MAGIC,   0x4b435331      | 'KCS1'
        .set    V3_REC,     0x1a00          | Em's v3 record
        .set    V3_RECS,    0x600

| KLEA off, An: An = the library image (KBASE, the borrowed pages) + off.
| Neither instruction changes the condition codes.
        .macro  KLEA off, reg
        moveal  KBASE,\reg
        lea     \reg@(\off),\reg
        .endm

        .text
        .globl  kits_sched, kits_chain
        .globl  kits_ev_banks_load, kits_ev_banks_loaded, kits_ev_bank_load, kits_ev_bank_loaded
        .globl  kits_ev_project_new, kits_ev_bank_written, kits_ev_project_store, kits_ev_project_stored
        .globl  kits_ev_project_reloaded, kits_ev_part_saved, kits_ev_part_clear, kits_ev_modules_ready
        .globl  kits_partkey, kits_savekey, kits_mkisave, kits_level, kits_key, kits_tick, kits_cardjob
        .globl  kits_lcopy, kits_lpaste, kits_lclear, kits_pcopy, kits_psnap, kits_pstore_ptn
        .globl  kits_fright, kits_ptrig, kits_status, kits_freload
        .globl  kits_pages, kits_part_menu, KSTATE

| ============================================================ the hooks ====

| 0x400a0570 (bank, pattern, ...): the schedule routine's entry.
kits_sched:
        lea     %sp@(-16),%sp
        movem.l %d0-%d1/%a0-%a1,%sp@
        movel   %sp@(16+4),%d0
        movel   %sp@(16+8),%d1
        bsr.w   stage_req
        movem.l %sp@,%d0-%d1/%a0-%a1
        lea     %sp@(16),%sp
        lea     %sp@(-20),%sp           | displaced
        moveml  %d2-%d6,%sp@
        jmp     0x400a0578

| 0x4009c634 (pattern): the chain append; the chain is the queued bank's.
kits_chain:
        lea     %sp@(-16),%sp
        movem.l %d0-%d1/%a0-%a1,%sp@
        moveb   Q_BANK,%d0
        extb.l  %d0
        bpl.s   1f
        moveb   P_BANK,%d0
        extb.l  %d0
1:      movel   %sp@(16+4),%d1
        bsr.w   stage_req
        movem.l %sp@,%d0-%d1/%a0-%a1
        lea     %sp@(16),%sp
        movel   %d2,%sp@-               | displaced
        movel   %sp@(8),%d2
        jmp     0x4009c63a

| The base's hooks call these through the kits_ev_* shims at the end of
| this file (runtime.json), only once the pages are lent (KBASE). A handler
| may clobber every register; d0 and d1 carry the hook's arguments.

| loadall: the project load's bank load (0x40090504). The library first;
| the migration, the import and the current pattern's Kit after every bank
| is in RAM.
kits_st_loadall_pre:
        clrl    READY
        bsr.w   kinit
        bra.w   read_project

kits_st_loadall_post:
        moveq   #0,%d0                  | no CS1 copy: a load from the menu
        bra.w   post_load

| loadmask: a masked bank load (0x400905d4; d1 = the mask, d0 = the return
| address), told apart by where it returns to (measured under the port,
| OCTABAM89_setgate):
|   0x400853de  LOAD PROJECT, every bank: the project's Kits (LM_MODE 1)
|   0x40084d66  every bank but the current one, the current from CS1: the
|               power-up's load when no project has been loaded since boot
|               (2: the Kits, RESID and ASSIGN from CS1), else the one that
|               follows a LOAD PROJECT (3)
|   any other   (3) banks reloaded from their files
| In 3 the masked banks' slots hold their files' Parts, which KITS knows
| only right after a LOAD PROJECT (JUSTLOADED); otherwise they are
| forgotten and restaged at their next schedule.
kits_st_loadmask_pre:
        movel   %d1,%d5
        moveq   #1,%d1
        cmpil   #0x400853de,%d0
        beq.s   1f
        moveq   #3,%d1
        cmpil   #0x40084d66,%d0
        bne.s   1f
        movel   KMAGIC,%d0
        cmpil   #MAGIC,%d0
        beq.s   1f
        moveq   #2,%d1
1:      movel   %d1,LM_MODE
        subql   #3,%d1
        beq.s   5f
        clrl    READY
        bsr.w   kinit
        clrl    JUSTLOADED
        bra.w   read_project
5:      tstl    JUSTLOADED
        beq.s   6f
        clrl    JUSTLOADED
        rts
6:      moveq   #0,%d3
        movew   %d5,%d3                 | the mask
        moveq   #0,%d4
3:      btst    %d4,%d3
        beq.s   4f
        movel   %d4,%d0
        bsr.w   forget_bank
4:      addql   #1,%d4
        cmpil   #16,%d4
        bne.s   3b
        bra.w   cs1_save

kits_st_loadmask_post:
        movel   LM_MODE,%d1
        subql   #3,%d1
        beq.s   1f
        addql   #3,%d1
        moveq   #0,%d0
        subql   #2,%d1
        bne.s   2f
        moveq   #1,%d0                  | the power-up: CS1's RESID and ASSIGN win
2:      bra.w   post_load
1:      rts

| newproj (0x400909d8): a new, empty project: an empty library. (Octabam's
| detour on the boot's blank path, an EMPTY RESET's power-up, is not here:
| the module installs after the boot, and kits_ready reads that project.)
kits_st_newproj:
        bsr.w   kinit
        bsr.w   lib_empty
        bsr.w   log_clear
        bsr.w   undo_none
        bsr.w   card_same
        clrl    WPROJ                   | no kits.work holds it yet
        moveq   #1,%d0
        movel   %d0,READY
        movel   %d0,KDIRTY
        clrl    NOWRITE
        bsr.w   proj_id
        bra.w   cs1_save

| bankw_post: after the bank writer (background save, save-as, new project,
| SAVE PROJECT): kits.work when a Kit or an assignment changed, and the CS1
| copy under the project's id (a save-as names a new directory).
kits_st_bankw_post:
        bsr.w   write_if_dirty
        tstl    READY
        beq.s   1f
        bsr.w   proj_id
        bra.w   cs1_save
1:      rts

| pstore_pre / pstore_post: the project store (.work -> .strd). kits.work
| and kitsedit.work first (the pool always, so the .strd copy is current),
| then their .strd copies.
kits_st_pstore_pre:
        moveq   #1,%d0
        movel   %d0,EDIRTY
        bra.w   write_if_dirty

kits_st_pstore_post:
        tstl    READY
        beq.s   1f
        tstl    NOWRITE
        bne.s   1f
        lea     FMT_STRD,%a0
        lea     PSRC,%a1
        bsr.w   path
        lea     FMT_WORK,%a0
        lea     PATH,%a1
        bsr.w   path
        clrl    %sp@-
        pea     PATH
        pea     PSRC
        jsr     F_COPY
        lea     %sp@(12),%sp
        tstl    EDIRTY                  | kitsedit.work not written: no copy
        bne.s   1f
        lea     FMT_ESTRD,%a0
        lea     FMT_EWORK,%a1
        bsr.w   edits_copy
1:      rts

| preload_post: the project reload (.strd -> .work): kits.strd back, read,
| then the pool from kitsedit.strd (none saved: an empty pool, written).
kits_st_preload_post:
        tstl    READY
        beq.w   1f
        bsr.w   strd_look               | before it goes over kits.work and the library
        subql   #1,%d0
        beq.w   1f                      | none saved: the Kits stay as they are
        bpl.w   5f                      | damaged: they stay too, and the player is told
        lea     FMT_WORK,%a0
        lea     PSRC,%a1
        bsr.w   path
        lea     FMT_STRD,%a0
        lea     PATH,%a1
        bsr.w   path
        clrl    %sp@-
        pea     PATH
        pea     PSRC
        jsr     F_COPY
        lea     %sp@(12),%sp
        tstl    %d0
        bmi.s   4f
        bsr.w   read_kits
        tstl    %d0
        bne.s   6f
        bsr.w   undo_none               | the undos and the pattern copy name the Kits
        bsr.w   clips_none              | as they were before the reload
        clrl    KDIRTY
        bsr.w   log_clear
        bsr.w   card_same
        lea     FMT_EWORK,%a0
        lea     FMT_ESTRD,%a1
        bsr.w   edits_copy
        tstl    %d0
        bmi.s   2f
        bsr.w   read_edits
        bra.s   3f
2:      bsr.w   ed_clear
        moveq   #1,%d0
        movel   %d0,EDIRTY
        bsr.w   write_if_dirty
3:      bsr.w   log_write               | an empty log: the one on the card adds to this same kits.work
        bra.w   cs1_save
4:      clrl    WPROJ                   | the copy broke off: kits.work may be cut short,
        moveq   #1,%d0                  | the library is whole and is written again
        movel   %d0,KDIRTY
        movel   %d0,LDIRTY
        rts
5:      addql   #1,CNT_BADFILE
        moveq   #1,%d0
        movel   %d0,SHOWBAD
        rts
6:      clrl    READY                   | the card failed after the look: the library is
        bsr.w   lib_empty               | not known, so it is never written, and the
        bsr.w   log_clear               | project plays its Parts (KITS FILE ERROR)
        bsr.w   undo_none
        bsr.w   clips_none
        moveq   #1,%d0
        movel   %d0,NOWRITE
        movel   %d0,SHOWBAD
1:      rts

| clips_none: no list undo, no pattern copy or undo with a Kit. Clobbers d0.
clips_none:
        clrl    ACLIP_SET
        clrl    AUNDO_SET
        clrl    KUNDO_OP
        clrl    PUNDO_OP
        moveq   #-1,%d0
        movel   %d0,LASTPASTE
        rts

| partsaved (d0 = the part, the current bank): the stock Part Save's tail.
| The saved Part goes into the slot's Kit (a Part Clear ends here too: the
| slot then holds no Kit).
kits_st_partsaved:
        movel   %d0,%d4
        tstl    READY
        beq.w   9f
        moveq   #0,%d2
        moveb   CUR_BANK,%d2
        lsll    #2,%d2
        andil   #3,%d4
        addl    %d4,%d2                 | d2 = the slot
        KLEA    O_RESID,%a2
        tstl    CLEARING
        beq.s   1f
        clrl    CLEARING
        moveq   #-1,%d0
        moveb   %d0,%a2@(0,%d2:l)
        bra.w   cs1_save
1:      moveq   #0,%d3
        moveb   %a2@(0,%d2:l),%d3       | d3 = the Kit
        cmpil   #0xff,%d3
        beq.s   9f
        movel   %d3,%d0                 | the Kit's other copies: d2 = this slot
        movel   %d2,%d1
        bsr.w   others_mark
        movel   %d3,%d0
        bsr.w   kit_at                  | a0 = the record
        moveal  %a0,%a3
        movel   %d4,%d0
        bsr.w   saved_at                | a0 = the saved Part
        pea     PARTSZ
        movel   %a0,%sp@-
        pea     %a3@(R_PAY)
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %d3,%d0
        bsr.w   set_valid
        movel   %d3,%d0
        bsr.w   others_refresh
        moveq   #1,%d0
        movel   %d0,KDIRTY
9:      rts

| partclear: the stock Part Clear's entry; it ends in Part Save. Only while
| READY, as partsaved clears the flag only then: a flag left over would make
| the next SAVE KIT forget its slot and keep the record it never filled.
kits_st_partclear:
        tstl    READY
        beq.s   1f
        moveq   #1,%d0
        movel   %d0,CLEARING
1:      rts

| 0x4002e7b8: the PART key (MKII; FUNC+MIDI on the MKI): LOAD KIT.
kits_partkey:
        tstl    READY
        bne.s   1f
        bsr.s   kits_refused
        beq.w   kits_notice
        tstl    0x460d1060              | displaced: the stock PART window
        jmp     0x4002e7be
1:      bsr.w   paste_clone             | MKI FUNC+PASTE+MIDI
        tstl    %d0
        bne.s   2f
        bra.w   load_menu
2:      rts

| 0x4002dc9c: the Part edit menu's opener (MKII FUNC+PART). With PASTE held
| after a pattern paste: the paste clone; else stock's opener, whose popup
| call is the base's Part Edit menu (ot_part_menu), where KITS > SAVE KIT is.
kits_savekey:
        tstl    READY
        bne.s   3f
        bsr.s   kits_refused
        beq.w   kits_notice
        bra.s   1f
3:      bsr.w   paste_clone             | MKII FUNC+PASTE+PART
        tstl    %d0
        bne.s   2f
1:      mvzb    0x100b14cf,%d0          | displaced
        jmp     0x4002dca2
2:      rts

| MODULES LOADED can precede both the sample loan and the project read.
| Z set while waiting: show the notice alone. On refusal run stock and
| show the reason on the next UI tick, as opening a window clears a toast.
kits_refused:
        tstl    NO_PAGES
        bne.s   1f
        tstl    NOWRITE
        beq.s   2f
1:      mov3q.l #1,SHOW_REASON
2:      rts

kits_notice:
        lea     T_KMEM,%a0
        tstl    NO_PAGES
        bne.s   1f
        lea     T_KBAD,%a0
        tstl    NOWRITE
        bne.s   1f
        lea     T_KWAIT,%a0
        tstl    KBASE
        beq.s   1f
        lea     T_KLOAD,%a0
1:      bra.w   toast

| ot_part_menu's ask (abi 2) includes KITS in place of PART only once
| the project is ready.
| UNDO KIT, the last row, is left out while the pattern has none.
kits_pm_ask:
        moveq   #5,%d0
        movel   %d0,kits_part_menu+8
        moveq   #2,%d0                  | MODWERK_PART_MENU_LEAVE_ROW
        tstl    READY
        beq.s   1f
        bsr.w   undo_kit
        tstl    %d0
        bmi.s   2f
        moveq   #6,%d0
        movel   %d0,kits_part_menu+8
2:      moveq   #1,%d0                  | MODWERK_PART_MENU_LEAVE_PART
1:      rts

| ot_part_menu's choose (action): SAVE KIT, SAVE AS NEW, DUPLICATE KIT,
| RELOAD KIT, RENAME KIT, UNDO KIT, after the base has closed stock's popup. C
| convention: what it calls keeps d2-d7/a2-a6.
kits_pm_choose:
        tstl    READY
        bne.s   1f
        bra.w   kits_notice
1:      movel   %sp@(4),%d0
        beq.w   pm_save
        subql   #1,%d0
        beq.w   pm_savenew
        subql   #1,%d0
        beq.w   pm_dup
        subql   #1,%d0
        beq.w   pm_reload
        subql   #1,%d0
        beq.w   pm_rename
        subql   #1,%d0
        beq.s   pm_undo
        rts

| UNDO KIT: the pattern plays the Kit it had before its last load; again,
| the one it undid.
pm_undo:
        bsr.s   undo_kit
        tstl    %d0
        bmi.s   1f
        bsr.w   kits_load_current
        lea     T_LOADED,%a0
        bra.w   toast
1:      lea     T_NOUNDO,%a0
        bra.w   toast

| undo_kit -> d0 = the Kit the current pattern had before its last load,
| -1 for none or a cleared one. Clobbers d1/a0/a1.
undo_kit:
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        lsll    #4,%d0
        moveq   #0,%d1
        moveb   CUR_PTN,%d1
        andil   #15,%d1
        addl    %d1,%d0
        lea     UNDOK,%a0
        moveq   #0,%d1
        moveb   %a0@(0,%d0:l),%d1
        cmpil   #NUSE,%d1
        bcc.s   1f
        movel   %d1,%sp@-
        movel   %d1,%d0
        bsr.w   is_valid
        movel   %sp@+,%d1
        tstl    %d0
        beq.s   1f
        movel   %d1,%d0
        rts
1:      moveq   #-1,%d0
        rts

| undo_none: no pattern has a Kit to go back to. Clobbers d0/d1/a0.
undo_none:
        lea     UNDOK,%a0
        moveq   #-1,%d1
        moveq   #64,%d0
1:      movel   %d1,%a0@+
        subql   #1,%d0
        bne.s   1b
        rts

| SAVE KIT: the current Part into the Kit its slot holds, at once, as stock's
| Part SAVE. A slot with no Kit: SAVE AS NEW.
pm_save:
        bsr.w   cur_kit
        cmpil   #NUSE,%d0
        bcc.w   pm_savenew
        suba.l  %a0,%a0                 | the Kit keeps its name
        bsr.w   kits_save_current
        lea     T_SAVED,%a0
        bra.w   toast

| ptn_kit -> d0 = the Kit the current pattern plays (its own, else the
| current Part slot's), -1 for none.
ptn_kit:
        moveq   #0,%d1
        moveb   CUR_PTN,%d1
        bsr.w   assign_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        cmpil   #NUSE,%d0
        bcs.s   1f
        bsr.w   cur_kit
        cmpil   #NUSE,%d0
        bcc.s   9f
1:      movel   %d0,%sp@-
        bsr.w   is_valid
        movel   %d0,%d1
        movel   %sp@+,%d0
        tstl    %d1
        bne.s   2f
9:      moveq   #-1,%d0
2:      rts

| RELOAD KIT: the pattern's Kit as saved, as FUNC+CUE reloads it.
pm_reload:
        bsr.s   ptn_kit
        tstl    %d0
        bmi.s   pm_nokit
        bsr.w   kits_load_current
        lea     T_KRELOAD,%a0
        bra.w   toast
pm_nokit:
        lea     T_NOKIT,%a0
        bra.w   toast

| RENAME KIT: the pattern's Kit's name in stock's name editor.
pm_rename:
        bsr.s   ptn_kit
        tstl    %d0
        bmi.s   pm_nokit
        movel   %d0,SAVEK
        bsr.w   kit_at
        lea     NAMEBUF,%a1
        moveq   #7,%d1
1:      moveb   %a0@+,%a1@+
        subql   #1,%d1
        bpl.s   1b
        clrb    NAMEBUF+7
        pea     rename_named
        pea     1
        pea     NAMEBUF
        pea     T_KITNAME
        pea     7
        jsr     T_OPEN
        lea     %sp@(20),%sp
        rts

| the rename's done (confirmed): the Kit's name, and the current Part's
| (and its CS1 copy) while its slot holds that Kit, as SAVE KIT names it.
| An empty name keeps the Kit's.
rename_named:
        tstl    %sp@(4)
        beq.w   9f
        tstb    NAMEBUF
        beq.w   9f
        movel   SAVEK,%d0
        bsr.w   kit_at
        lea     NAMEBUF,%a1
        moveq   #7,%d1
1:      moveb   %a1@+,%a0@+
        subql   #1,%d1
        bpl.s   1b
        clrb    %a0@(-1)
        bsr.w   cur_kit
        cmpl    SAVEK,%d0
        bne.s   2f
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        bsr.w   bank_at
        moveq   #0,%d0
        moveb   CUR_PART,%d0
        andil   #3,%d0
        mulu.w  #7,%d0
        addal   #PNAMES,%a0
        addal   %d0,%a0
        lea     NAMEBUF,%a1
        bsr.w   name6
        moveq   #0,%d0
        moveb   CUR_PART,%d0
        andil   #3,%d0
        mulu.w  #7,%d0
        addil   #CS1_NAMES,%d0
        moveal  %d0,%a0
        lea     NAMEBUF,%a1
        bsr.w   name6
2:      movel   SAVEK,%d0
        bsr.w   mark_kit
        moveq   #1,%d0
        movel   %d0,KDIRTY
        lea     T_RENAMED,%a0
        bra.w   toast
9:      rts

| SAVE AS NEW: the name editor, on the current Kit's name (NEW KIT without
| one), as stock's SAVE AS NEW on a project; confirmed, the current Part
| goes into the first empty Kit and the pattern plays it (save_named).
pm_savenew:
        moveq   #-1,%d0
        bsr.w   next_free               | the first empty Kit
        tstl    %d0
        bmi.w   pm_nofree
        movel   %d0,SAVEK
        bsr.w   cur_kit
        cmpil   #NUSE,%d0
        bcc.s   3f
        movel   %d0,%sp@-
        bsr.w   is_valid
        movel   %d0,%d1
        movel   %sp@+,%d0
        tstl    %d1
        beq.s   3f
        bsr.w   kit_at
        tstb    %a0@
        bne.s   4f
3:      lea     DEFNAME,%a0
4:      lea     NAMEBUF,%a1
        moveq   #7,%d1
5:      moveb   %a0@+,%a1@+
        subql   #1,%d1
        bpl.s   5b
        clrb    NAMEBUF+7
        pea     save_named
        pea     1
        pea     NAMEBUF
        pea     T_KITNAME
        pea     7
        jsr     T_OPEN
        lea     %sp@(20),%sp
        rts
pm_nofree:
        lea     T_NOFREE,%a0
        bra.w   toast

| DUPLICATE KIT: the current Part, unsaved edits and all (as a stock Part
| copy), into a new Kit right after the Kit its slot holds, under that
| Kit's name. The Kits after it, up to the first empty one, move one row
| down, and everything that names them follows (kit_shift). The pattern
| keeps its Kit, its edits stay unsaved. No empty Kit after it: NO EMPTY
| KIT; no Kit in the slot, or a cleared one: NO KIT ON PATTERN. Nothing
| changes then.
pm_dup:
        lea     %sp@(-16),%sp
        movem.l %d2-%d3/%a2-%a3,%sp@
        bsr.w   cur_kit
        movel   %d0,%d2                 | d2 = k
        bsr.w   is_valid                | none, or a cleared one
        tstl    %d0
        bne.s   1f
        lea     T_NOKIT,%a0
        bra.w   8f
1:      movel   %d2,%d3                 | d3 = the first empty Kit after k
2:      addql   #1,%d3
        cmpil   #NUSE,%d3
        bcs.s   3f
        lea     T_NOFREE,%a0
        bra.w   8f
3:      movel   %d3,%d0
        bsr.w   is_valid
        tstl    %d0
        bne.s   2b
        movel   %d2,%d0                 | k+1 .. e-1 -> k+2 .. e
        movel   %d3,%d1
        bsr.w   kit_shift
        movel   %d2,%d0                 | the new record: k's name and flags,
        bsr.w   kit_at                  | the working Part
        moveal  %a0,%a2
        movel   %d2,%d0
        addql   #1,%d0
        bsr.w   kit_at
        moveal  %a0,%a3
        moveal  %a2,%a0
        moveal  %a3,%a1
        moveq   #R_PAY,%d0
        bsr.w   bytecopy
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        bsr.w   bank_at
        addal   #WORKOFF,%a0
        moveq   #0,%d1
        moveb   CUR_PART,%d1
        andil   #3,%d1
        movel   #PARTSZ,%d0
        mulu.l  %d1,%d0
        addal   %d0,%a0
        pea     PARTSZ
        movel   %a0,%sp@-
        pea     %a3@(R_PAY)
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %d2,%d0
        addql   #1,%d0
        bsr.w   vbit_set
        moveq   #1,%d0
        movel   %d0,KDIRTY
        bsr.w   cs1_save
        lea     T_DUPED,%a0
8:      bsr.w   toast
        movem.l %sp@,%d2-%d3/%a2-%a3
        lea     %sp@(16),%sp
        rts

| ---- moving Kits: every name of a Kit follows its record ----------------
| kit_shift: d0 = k, d1 = e (empty, k < e): the records k+1 .. e-1 move one
| down to k+2 .. e, and every reference follows; k+1 is left as it was
| (the caller fills it). A pattern or slot still naming the empty Kit e
| (ASSIGN survives a clear) names no Kit after it. Keeps d2-d7/a2-a6.
kit_shift:
        lea     %sp@(-12),%sp
        movem.l %d2-%d4,%sp@
        movel   %d0,%d2
        movel   %d1,%d3
        moveq   #1,%d0
        movel   %d0,MOVING
        bsr.w   map_ident
        lea     KMAP,%a0                | map: k < r < e -> r + 1
        movel   %d2,%d0
1:      addql   #1,%d0
        cmpl    %d3,%d0
        bcc.s   2f
        movel   %d0,%d1
        addql   #1,%d1
        moveb   %d1,%a0@(0,%d0:l)
        bra.s   1b
2:      moveq   #-1,%d1                 | what named the empty Kit e names none
        moveb   %d1,%a0@(0,%d3:l)       | (a pool entry for it is freed: 0xff+1)
        movel   %d3,%d4                 | records, from the end: e-1 -> e, ...
3:      movel   %d4,%d0
        subql   #1,%d0
        cmpl    %d2,%d0
        beq.s   4f
        movel   %d4,%d1
        bsr.w   reccopy
        subql   #1,%d4
        bra.s   3b
4:      movel   %d3,%d0                 | valid: k+1 .. e-1 held Parts, so e does now
        bsr.w   vbit_set
        bsr.w   map_apply
        movem.l %sp@,%d2-%d4
        lea     %sp@(12),%sp
        rts

| kit_swap: d0 = a, d1 = b: the two records, their valid bits and every
| reference trade places. Keeps d2-d7/a2-a6.
kit_swap:
        lea     %sp@(-20),%sp
        movem.l %d2-%d5/%a2,%sp@
        movel   %d0,%d2
        movel   %d1,%d3
        moveq   #1,%d0
        movel   %d0,MOVING
        bsr.w   map_ident
        lea     KMAP,%a0
        moveb   %d3,%a0@(0,%d2:l)
        moveb   %d2,%a0@(0,%d3:l)
        movel   %d2,%d0                 | a -> scratch, b -> a, scratch -> b
        bsr.w   kit_at
        pea     REC
        movel   %a0,%sp@-
        pea     V3BUF                   | the v3 import's buffer: free outside a load
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %d3,%d0
        movel   %d2,%d1
        bsr.w   reccopy
        movel   %d3,%d0
        bsr.w   mark_kit
        bsr.w   kit_at
        pea     REC
        pea     V3BUF
        movel   %a0,%sp@-
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %d2,%d0
        bsr.w   is_valid
        movel   %d0,%d4
        movel   %d3,%d0
        bsr.w   is_valid
        movel   %d0,%d5
        movel   %d2,%d0
        bsr.w   vbit_clr
        movel   %d3,%d0
        bsr.w   vbit_clr
        tstl    %d5
        beq.s   1f
        movel   %d2,%d0
        bsr.w   vbit_set
1:      tstl    %d4
        beq.s   2f
        movel   %d3,%d0
        bsr.w   vbit_set
2:      bsr.w   map_apply
        movem.l %sp@,%d2-%d5/%a2
        lea     %sp@(20),%sp
        rts

| reccopy: d0 = from, d1 = to: the whole record, by stock's MEMCPY. The
| valid bits are the caller's. Keeps d2-d7/a2-a6.
reccopy:
        movel   %a2,%sp@-
        movel   %d1,%sp@-
        bsr.w   kit_at
        moveal  %a0,%a2
        movel   %sp@+,%d0
        bsr.w   mark_kit
        bsr.w   kit_at
        pea     REC
        movel   %a2,%sp@-
        movel   %a0,%sp@-
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %sp@+,%a2
        rts

| vbit_set / vbit_clr: d0 = Kit: its valid bit alone (set_valid and
| clr_valid also drop its pooled edits, which a move must keep).
vbit_set:
        bsr.w   mark_kit
        movel   %d0,%d1
        lsrl    #3,%d1
        KLEA    O_VALID,%a0
        andil   #7,%d0
        bset    %d0,%a0@(0,%d1:l)
        rts
vbit_clr:
        bsr.w   mark_kit
        movel   %d0,%d1
        lsrl    #3,%d1
        KLEA    O_VALID,%a0
        andil   #7,%d0
        bclr    %d0,%a0@(0,%d1:l)
        rts

| map_ident: KMAP[i] = i for every Kit, 0xff (no Kit) included.
map_ident:
        lea     KMAP,%a0
        moveq   #0,%d0
1:      moveb   %d0,%a0@(0,%d0:l)
        addql   #1,%d0
        cmpil   #256,%d0
        bne.s   1b
        rts

| map_apply: every name of a Kit through KMAP: the patterns' ASSIGN, the
| slots' RESID, the edit pool's keys (Kit + 1, 0 free), UNDO KIT, the list
| clipboard and its undo, the pattern clipboard and its undo; then the
| files and the CS1 copy are behind. Keeps d2-d7/a2-a6.
map_apply:
        movel   %a2,%sp@-
        lea     KMAP,%a2
        KLEA    O_ASSIGN,%a0
        movel   #256,%d0
        bsr.s   map_bytes
        KLEA    O_RESID,%a0
        moveq   #64,%d0
        bsr.s   map_bytes
        lea     EDK,%a0
        moveq   #NEDIT,%d0
1:      moveq   #0,%d1
        moveb   %a0@,%d1
        beq.s   2f
        subql   #1,%d1
        moveb   %a2@(0,%d1:l),%d1
        addql   #1,%d1
        moveb   %d1,%a0@
2:      addql   #1,%a0
        subql   #1,%d0
        bne.s   1b
        lea     UNDOK,%a0
        movel   #256,%d0
        bsr.s   map_bytes
        lea     KCLIP,%a0
        bsr.s   map_long
        lea     KUNDO_K,%a0
        bsr.s   map_long
        lea     ACLIP,%a0
        bsr.s   map_long
        lea     AUNDO,%a0
        bsr.s   map_long
        bsr.w   order_moved
        moveq   #1,%d0
        movel   %d0,KDIRTY
        bsr.w   ed_dirty
        clrl    MOVING
        bsr.w   cs1_save
        movel   %sp@+,%a2
        rts
| map_bytes: a0 = bytes, d0 = count, a2 = KMAP.
map_bytes:
        moveq   #0,%d1
        moveb   %a0@,%d1
        moveb   %a2@(0,%d1:l),%a0@+
        subql   #1,%d0
        bne.s   map_bytes
        rts
| map_long: a0 = a long naming a Kit (0-254; else left as it is).
map_long:
        movel   %a0@,%d0
        cmpil   #NUSE,%d0
        bcc.s   1f
        moveb   %a2@(0,%d0:l),%d0
        andil   #0xff,%d0
        movel   %d0,%a0@
1:      rts

| CUE+LEFT / CUE+RIGHT in the Kit list: the Kit under the cursor one row up
| or down, swapped with its neighbour (empty or not), and the cursor with
| it. d0 = -1 up, 1 down.
list_move:
        lea     %sp@(-8),%sp
        movem.l %d2-%d3,%sp@
        movel   %d0,%d3
        bsr.w   list_kit
        movel   %d0,%d2
        bmi.s   9f                      | no list
        movel   %d2,%d1
        addl    %d3,%d1
        bmi.s   9f                      | Kit 001 up: nothing
        cmpil   #NUSE,%d1
        bcc.s   9f                      | Kit 255 down: nothing
        movel   %d1,%d3
        movel   %d2,%d0
        bsr.w   kit_swap
        movel   %d3,%d0                 | the cursor on the Kit it moved
        movel   %d0,MSEL
        movel   %d0,%sp@-
        pea     M_STATE
        jsr     M_SETSEL
        addql   #8,%sp
        bsr.w   relist
9:      movem.l %sp@,%d2-%d3
        lea     %sp@(8),%sp
        rts

| 0x40058a64: the MKI FUNC+BANK dispatch. With the Kit list open: the list
| closes and the Part Edit window opens (KITS' actions), as stock's
| FUNC+BANK opens it from its Part window (0x40058a86 -> PE_OPEN); with
| the Kit name editor open (SAVE AS NEW, RENAME KIT): cancelled. Anywhere
| else the stock dispatch (PATTERN SETTINGS on the main screen). The open
| list is KITS' when the callbacks M_OPEN stored are CBTAB.
kits_mkisave:
        tstl    READY
        beq.s   9f
        tstl    T_OBJ
        beq.s   2f
        movel   T_DONE,%d0
        cmpil   #save_named,%d0
        beq.s   1f
        cmpil   #rename_named,%d0
        bne.s   9f
1:      jmp     T_CANCEL                | done(0): nothing saved
2:      tstl    M_OBJ
        beq.s   9f
        movel   M_CBS,%d0
        cmpil   #CBTAB,%d0
        bne.s   9f
        jsr     M_CLOSE                 | M_OBJ is clear after it
        jmp     PE_OPEN                 | its popup call is the base's window
9:      movel   %d3,%sp@-               | displaced
        movel   %d2,%sp@-
        movel   %sp@(12),%d3
        jmp     0x40058a6c

| module_tick (api): every UI tick. After PART was refused while Kits was
| not ready (kits_refused), its reason shows on the next tick, as opening
| the stock window clears a toast. With a changed Kit not on the card yet
| (LDIRTY), and LOG_QUIET ticks gone with the transport stopped, no message,
| list or name editor open and no key or knob touched, Kits posts its card
| job (kits_cardjob). Otherwise two flags are read.
kits_tick:
        tstl    SHOW_REASON
        beq.s   1f
        clrl    SHOW_REASON
        tstl    READY                   | a new grant or project may have intervened
        beq.w   kits_notice
1:      tstl    SHOWBAD
        beq.s   3f
        moveq   #1,%d0                  | after the reload and the load that follows it,
        cmpl    JOB_RUNNING,%d0         | BAD_QUIET ticks with nothing on the screen:
        beq.s   4f                      | earlier the progress window hides it
        tstl    MESSAGE_UP
        bne.s   4f
        jsr     PROJ_OPEN               | 0 while LOADING PROJECT is up
        tstl    %d0
        beq.s   4f
        addql   #1,SHOWBAD
        movel   SHOWBAD,%d0
        cmpil   #BAD_QUIET,%d0
        bcs.s   3f
        clrl    SHOWBAD
        lea     T_KBAD,%a0
        bra.w   toast
4:      moveq   #1,%d0
        movel   %d0,SHOWBAD
3:      tstl    SHOWERR
        beq.s   2f
        bsr.w   io_notice
2:      tstl    LDIRTY
        beq.w   9f
        tstl    READY
        beq.s   8f
        tstl    NOWRITE
        bne.s   8f
        tstl    LPOSTED
        bne.s   8f
        tstl    SCHED                   | playing: after the stop
        bne.s   8f
        tstl    MESSAGE_UP
        bne.s   8f
        tstl    M_OBJ
        bne.s   8f
        tstl    T_OBJ
        bne.s   8f
        addql   #1,LWAIT
        movel   LWAIT,%d0
        cmpil   #LOG_QUIET,%d0
        bcs.s   9f
        moveq   #1,%d0                  | as stock's SYNC TO CARD refuses (0x40022cd4)
        cmpl    JOB_RUNNING,%d0
        beq.s   8f
        tstl    SAVE_PENDING
        bne.s   8f
        jsr     PROJ_OPEN
        tstl    %d0
        beq.s   8f
        moveq   #1,%d0
        movel   %d0,LPOSTED
        pea     kits_job
        pea     CARD_QUEUE
        jsr     QUEUE_POST
        addql   #8,%sp
8:      clrl    LWAIT
9:      rts

| 0x40085a18, the card task's job 15 (stock: write the arrangements a mask
| names), a2 = the job's record: Kits' own record writes the changes log and
| nothing else, any other goes on to stock's job. Then the task's next job.
kits_cardjob:
        cmpal   #kits_job,%a2
        beq.s   1f
        tstl    SAVE_PENDING            | displaced
        jmp     0x40085a1e
1:      lea     %sp@(-60),%sp
        movem.l %d0-%d7/%a0-%a6,%sp@
        clrl    LPOSTED
        tstl    LDIRTY                  | a stock write came first
        beq.s   2f
        tstl    SAVE_PENDING
        bne.s   2f
        bsr.w   log_write
2:      movem.l %sp@,%d0-%d7/%a0-%a6
        lea     %sp@(60),%sp
        jmp     0x4008484e

| module_key (code, pressed) -> nonzero takes the key. Kits follows CUE
| itself, and with CUE held in the Kit list LEFT and RIGHT move the Kit
| under the cursor up and down (list_move), as Arr Rows moves its rows;
| the release of a key whose press it took is taken too. Every other key,
| and LEFT/RIGHT anywhere else, passes on.
kits_key:
        clrl    LWAIT                   | no card write under a musician's hands
        movel   %sp@(4),%d0
        movel   %sp@(8),%d1
        cmpil   #KCUE,%d0
        bne.s   1f
        movel   %d1,CUEDOWN
        bra.s   8f
1:      moveq   #1,%d1                  | the key's bit in KTAKEN
        cmpil   #KLEFT,%d0
        beq.s   2f
        moveq   #2,%d1
        cmpil   #KRIGHT,%d0
        bne.s   8f
2:      tstl    %sp@(8)
        bne.s   3f
        movel   KTAKEN,%d0              | a release: ours when its press was
        andl    %d1,%d0
        beq.s   8f
        eorl    %d0,KTAKEN
        moveq   #1,%d0
        rts
3:      tstl    CUEDOWN
        beq.s   8f
        tstl    READY
        beq.s   8f
        tstl    M_OBJ
        beq.s   8f
        movel   M_CBS,%d0
        cmpil   #CBTAB,%d0
        bne.s   8f
        orl     %d1,KTAKEN
        moveq   #-1,%d0                 | LEFT: up
        subql   #1,%d1
        beq.s   4f
        moveq   #1,%d0                  | RIGHT: down
4:      bsr.w   list_move
        moveq   #1,%d0
        rts
8:      moveq   #0,%d0
        rts

| module_enc (encoder, delta) -> d0 nonzero takes the turn: the core's
| encoder event at the call of stock's dispatch 0x40061e00, which octabam's
| STORE patched (runtime.json). With a KITS list open, LEVEL (encoder 6)
| moves its cursor a row per detent (Octakit's LEVEL scroll); else 0, and
| the turn goes on to the next module and stock's dispatch.
kits_level:
        clrl    LWAIT
        moveq   #6,%d0
        cmpl    %sp@(4),%d0
        bne.s   9f
        tstl    READY
        beq.s   9f
        tstl    M_OBJ
        beq.s   9f
        movel   M_CBS,%d0
        cmpil   #CBTAB,%d0
        bne.s   9f
        movel   %d2,%sp@-
        movel   %sp@(12),%d2            | the delta, signed detents
        beq.s   8f
        bpl.s   2f
        negl    %d2
1:      pea     M_STATE
        jsr     M_UP
        addql   #4,%sp
        subql   #1,%d2
        bne.s   1b
        bra.s   3f
2:      pea     M_STATE
        jsr     M_DOWN
        addql   #4,%sp
        subql   #1,%d2
        bne.s   2b
3:      jsr     M_REDRAW
8:      movel   %sp@+,%d2
        moveq   #1,%d0                  | taken
        rts
9:      moveq   #0,%d0
        rts

| (Octabam's FUNC+YES detour at 0x4005e3d8, the SAVE KIT quick save, is not
| here: Temp Save patches that site, and the base has no hook for it yet.)

| ============================================================ Phase 2 ======

| list_kit -> d0: the Kit under the open KITS list's cursor; -1 no KITS
| list is open; -2 a KITS list is open on a row that is no Kit.
list_kit:
        moveq   #-1,%d0
        tstl    READY
        beq.s   9f
        tstl    M_OBJ
        beq.s   9f
        movel   MOWN,%d1
        beq.s   9f
        movel   M_ROW,%d0
        cmpil   #NUSE,%d0
        bcs.s   9f
        moveq   #-2,%d0
9:      rts

| relist: the open list's rows again, drawn.
relist:
        bsr.w   labels
        jsr     M_REDRAW
        moveq   #1,%d0
        movel   %d0,0x46c7c72c
        rts

| toast: a0 = text
toast:  pea     0x30
        movel   %a0,%sp@-
        jsr     NOTIFY
        addql   #8,%sp
        rts

| 0x40060f34 / 0x40060db0 / 0x40060eb4 (key, pressed): FUNC+REC, +STOP,
| +PLAY. With a KITS list open: copy, paste, clear the Kit under the
| cursor; a paste or a clear repeated on the same Kit undoes it. Both the
| press and the release are the list's then.
kits_lcopy:
        moveq   #0,%d0
        bsr.w   inactive_op
        tstl    %d0
        beq.s   1f
        rts
1:      bsr.w   list_kit
        tstl    %d0
        bpl.s   3f
        addql   #1,%d0
        bne.s   2f
        movel   %d3,%sp@-               | displaced
        movel   %d2,%sp@-
        movel   %sp@(12),%d3
        jmp     0x40060f3c
3:      tstl    %sp@(8)
        beq.s   2f
        movel   %d0,%sp@-               | the Kit under the cursor
        bsr.w   clip_kit                | its live Part when it is the current one
        movel   %sp@+,%d1
        tstl    %d0
        beq.s   4f                      | nothing to copy: the old copy stays
        movel   %d1,KCLIP
        moveq   #1,%d0
        movel   %d0,KCLIP_SET
        clrl    KUNDO_OP                | a new copy: the next paste pastes
        lea     T_COPIED,%a0
        bra.w   toast
4:      lea     T_EMPTY,%a0
        bra.w   toast
2:      rts

kits_lpaste:
        moveq   #1,%d0
        bsr.w   inactive_op
        tstl    %d0
        beq.s   1f
        rts
1:      bsr.w   list_kit
        tstl    %d0
        bpl.s   3f
        addql   #1,%d0
        bne.s   2f
        movel   %d3,%sp@-               | displaced
        movel   %d2,%sp@-
        movel   %sp@(12),%d3
        jmp     0x40060db8
3:      tstl    %sp@(8)
        beq.s   2f
        moveq   #1,%d1
        bra.w   list_op
2:      rts

kits_lclear:
        moveq   #2,%d0
        bsr.w   inactive_op
        tstl    %d0
        beq.s   1f
        rts
1:      bsr.w   list_kit
        tstl    %d0
        bpl.s   3f
        addql   #1,%d0
        bne.s   2f
        movel   %d3,%sp@-               | displaced
        movel   %d2,%sp@-
        movel   %sp@(12),%d3
        jmp     0x40060ebc
3:      tstl    %sp@(8)
        beq.s   2f
        moveq   #2,%d1
        bra.w   list_op
2:      rts

| list_op: d0 = Kit, d1 = 1 paste, 2 clear. The same op on the same Kit
| again restores what it replaced.
list_op:
        lea     %sp@(-24),%sp
        movem.l %d2-%d5/%a2-%a3,%sp@
        movel   %d0,%d4
        movel   %d1,%d5
        cmpl    KUNDO_OP,%d5
        bne.s   1f
        cmpl    KUNDO_K,%d4
        bne.s   1f
        bsr.w   kit_undo                | the undo
        lea     T_UNDONE,%a0
        bra.w   8f
1:      cmpil   #1,%d5
        bne.s   2f
        tstl    KCLIP_SET               | paste: a snapshot, onto any Kit
        beq.w   3f
        movel   KCLIP,%d0
        bmi.w   3f
2:      movel   %d4,%d0                 | the undo copy of the target
        bsr.w   kit_at
        lea     KUNDOREC,%a1
        movel   #REC,%d0
        bsr.w   bytecopy
        movel   %d4,%d0
        bsr.w   is_valid
        movel   %d0,KUNDO_VALID
        movel   %d5,KUNDO_OP
        movel   %d4,KUNDO_K
        cmpil   #1,%d5
        bne.s   4f
        movel   %d4,%d0                 | paste: the snapshot -> the target
        moveq   #64,%d1
        bsr.w   others_mark
        movel   %d4,%d0
        bsr.w   kit_at
        moveal  %a0,%a1
        lea     KCLIPREC,%a0
        movel   #REC,%d0
        bsr.w   bytecopy
        movel   %d4,%d0
        bsr.w   set_valid
        movel   %d4,%d0
        bsr.w   others_refresh
        lea     T_PASTED,%a0
        bra.s   7f
4:      movel   %d4,%d0                 | clear: the slots that held it, unknown
        bsr.w   forget_kit
        movel   %d4,%d0
        bsr.w   clr_valid
        movel   %d4,%d0
        bsr.w   kit_at
        moveal  %a0,%a1                 | the whole record, name and Part
        moveq   #0,%d0
        movel   #REC/2,%d1
41:     movew   %d0,%a1@+
        subql   #1,%d1
        bne.s   41b
        movel   %d4,%d0
        bsr.w   kit_at
        lea     T_CLEARED,%a0
7:      moveq   #1,%d0
        movel   %d0,KDIRTY
8:      movel   %a0,%sp@-
        bsr.w   live_kit                | the current pattern's Kit: at once
        moveal  %sp@+,%a0
        bsr.w   toast
        bsr.w   cs1_save
        bsr.w   relist
        bra.s   9f
3:      lea     T_NOCOPY,%a0
        bsr.w   toast
9:      movem.l %sp@,%d2-%d5/%a2-%a3
        lea     %sp@(24),%sp
        rts

| live_kit: d4 = a Kit the list just pasted, cleared or undid. When it is
| the current pattern's Kit the current Part follows now: a valid Kit is
| loaded, an empty one is the stock Part Clear (1.40C's own result).
live_kit:
        moveq   #0,%d1
        moveb   CUR_PTN,%d1
        bsr.w   assign_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        cmpl    %d4,%d0
        bne.s   9f
        movel   %d4,%d0
        bsr.w   is_valid
        tstl    %d0
        beq.s   2f
        movel   %d4,%d0
        bra.w   kits_load_current
2:      moveq   #0,%d0
        moveb   CUR_PART,%d0
        andil   #3,%d0
        movel   %d0,%sp@-
        jsr     0x4004a9d0              | the stock Part Clear; its tail marks the slot as no Kit
        addql   #4,%sp
        clrl    CLEARING
        bra.w   redraw
9:      rts

| redraw: the screen as stock's FUNC+CUE leaves it (0x4005e0a8..0x4005e0d8).
redraw:
        moveq   #1,%d0
        movel   %d0,0x46c7c72c
        moveq   #-1,%d0
        movel   %d0,%sp@-
        jsr     0x4004d948
        addql   #4,%sp
        jsr     0x40032208
        jsr     0x4004d640
        jsr     0x400486cc
        jsr     0x4006dbe8
        jsr     0x40077b00
        jsr     0x4002f2f8
        rts

| menu_follow: d0 = bank, d1 = the pattern just requested. With a KITS list
| open, its cursor goes to that pattern's Kit (none: the first row). Keeps
| d2-d7/a2-a6.
menu_follow:
        tstl    READY
        beq.w   9f
        tstl    M_OBJ
        beq.w   9f
        movel   M_CBS,%d2
        cmpil   #CBTAB,%d2
        bne.w   9f
        movel   MOWN,%d2
        beq.w   9f
        lea     %sp@(-20),%sp
        movem.l %d2-%d4,%sp@
        movel   %d0,%d4                 | d4 = bank
        andil   #15,%d1
        lsll    #4,%d0
        addl    %d1,%d0
        KLEA    O_ASSIGN,%a0
        moveq   #0,%d2
        moveb   %a0@(0,%d0:l),%d2       | d2 = the requested pattern's Kit
        cmpil   #NUSE,%d2
        bcs.s   5f
        moveq   #0,%d2
5:      movel   %d2,MSEL
        movel   %d2,%sp@-
        pea     M_STATE
        jsr     M_SETSEL
        addql   #8,%sp
        bsr.w   relist
        movem.l %sp@,%d2-%d4
        lea     %sp@(20),%sp
9:      rts

| clip_kit: d0 = Kit -> d0 = 1 when KCLIPREC holds a snapshot of it. The
| live Part when the Kit is what the current pattern plays (ASSIGN) or what
| the current slot holds (RESID): it may carry edits no record has, and a
| cleared Kit (ASSIGN survives a clear) can still be copied from it. An
| empty Kit also copies the current Part when the slot holds no Kit (the
| SAVE KIT row an unsaved Part opens on). Any other: its record, when
| valid. 0: nothing to copy.
clip_kit:
        lea     %sp@(-28),%sp
        movem.l %d2-%d5/%a2-%a3,%sp@
        movel   %d0,%d4                 | d4 = Kit
        moveq   #0,%d1
        moveb   CUR_PTN,%d1
        bsr.w   assign_at
        moveq   #0,%d5
        moveb   %a0@,%d5                | d5 = ASSIGN
        bsr.w   cur_kit
        movel   %d0,%d3                 | d3 = RESID of the current slot
        cmpl    %d4,%d5
        beq.w   1f
        cmpl    %d4,%d3
        beq.w   1f
        movel   %d4,%d0
        bsr.w   is_valid
        tstl    %d0
        beq.s   5f
        movel   %d4,%d0                 | another Kit: its record
        bsr.w   kit_at
        lea     KCLIPREC,%a1
        movel   #REC,%d0
        bsr.w   bytecopy
        moveq   #1,%d0
        bra.w   9f
5:      cmpil   #0xff,%d3               | no Kit on the current slot and none
        bne.w   8f                      | assigned: the unsaved Part is copyable
        cmpil   #0xff,%d5
        bne.w   8f
1:      lea     KCLIPREC,%a2            | the live Part -> the snapshot
        moveal  %a2,%a1
        moveq   #0,%d0
        movel   #REC/2,%d1
2:      movew   %d0,%a1@+
        subql   #1,%d1
        bne.s   2b
        movel   %d4,%d0
        bsr.w   is_valid
        tstl    %d0
        beq.s   3f
        movel   %d4,%d0
        bsr.w   kit_at
        tstb    %a0@
        beq.s   3f
        moveq   #7,%d1                  | the Kit's name
4:      moveb   %a0@+,%a2@+
        subql   #1,%d1
        bpl.s   4b
        bra.s   6f
3:      lea     DEFNAME,%a0
        moveal  %a2,%a1
        moveq   #7,%d1
7:      moveb   %a0@+,%a1@+
        subql   #1,%d1
        bpl.s   7b
6:      lea     KCLIPREC,%a2
        clrb    %a2@(7)
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        bsr.w   bank_at
        addal   #WORKOFF,%a0
        moveq   #0,%d1
        moveb   CUR_PART,%d1
        andil   #3,%d1
        movel   #PARTSZ,%d0
        mulu.l  %d1,%d0
        addal   %d0,%a0
        pea     PARTSZ
        movel   %a0,%sp@-
        pea     %a2@(R_PAY)
        jsr     MEMCPY
        lea     %sp@(12),%sp
        moveq   #1,%d0
        bra.s   9f
8:      moveq   #0,%d0
9:      movem.l %sp@,%d2-%d5/%a2-%a3
        lea     %sp@(28),%sp
        rts

| kit_undo: KUNDOREC and the Kit KUNDO_K trade places.
kit_undo:
        lea     %sp@(-12),%sp
        movem.l %d2-%d3/%a2,%sp@
        movel   KUNDO_K,%d2
        movel   %d2,%d0
        tstl    KUNDO_VALID
        bne.s   3f
        bsr.w   forget_kit              | back to an empty Kit: as a clear, its slots keep
        bra.s   4f                      | what they play (no empty record goes into one)
3:      moveq   #64,%d1
        bsr.w   others_mark
4:
        movel   %d2,%d0
        bsr.w   kit_at
        moveal  %a0,%a2
        lea     KUNDOREC,%a1
        movel   #REC/2,%d0
1:      movew   %a2@,%d1
        movew   %a1@,%a2@+
        movew   %d1,%a1@+
        subql   #1,%d0
        bne.s   1b
        movel   %d2,%d0
        bsr.w   is_valid
        movel   %d0,%d3
        movel   %d2,%d0
        bsr.w   clr_valid
        tstl    KUNDO_VALID
        beq.s   2f
        movel   %d2,%d0
        bsr.w   set_valid
2:      movel   %d3,KUNDO_VALID
        movel   %d2,%d0
        bsr.w   others_refresh
        moveq   #1,%d0
        movel   %d0,KDIRTY
        clrl    KUNDO_OP
        movem.l %sp@,%d2-%d3/%a2
        lea     %sp@(12),%sp
        rts

| forget_kit: d0 = Kit: no slot is known to hold it.
forget_kit:
        movel   %d2,%sp@-
        moveq   #-1,%d2
        KLEA    O_RESID,%a0
        moveq   #63,%d1
1:      cmpb    %a0@(0,%d1:l),%d0
        bne.s   2f
        moveb   %d2,%a0@(0,%d1:l)
2:      subql   #1,%d1
        bpl.s   1b
        movel   %sp@+,%d2
        rts

| bytecopy: a0 -> a1, d0 bytes (word aligned, even). Keeps d2-d7/a2-a6.
bytecopy:
        lsrl    #1,%d0
1:      movew   %a0@+,%a1@+
        subql   #1,%d0
        bne.s   1b
        rts

| next_free: d0 = a Kit -> d0 = the next empty Kit after it, wrapping;
| -1 when every Kit holds a Part.
next_free:
        movel   %d2,%sp@-
        movel   %d3,%sp@-
        movel   %d0,%d2
        movel   #NUSE,%d3
1:      addql   #1,%d2
        cmpil   #NUSE,%d2
        bcs.s   3f
        moveq   #0,%d2
3:      movel   %d2,%d0
        bsr.w   is_valid
        tstl    %d0
        beq.s   2f
        subql   #1,%d3
        bne.s   1b
        moveq   #-1,%d2
2:      movel   %d2,%d0
        movel   %sp@+,%d3
        movel   %sp@+,%d2
        rts

| cpkit: d0 = from, d1 = to: the whole record (name, Part), valid.
cpkit:  lea     %sp@(-8),%sp
        movem.l %d2/%a2,%sp@
        movel   %d1,%d2
        bsr.w   kit_at
        moveal  %a0,%a2
        movel   %d2,%d0
        bsr.w   kit_at
        moveal  %a0,%a1
        moveal  %a2,%a0
        movel   #REC,%d0
        bsr.w   bytecopy
        movel   %d2,%d0
        bsr.w   set_valid
        moveq   #1,%d0
        movel   %d0,KDIRTY
        movem.l %sp@,%d2/%a2
        lea     %sp@(8),%sp
        rts

| ---- the pattern clipboard carries the pattern's Kit ----------------------
| 0x40026eb0 (pattern): the pattern copy (FUNC+REC), current bank.
kits_pcopy:
        clrl    PUNDO_OP                | a new copy: the next paste pastes (as stock)
        lea     %sp@(-12),%sp
        movem.l %d0-%d1/%a0,%sp@
        tstl    READY
        beq.s   1f
        movel   %sp@(12+4),%d1
        bsr.w   assign_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        movel   %d0,ACLIP
        moveq   #1,%d0
        movel   %d0,ACLIP_SET
1:      movem.l %sp@,%d0-%d1/%a0
        lea     %sp@(12),%sp
        movel   %sp@(4),%d0             | displaced
        movel   #0x8ed8,%d1
        jmp     0x40026eba

| 0x40026ef0 (?, pattern): the paste's undo snapshot of the target.
kits_psnap:
        lea     %sp@(-12),%sp
        movem.l %d0-%d1/%a0,%sp@
        tstl    READY
        beq.s   1f
        movel   %sp@(12+8),%d1
        movel   %d1,AUNDO_PTN
        bsr.w   assign_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        movel   %d0,AUNDO
        moveb   CUR_BANK,%d0
        extb.l  %d0
        movel   %d0,AUNDO_BANK
        moveq   #1,%d0
        movel   %d0,AUNDO_SET
1:      movem.l %sp@,%d0-%d1/%a0
        lea     %sp@(12),%sp
        movel   %sp@(8),%d0             | displaced
        lea     %sp@(4),%a0
        jmp     0x40026ef8

| 0x4002b9b0 (src, pattern): a pattern written from the clipboard (a
| paste: the copied pattern's Kit) or the undo buffer (an undo: the Kit
| it had), current bank.
kits_pstore_ptn:
        lea     %sp@(-16),%sp
        movem.l %d0-%d2/%a0,%sp@
        tstl    READY
        beq.w   9f
        movel   %sp@(16+8),%d1
        andil   #15,%d1
        movel   %sp@(16+4),%d2
        cmpil   #CLIPBUF,%d2
        bne.s   1f
        tstl    ACLIP_SET
        beq.s   9f
        bsr.w   assign_at
        movel   ACLIP,%d0
        moveb   %d0,%a0@
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        lsll    #4,%d0
        addl    %d1,%d0
        movel   %d0,LASTPASTE
        bra.s   8f
1:      cmpil   #UNDOBUF,%d2
        bne.s   9f
        tstl    AUNDO_SET
        beq.s   9f
        cmpl    AUNDO_PTN,%d1
        bne.s   9f
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        cmpl    AUNDO_BANK,%d0
        bne.s   9f
        bsr.w   assign_at
        movel   AUNDO,%d0
        moveb   %d0,%a0@
8:      movel   %a0,%d0                 | another pattern now: no undo of its loads
        KLEA    O_ASSIGN,%a0
        subl    %a0,%d0
        lea     UNDOK,%a0
        moveq   #-1,%d1
        moveb   %d1,%a0@(0,%d0:l)
        moveq   #1,%d0
        movel   %d0,KDIRTY
        bsr.w   cs1_save
9:      movem.l %sp@,%d0-%d2/%a0
        lea     %sp@(16),%sp
        lea     %sp@(-16),%sp           | displaced
        moveml  %d2-%d4/%a2,%sp@
        jmp     0x4002b9b8

| assign_at: d1 = pattern of the current bank -> a0 = its ASSIGN byte
assign_at:
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        lsll    #4,%d0
        andil   #15,%d1
        addl    %d1,%d0
        KLEA    O_ASSIGN,%a0
        addal   %d0,%a0
        rts

| paste_clone: FUNC+PASTE+PART (MKI FUNC+PASTE+MIDI): with PASTE (STOP)
| still held after a pattern paste, the pasted pattern's Kit is copied to
| the next empty Kit and the pattern plays the copy. -> d0 = 1 when it
| ran (the key does nothing else).
paste_clone:
        pea     KSTOP
        jsr     PUSHED
        addql   #4,%sp
        tstl    %d0
        beq.s   9f
        movel   LASTPASTE,%d0
        bmi.s   9f
        lea     %sp@(-8),%sp
        movem.l %d2-%d3,%sp@
        movel   %d0,%d2                 | d2 = the pasted pattern (bank*16 + n)
        moveq   #-1,%d0
        movel   %d0,LASTPASTE
        KLEA    O_ASSIGN,%a0
        moveq   #0,%d3
        moveb   %a0@(0,%d2:l),%d3
        movel   %d3,%d0
        bsr.w   is_valid
        tstl    %d0
        beq.s   1f
        movel   %d3,%d0
        bsr.w   next_free
        tstl    %d0
        bmi.s   2f
        movel   %d0,%sp@-
        movel   %d0,%d1
        movel   %d3,%d0
        bsr.w   cpkit
        movel   %sp@+,%d0
        KLEA    O_ASSIGN,%a0
        moveb   %d0,%a0@(0,%d2:l)
        bsr.w   cs1_save
        lea     T_CLONED,%a0
        bra.s   3f
1:      lea     T_EMPTY,%a0
        bra.s   3f
2:      lea     T_NOFREE,%a0
3:      bsr.w   toast
        movem.l %sp@,%d2-%d3
        lea     %sp@(8),%sp
        moveq   #1,%d0
        rts
9:      moveq   #0,%d0
        rts

| 0x400503c4 (a, b): FUNC+RIGHT. With PTN held: save the current Kit,
| copy it to the next empty Kit, copy the current pattern to the next
| empty pattern of the bank, which plays the copy, and request it.
kits_fright:
        tstl    READY
        beq.s   8f
        pea     KPTN
        jsr     PUSHED
        addql   #4,%sp
        tstl    %d0
        beq.s   8f
        tstl    FRIGHT_BUSY             | the press runs it; the release is its
        beq.s   1f
        clrl    FRIGHT_BUSY
        rts
1:      moveq   #1,%d0
        movel   %d0,FRIGHT_BUSY
        bra.w   pattern_clone
8:      movel   %sp@(4),%d1             | displaced
        movel   %sp@(8),%d0
        jmp     0x400503cc

pattern_clone:
        lea     %sp@(-28),%sp
        movem.l %d2-%d7/%a2,%sp@
        moveq   #0,%d6
        moveb   CUR_BANK,%d6            | d6 = bank
        moveq   #0,%d7
        moveb   CUR_PTN,%d7
        andil   #15,%d7                 | d7 = pattern
        movel   %d6,%d0                 | the pattern's own Kit first
        lsll    #4,%d0
        addl    %d7,%d0
        KLEA    O_ASSIGN,%a0
        moveq   #0,%d2
        moveb   %a0@(0,%d0:l),%d2
        cmpil   #NUSE,%d2
        bcs.s   1f
        bsr.w   cur_kit                 | else the slot's
        movel   %d0,%d2                 | d2 = the Kit to save into
        cmpil   #NUSE,%d2
        bcs.s   1f
        moveq   #-1,%d0
        bsr.w   next_free
        movel   %d0,%d2
        bmi.w   7f
1:      movel   %d2,%d0                 | the current Part saved into it
        suba.l  %a0,%a0
        bsr.w   kits_save_current
        movel   %d2,%d0
        bsr.w   next_free
        movel   %d0,%d3                 | d3 = the copy
        bmi.w   7f
        movel   %d7,%d4                 | d4 = the next empty pattern
2:      addql   #1,%d4
        cmpil   #16,%d4
        beq.w   6f
        movel   %d6,%sp@-
        movel   %d4,%sp@-
        jsr     HASCONT
        addql   #8,%sp
        tstl    %d0
        bne.s   2b
        movel   %d2,%d0
        movel   %d3,%d1
        bsr.w   cpkit
        movel   %d6,%d0                 | the pattern, through the stock store
        bsr.w   bank_at
        movel   %d7,%d0
        movel   #PSTRIDE,%d1
        mulu.l  %d1,%d0
        addal   %d0,%a0
        movel   %d4,%sp@-
        movel   %a0,%sp@-
        jsr     0x4002b9b0
        addql   #8,%sp
        movel   %d6,%d0
        lsll    #4,%d0
        addl    %d4,%d0
        KLEA    O_ASSIGN,%a0
        moveb   %d3,%a0@(0,%d0:l)
        bsr.w   cs1_save
        movel   %d4,%sp@-
        movel   %d6,%sp@-
        jsr     REQUEST
        addql   #8,%sp
        moveq   #-1,%d0                 | PTN is still down: its release is not a
        movel   %d0,PTN_USED            | SELECT PATTERN
        lea     T_PCOPIED,%a0
        bra.s   9f
6:      lea     T_NOPTN,%a0
        bra.s   9f
7:      lea     T_NOFREE,%a0
9:      bsr.w   toast
        movem.l %sp@,%d2-%d7/%a2
        lea     %sp@(28),%sp
        rts

| ---- PTN+FUNC+TRIG: copy, paste, clear an inactive pattern ---------------
| 0x40056b2c (pattern): a pattern trig with PTN held. With FUNC held too the
| trig names a target instead of requesting it (Octakit's PTN+FUNC+TRIG).
kits_ptrig:
        tstl    READY
        beq.s   9f
        movel   %sp@(4),%d0
        cmpil   #15,%d0
        bhi.s   9f
        pea     KFUNC
        jsr     PUSHED
        addql   #4,%sp
        tstl    %d0
        beq.s   9f
        movel   %sp@(4),%d0
        movel   %d0,PTGT
        rts
9:      moveq   #-1,%d0                 | a trig without FUNC: no target from an
        movel   %d0,PTGT                | earlier PTN+FUNC+TRIG stays armed
        movel   %a2,%sp@-               | displaced
        movel   %d2,%sp@-
        movel   %sp@(12),%d2
        jmp     0x40056b34

| inactive_op: d0 = 0 copy, 1 paste, 2 clear; the stack as the handler got
| it, 4 deeper. With PTN and the target's trig held, the op runs on that
| pattern of the current bank -> d0 = 1 (the key is taken); else 0.
inactive_op:
        movel   PTGT,%d1
        bmi.w   8f
        tstl    READY
        beq.w   8f
        lea     %sp@(-12),%sp
        movem.l %d2-%d3/%a2,%sp@
        movel   %d0,%d3                 | d3 = the op
        movel   %d1,%d2                 | d2 = the pattern
        pea     KPTN
        jsr     PUSHED
        addql   #4,%sp
        tstl    %d0
        beq.w   7f
        movel   %d2,%sp@-               | its trig: key code = pattern
        jsr     PUSHED
        addql   #4,%sp
        tstl    %d0
        beq.w   7f
        tstl    %sp@(12+4+8)            | the press acts; the release is taken
        beq.w   6f
        tstl    %d3
        bne.s   1f
        movel   %d2,%sp@-               | copy: the stock pattern copy
        jsr     0x40026eb0
        addql   #4,%sp
        lea     T_PCOPY,%a0
        bra.w   5f
1:      cmpl    PUNDO_OP,%d3            | the same op on the same pattern of the same
        bne.s   2f                      | bank, while stock's undo buffer still holds
        moveq   #0,%d0                  | Kits' snapshot: undo. About two dozen stock
        moveb   CUR_BANK,%d0            | routines refill that buffer, most not through
        lsll    #4,%d0                  | 0x40026ef0, so its CRC is the check, not a
        addl    %d2,%d0                 | hook on one of them
        cmpl    PUNDO_T,%d0
        bne.s   2f
        lea     UNDOBUF,%a0
        movel   #PSTRIDE,%d0
        bsr.w   crc32
        cmpl    PUNDO_SUM,%d0
        bne.s   2f
        movel   %d2,%sp@-
        pea     UNDOBUF
        jsr     0x4002b9b0
        addql   #8,%sp
        clrl    PUNDO_OP
        lea     T_UNDONE,%a0
        bra.w   5f
2:      cmpil   #1,%d3
        bne.s   3f
        movel   0x460d0ffa,%d0          | paste: a pattern on the clipboard
        cmpil   #14,%d0
        bne.w   4f
3:      movel   %d2,%sp@-               | the target's undo snapshot
        pea     0x11
        jsr     0x40026ef0
        addql   #8,%sp
        movel   %d3,PUNDO_OP
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        lsll    #4,%d0
        addl    %d2,%d0
        movel   %d0,PUNDO_T             | bank * 16 + pattern
        lea     UNDOBUF,%a0
        movel   #PSTRIDE,%d0
        bsr.w   crc32
        movel   %d0,PUNDO_SUM
        cmpil   #1,%d3
        bne.s   10f
        movel   %d2,%sp@-
        pea     CLIPBUF
        jsr     0x4002b9b0
        addql   #8,%sp
        lea     T_PPASTE,%a0
        bra.s   5f
10:     movel   %d4,%sp@-               | clear: every audio track's steps and locks
        moveq   #0,%d4
11:     pea     1
        movel   %d4,%sp@-
        movel   %d2,%sp@-
        jsr     0x40039df4
        lea     %sp@(12),%sp
        addql   #1,%d4
        moveq   #8,%d0
        cmpl    %d4,%d0
        bne.s   11b
        movel   %sp@+,%d4
        lea     T_PCLEAR,%a0
        bra.s   5f
4:      lea     T_NOPCOPY,%a0
5:      bsr.w   toast
6:      moveq   #1,%d0
        bra.s   9f
7:      moveq   #0,%d0
9:      movem.l %sp@,%d2-%d3/%a2
        lea     %sp@(12),%sp
        rts
8:      moveq   #0,%d0
        rts

| 0x4004c146: the status line's Part field, after stock formatted
| "Pt:%d %.6s" into d2's buffer: with a Kit assigned to the current
| pattern, "NNN name" (Octakit's form; eleven characters at most, as
| stock's). A cleared Kit keeps its number and shows "NNN ---". With none
| assigned (a new project) the Kit's number is the slot's own, bank * 4 +
| Part + 1, as "NNN ---": the status is never stock's Pt: / PartX once
| KITS is READY.
kits_status:
        tstl    READY
        beq.w   9f
        moveq   #0,%d1
        moveb   CUR_PTN,%d1
        bsr.w   assign_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        cmpil   #NUSE,%d0
        bcs.w   5f                      | the pattern has a Kit
        bsr.w   cur_kit                 | else the slot's
        cmpil   #NUSE,%d0
        bcs.w   5f
        moveq   #0,%d0                  | none: the slot's own number
        moveb   CUR_BANK,%d0
        lsll    #2,%d0
        moveq   #0,%d1
        moveb   CUR_PART,%d1
        andil   #3,%d1
        addl    %d1,%d0
        movel   %d0,%sp@-
        bra.w   1f
5:      movel   %d0,%sp@-
        bsr.w   is_valid
        tstl    %d0
        beq.w   1f
        movel   %sp@,%d0
        bsr.w   kit_at
        movel   %sp@+,%d0
        movel   %a0,%sp@-               | (buf, fmt, number, name)
        addql   #1,%d0
        movel   %d0,%sp@-
        pea     F_STATUS
        movel   %d2,%sp@-
        jsr     SPRINTF
        lea     %sp@(16),%sp
        bra.w   9f
1:      movel   %sp@+,%d0               | cleared or none: "NNN ---"
        addql   #1,%d0
        movel   %d0,%sp@-
        pea     F_EMPTY
        movel   %d2,%sp@-
        jsr     SPRINTF
        lea     %sp@(12),%sp
9:      lea     0x400a7230,%a0          | displaced
        jmp     0x4004c14c

| 0x4005e038: FUNC+CUE, stock's Part Reload of the current Part (only when
| its unsaved bit is set). With a Kit on the current pattern: that Kit from
| the library, whatever the bit says, and KIT RELOADED; else stock.
kits_freload:
        tstl    READY
        beq.s   8f
        moveq   #0,%d1
        moveb   CUR_PTN,%d1
        bsr.w   assign_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        cmpil   #NUSE,%d0
        bcc.s   8f
        movel   %d0,%sp@-               | Kit 0 is a Kit: bsr's tstl must not
        bsr.w   is_valid                | see the move that loaded d0
        tstl    %d0
        beq.s   7f
        movel   %sp@+,%d0
        bsr.w   kits_load_current
        pea     0x30
        pea     T_KRELOAD
        jsr     NOTIFY
        addql   #8,%sp
        rts
7:      addql   #4,%sp
8:      linkw   %fp,#-32                | displaced
        mvzb    0x80000003,%d1
        jmp     0x4005e042

| ============================================================ staging ======

| stage_req: d0 = bank, d1 = pattern. In task context only. Keeps d2: the
| stock callers of the scheduler and the chain append hold values there
| across the call (the PATTERN+TRIG handler its key, 0x40056ba4).
stage_req:
        movel   %d2,%sp@-
        bsr.s   1f
        movel   %sp@+,%d2
        rts
1:      cmpil   #15,%d0
        bhi.s   9f
        cmpil   #15,%d1
        bhi.s   9f
        tstl    READY
        beq.s   9f
        movel   %d0,%a0
        movew   %sr,%d0
        andil   #0x0700,%d0
        beq.s   1f
        addql   #1,CNT_ISR
        rts
1:      movel   %a0,%d0
        moveq   #0,%d2                  | no apply
        movel   %d0,%sp@-               | bank / pattern: CUR_* are not updated yet
        movel   %d1,%sp@-
        bsr.w   kits_stage
        movel   %sp@+,%d1
        movel   %sp@+,%d0
        bra.w   menu_follow             | the list cursor -> the requested Kit
9:      rts

| kits_stage: d0 = bank, d1 = pattern, d2 = 1 to apply the pattern's Part
| to the engine afterwards when it is the current pattern (the project
| load's post step; stopped). Keeps d2-d7/a2-a6.
kits_stage:
        lea     %sp@(-44),%sp
        movem.l %d2-%d7/%a2-%a6,%sp@
        movel   %d0,%d4                 | d4 = bank
        movel   %d1,%d5                 | d5 = pattern
        movel   %d2,%a5                 | a5 = apply
        movel   %d4,%d0
        lsll    #4,%d0
        addl    %d5,%d0
        KLEA    O_ASSIGN,%a0
        moveq   #0,%d6
        moveb   %a0@(0,%d0:l),%d6       | d6 = the Kit
        cmpil   #0xff,%d6
        beq.w   st_out
        movel   %d6,%d0
        bsr.w   is_valid
        tstl    %d0
        bne.s   1f
        addql   #1,CNT_INVALID
        bra.w   st_out
1:      movel   %d4,%d0
        movel   %d5,%d1
        bsr.w   pbyte_at                | a0 = the pattern's Part byte
        moveq   #0,%d7
        moveb   %a0@,%d7                | d7 = its slot
        cmpil   #3,%d7
        bhi.w   st_out
        movel   %d7,%d3                 | d3 = the slot it will play
        KLEA    O_RESID,%a2
        movel   %d4,%d0
        lsll    #2,%d0
        moveal  %a2,%a3
        addal   %d0,%a3                 | a3 = RESID[bank*4]
        moveq   #0,%d0
        moveb   %a3@(0,%d7:l),%d0
        cmpl    %d6,%d0
        beq.w   st_touch                | resident
| another slot of the bank already holds the Kit, with any unsaved edits:
| the pattern shares it, playing or not, as two patterns share a Part (no
| Kit is copied). Before the pattern's own slot: the Kit as saved there would
| leave this pattern without the edits.
        moveq   #0,%d2
3:      moveq   #0,%d0
        moveb   %a3@(0,%d2:l),%d0
        cmpl    %d6,%d0
        bne.s   4f
        movel   %d2,%d3
        bra.w   st_point
4:      addql   #1,%d2
        moveq   #4,%d0
        cmpl    %d2,%d0
        bne.s   3b
        movel   %d7,%d1
        bsr.w   slot_ok
        tstl    %d0
        beq.s   2f
st_own: movel   %d6,%d0                 | the pattern's own slot
        movel   %d4,%d1
        movel   %d7,%d2
        bsr.w   load_into
        movel   %d6,%d0
        movel   %d7,%d1
        bsr.w   ed_restore
        bra.w   st_touch
| another slot: the free one used longest ago
2:      moveq   #-1,%d3                 | d3 = the choice
        moveal  %d3,%a4                 | a4 = its stamp
        moveq   #0,%d2
5:      cmpl    %d7,%d2
        beq.s   6f
        movel   %d2,%d1
        bsr.w   slot_ok
        tstl    %d0
        beq.s   6f
        movel   %d4,%d0
        lsll    #2,%d0
        addl    %d2,%d0
        lea     LRU,%a0
        movel   %a0@(0,%d0:l:4),%d0
        cmpl    %a4,%d0
        bcc.s   6f
        moveal  %d0,%a4
        movel   %d2,%d3
6:      addql   #1,%d2
        moveq   #4,%d0
        cmpl    %d2,%d0
        bne.s   5b
        tstl    %d3
        bpl.s   7f
        bsr.w   st_spill                | no free slot: one whose edits can go to the pool
        tstl    %d3
        bmi.s   71f
        cmpl    %d7,%d3
        beq.w   st_own
        bra.s   7f
71:     addql   #1,CNT_NOSLOT
        bra.w   st_out
7:      movel   %d6,%d0
        movel   %d4,%d1
        movel   %d3,%d2
        bsr.w   load_into
        movel   %d6,%d0
        movel   %d3,%d1
        bsr.w   ed_restore
st_point:
        movel   %d4,%d0
        movel   %d5,%d1
        movel   %d3,%d2
        bsr.w   set_pbyte
        addql   #1,CNT_REPOINT
st_touch:
        addql   #1,STAMP
        movel   %d4,%d0
        lsll    #2,%d0
        addl    %d3,%d0
        lea     LRU,%a0
        movel   STAMP,%d1
        movel   %d1,%a0@(0,%d0:l:4)
        cmpl    #0,%a5
        beq.s   st_out
        moveq   #0,%d0                  | the current pattern: its Part applied
        moveb   CUR_BANK,%d0
        cmpl    %d4,%d0
        bne.s   st_out
        moveb   CUR_PTN,%d0
        cmpl    %d5,%d0
        bne.s   st_out
        movel   %d3,%sp@-
        jsr     P_SET
        addql   #4,%sp
st_out: movem.l %sp@,%d2-%d7/%a2-%a6
        lea     %sp@(44),%sp
        rts

| others_mark: d0 = a Kit about to be saved, d1 = the slot it is saved
| from. Every other slot RESID says holds it: refreshed after the save
| (REFRESH) when it is the Kit unedited and not playing, else unknown.
others_mark:
        lea     %sp@(-24),%sp
        movem.l %d2-%d6/%a2,%sp@
        movel   %d0,%d5
        movel   %d1,%d6
        lea     REFRESH,%a2
        moveq   #0,%d3                  | the slot, 0..63
1:      clrb    %a2@(0,%d3:l)
        cmpl    %d6,%d3
        beq.s   3f
        KLEA    O_RESID,%a0
        moveq   #0,%d0
        moveb   %a0@(0,%d3:l),%d0
        cmpl    %d5,%d0
        bne.s   3f
        movel   %d3,%d4
        lsrl    #2,%d4                  | d4 = its bank
        movel   %d3,%d1
        andil   #3,%d1
        bsr.w   slot_ok
        tstl    %d0
        beq.s   2f
        moveq   #1,%d0
        moveb   %d0,%a2@(0,%d3:l)
        bra.s   3f
2:      KLEA    O_RESID,%a0
        moveq   #-1,%d0
        moveb   %d0,%a0@(0,%d3:l)
3:      addql   #1,%d3
        moveq   #64,%d0
        cmpl    %d3,%d0
        bne.s   1b
        movem.l %sp@,%d2-%d6/%a2
        lea     %sp@(24),%sp
        rts

| others_refresh: d0 = the Kit just saved: into the slots others_mark kept.
others_refresh:
        lea     %sp@(-16),%sp
        movem.l %d2-%d3/%d5/%a2,%sp@
        movel   %d0,%d5
        lea     REFRESH,%a2
        moveq   #0,%d3
1:      tstb    %a2@(0,%d3:l)
        beq.s   2f
        clrb    %a2@(0,%d3:l)
        movel   %d5,%d0
        movel   %d3,%d1
        lsrl    #2,%d1
        movel   %d3,%d2
        andil   #3,%d2
        bsr.w   load_into
2:      addql   #1,%d3
        moveq   #64,%d0
        cmpl    %d3,%d0
        bne.s   1b
        movem.l %sp@,%d2-%d3/%d5/%a2
        lea     %sp@(16),%sp
        rts

| slot_ok: d4 = bank, d1 = slot -> d0 = 1 when a Kit may be copied there:
| slot_ok_named, and the slot's working Part is the Kit RESID names for
| it, byte for byte (nothing in it that no Kit holds), or, with no Kit
| in RESID, no pattern of the bank naming it or the stock default Part
| (PART_INIT) and no scene lock. Stock's
| unsaved bit is not the test: it stays set after an edit is undone and is set on
| every Part of a project saved without a Part Save (OCTABAM89_setgate:
| 0xf on bank 3, one slot equal to its saved copy). Keeps d1-d7/a1-a6.
slot_ok:
        bsr.w   slot_ok_named
        tstl    %d0
        bne.s   slot_equal
        rts
| slot_equal: d4 = bank, d1 = slot -> d0 = 1 when the slot's working Part
| is the Kit RESID names for it. Keeps d1-d7/a1-a6.
slot_equal:
        lea     %sp@(-16),%sp
        movem.l %d1-%d2/%a1-%a2,%sp@
        movel   %d4,%d2
        lsll    #2,%d2
        addl    %d1,%d2
        KLEA    O_RESID,%a0
        moveq   #0,%d0
        moveb   %a0@(0,%d2:l),%d0
        cmpil   #0xff,%d0
        beq.s   3f                      | unknown content: kept
        bsr.w   kit_at
        lea     %a0@(R_PAY),%a2
        movel   %d4,%d0
        bsr.w   bank_at
        addal   #WORKOFF,%a0
        movel   %sp@,%d1
        movel   #PARTSZ,%d0
        mulu.l  %d1,%d0
        addal   %d0,%a0
        bsr.w   part_eq
        bra.s   4f
| no Kit: free when no pattern of the bank names the slot, or when it
| holds the default Part (a NEW PROJECT's, a cleared Part's)
3:      moveq   #0,%d2                  | d2 = pattern
31:     movel   %d4,%d0
        movel   %d2,%d1
        bsr.w   pbyte_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        cmpl    %sp@,%d0
        beq.s   32f                     | named
        addql   #1,%d2
        moveq   #16,%d0
        cmpl    %d2,%d0
        bne.s   31b
        moveq   #1,%d0
        bra.s   4f
32:     pea     DEFPART
        jsr     PART_INIT
        addql   #4,%sp
        movel   %d4,%d0
        bsr.w   bank_at
        addal   #WORKOFF,%a0
        movel   %sp@,%d1
        movel   #PARTSZ,%d0
        mulu.l  %d1,%d0
        addal   %d0,%a0
        lea     DEFPART,%a2
        bsr.w   part_eq
4:      movem.l %sp@,%d1-%d2/%a1-%a2
        lea     %sp@(16),%sp
        rts
| part_eq: a0 = a working Part, a2 = a Kit's Part -> d0 = 1 when they are
| equal, byte for byte. Clobbers d0/d1/a0/a2.
part_eq:
        movel   %d2,%sp@-
        movel   #PARTSZ,%d2
        bsr.s   pe_run
        bne.s   8f
        moveq   #1,%d0
        bra.s   9f
8:      moveq   #0,%d0
9:      movel   %sp@+,%d2
        rts
| pe_run: d2 = an even length: a0 against a2 -> Z set when equal
pe_run: cmpil   #4,%d2
        bcs.s   2f
1:      movel   %a0@+,%d0
        cmpl    %a2@+,%d0
        bne.s   3f
        subql   #4,%d2
        cmpil   #4,%d2
        bcc.s   1b
2:      tstl    %d2
        beq.s   4f
        mvzw    %a0@+,%d0
        mvzw    %a2@+,%d1
        cmpl    %d1,%d0
3:      rts
4:      moveq   #0,%d0                  | Z set: equal
        rts

| slot_ok_named: d4 = bank, d1 = slot -> d0 = 1 when no engine track
| names it (while the transport runs) and no queued or chained pattern's
| Part byte does. Keeps d1-d7/a1-a6.
slot_ok_named:
        movel   %d2,%sp@-
        movel   %a1,%sp@-
        movel   SCHED,%d0
        subql   #1,%d0
        bne.s   2f
        lea     TRK_BANK,%a0
        moveq   #7,%d2
1:      moveq   #0,%d0
        moveb   %a0@(0,%d2:l),%d0
        cmpl    %d4,%d0
        bne.s   3f
        moveb   %a0@(8,%d2:l),%d0
        cmpl    %d1,%d0
        beq.s   ok_no
3:      subql   #1,%d2
        bpl.s   1b
2:      moveb   Q_BANK,%d0              | the queued pattern
        extb.l  %d0
        cmpl    %d4,%d0
        bne.s   ok_yes
        moveb   Q_PTN,%d0
        extb.l  %d0
        bmi.s   ok_yes
        bsr.s   qpart
        cmpl    %d1,%d0
        beq.s   ok_no
        tstl    CHAINED                 | each chain entry, in the same bank
        beq.s   ok_yes
        movel   CHAIN_N,%d2
        cmpil   #16,%d2
        bhi.s   ok_yes
        lea     CHAIN,%a1
4:      subql   #1,%d2
        bmi.s   ok_yes
        movel   %a1@(0,%d2:l:4),%d0
        andil   #15,%d0
        bsr.s   qpart
        cmpl    %d1,%d0
        bne.s   4b
ok_no:  moveq   #0,%d0
        bra.s   ok_ret
ok_yes: moveq   #1,%d0
ok_ret: movel   %sp@+,%a1
        movel   %sp@+,%d2
        rts
| qpart: d4 = bank, d0 = pattern -> d0 = its Part byte (keeps d1/d2/a1)
qpart:  movel   %d1,%sp@-
        movel   %d0,%d1
        movel   %d4,%d0
        bsr.w   pbyte_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        movel   %sp@+,%d1
        rts

| load_into: d0 = Kit, d1 = bank, d2 = slot. The Kit becomes the slot's
| saved and working Part, its name the Part's, the unsaved bit clear; in
| CS1 too for the current bank. Keeps d2-d7/a2-a6.
load_into:
        lea     %sp@(-44),%sp
        movem.l %d2-%d7/%a2-%a6,%sp@
        movel   %d0,%d5
        movel   %d1,%d6
        movel   %d2,%d7
        bsr.w   keep_unassigned
        movel   %d5,%d0
        bsr.w   kit_at
        moveal  %a0,%a3                 | a3 = the record
        movel   %d6,%d0
        bsr.w   bank_at
        moveal  %a0,%a2                 | a2 = the bank
        movel   #PARTSZ,%d3
        mulu.l  %d7,%d3                 | d3 = slot * PARTSZ
        lea     %a2@(0,%d3:l),%a4
        pea     PARTSZ
        pea     %a3@(R_PAY)
        movel   %a4,%d0
        addil   #SAVEDOFF,%d0
        movel   %d0,%sp@-
        jsr     MEMCPY
        lea     %sp@(12),%sp
        moveal  %a2,%a0
        addal   #SVALID,%a0
        moveq   #1,%d0
        moveb   %d0,%a0@(0,%d7:l)
        tstl    LI_SAVEDONLY
        bne.s   3f
        pea     PARTSZ
        pea     %a3@(R_PAY)
        movel   %a4,%d0
        addil   #WORKOFF,%d0
        movel   %d0,%sp@-
        jsr     MEMCPY
        lea     %sp@(12),%sp
        moveq   #1,%d0
        lsll    %d7,%d0
        notl    %d0
        moveal  %a2,%a0
        addal   #MODBITS,%a0
        moveb   %a0@,%d1
        andl    %d0,%d1
        moveb   %d1,%a0@
3:      movel   %d7,%d0                 | the name: six characters and a NUL
        mulu.w  #7,%d0
        moveal  %a2,%a0
        addal   #PNAMES,%a0
        addal   %d0,%a0
        moveal  %a3,%a1
        bsr.w   name6
        moveal  %a2,%a0
        addal   #BDIRTY,%a0
        moveq   #1,%d0
        movel   %d0,%a0@
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        cmpl    %d6,%d0
        bne.w   2f
        pea     PARTSZ
        pea     %a3@(R_PAY)
        movel   %d3,%d0
        addil   #CS1_SAVED,%d0
        movel   %d0,%sp@-
        jsr     MEMCPY
        lea     %sp@(12),%sp
        lea     CS1_SVALID,%a0
        moveq   #1,%d0
        moveb   %d0,%a0@(0,%d7:l)
        movel   %d7,%d0                 | the name's CS1 copy
        mulu.w  #7,%d0
        addil   #CS1_NAMES,%d0
        moveal  %d0,%a0
        moveal  %a3,%a1
        bsr.w   name6
        tstl    LI_SAVEDONLY
        bne.s   4f
        pea     PARTSZ
        pea     %a3@(R_PAY)
        movel   %d3,%d0
        addil   #CS1_WORK,%d0
        movel   %d0,%sp@-
        jsr     MEMCPY
        lea     %sp@(12),%sp
        moveq   #1,%d0
        lsll    %d7,%d0
        notl    %d0
        moveb   CS1_MOD,%d1
        andl    %d0,%d1
        moveb   %d1,CS1_MOD
4:      moveq   #1,%d0
        movel   %d0,GDIRTY
2:
        movel   %d6,%d0
        lsll    #2,%d0
        addl    %d7,%d0
        KLEA    O_RESID,%a0
        moveb   %d5,%a0@(0,%d0:l)
        moveq   #1,%d0
        movel   %d0,KDIRTY
        addql   #1,CNT_STAGED
        bsr.w   cs1_save
        movem.l %sp@,%d2-%d7/%a2-%a6
        lea     %sp@(44),%sp
        rts

| keep_unassigned: d5 = the Kit about to land, d6 = bank, d7 = slot. A
| pattern with no Kit plays whatever its slot holds; each one naming this
| slot is assigned the Kit RESID says the slot holds now, so it keeps
| playing that Kit. Clobbers d0-d4/a0-a1.
keep_unassigned:
        movel   %d6,%d0
        lsll    #2,%d0
        addl    %d7,%d0
        KLEA    O_RESID,%a0
        moveq   #0,%d4
        moveb   %a0@(0,%d0:l),%d4       | d4 = the slot's Kit now
        cmpil   #0xff,%d4
        beq.s   9f
        cmpl    %d5,%d4
        beq.s   9f
        moveq   #0,%d2                  | d2 = pattern
1:      movel   %d6,%d3
        lsll    #4,%d3
        addl    %d2,%d3                 | d3 = bank*16 + pattern
        KLEA    O_ASSIGN,%a1
        moveq   #0,%d0
        moveb   %a1@(0,%d3:l),%d0
        cmpil   #0xff,%d0
        bne.s   2f
        movel   %d6,%d0
        movel   %d2,%d1
        bsr.w   pbyte_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        cmpl    %d7,%d0
        bne.s   2f
        moveb   %d4,%a1@(0,%d3:l)
2:      addql   #1,%d2
        moveq   #16,%d0
        cmpl    %d2,%d0
        bne.s   1b
9:      rts

| ============================================================ the edit pool
| A slot whose working Part differs from its Kit holds edits no Kit has.
| When every slot of the bank is taken that way, kits_stage moves one
| slot's edits into the pool under its Kit (st_spill) and stages there;
| when that Kit is staged again its edits come back as the slot's working
| Part, unsaved (ed_restore). The library Kit changes only on SAVE KIT, as
| in Em's Octakit (runtime/manager.S, gk_reserve's spill). The pool is
| written to kitsedit.work beside kits.work when it changed (write_if_dirty),
| read back at a project load and a power-up (read_project), and copied to
| and from kitsedit.strd with SAVE PROJECT and RELOAD PROJECT, as stock
| keeps unsaved Parts. An entry is dropped for a Kit that is written,
| cleared or loaded with LOAD KIT. A full pool counts CNT_NOSLOT, as before.

| st_spill: kits_stage's d4 = bank, d7 = the pattern's slot -> d3 = a slot
| whose edits went into the pool (the pattern's own first, else the one
| used longest ago), or -1. Clobbers d0-d2/a0/a4.
st_spill:
        movel   %d7,%d1
        bsr.s   sp_cand
        tstl    %d0
        beq.s   1f
        movel   %d7,%d3
        bra.s   8f
1:      moveq   #-1,%d3
        moveal  %d3,%a4
        moveq   #0,%d2
2:      cmpl    %d7,%d2
        beq.s   3f
        movel   %d2,%d1
        bsr.s   sp_cand
        tstl    %d0
        beq.s   3f
        movel   %d4,%d0
        lsll    #2,%d0
        addl    %d2,%d0
        lea     LRU,%a0
        movel   %a0@(0,%d0:l:4),%d0
        cmpl    %a4,%d0
        bcc.s   3f
        moveal  %d0,%a4
        movel   %d2,%d3
3:      addql   #1,%d2
        moveq   #4,%d0
        cmpl    %d2,%d0
        bne.s   2b
        tstl    %d3
        bmi.s   9f
8:      movel   %d3,%d1
        bsr.w   ed_spill
        tstl    %d0
        bne.s   9f
        moveq   #-1,%d3
9:      rts

| sp_cand: d4 = bank, d1 = slot -> d0 = 1 when nothing names the slot and
| RESID names a Kit for it. Keeps d1-d7/a1-a6.
sp_cand:
        bsr.w   slot_ok_named
        tstl    %d0
        beq.s   9f
        movel   %d4,%d0
        lsll    #2,%d0
        addl    %d1,%d0
        KLEA    O_RESID,%a0
        moveb   %a0@(0,%d0:l),%d0
        andil   #0xff,%d0
        cmpil   #0xff,%d0
        beq.s   8f
        moveq   #1,%d0
        rts
8:      moveq   #0,%d0
9:      rts

| ed_clear: the pool empty. Clobbers d0, a0.
ed_clear:
        lea     EDK,%a0
        moveq   #NEDIT,%d0
1:      clrb    %a0@+
        subql   #1,%d0
        bne.s   1b
        clrl    LBITS+32
        clrl    LBITS+36
        rts

| ed_find: d0 = Kit -> d0 = its entry or -1, a0 = the entry's record.
| Clobbers d1.
ed_find:
        movel   %d2,%sp@-
        addql   #1,%d0
        lea     EDK,%a0
        moveq   #0,%d1
1:      moveq   #0,%d2
        moveb   %a0@(0,%d1:l),%d2
        cmpl    %d0,%d2
        beq.s   2f
        addql   #1,%d1
        moveq   #NEDIT,%d2
        cmpl    %d1,%d2
        bne.s   1b
        moveq   #-1,%d0
        bra.s   9f
2:      movel   %d1,%d0
        movel   #REC,%d2
        mulu.l  %d1,%d2
        moveal  EDBASE,%a0
        addal   %d2,%a0
9:      movel   %sp@+,%d2
        rts

| ed_drop: d0 = Kit: its entry freed. Clobbers d0, d1, a0.
ed_drop:
        bsr.s   ed_find
        tstl    %d0
        bmi.s   9f
        lea     EDK,%a0
        clrb    %a0@(0,%d0:l)
        bsr.s   ed_dirty
9:      rts

| ed_dirty: the pool changed: kitsedit.work is behind it. Keeps every
| register (the condition codes are those of d0).
ed_dirty:
        movel   %d0,%sp@-
        moveq   #1,%d0
        movel   %d0,EDIRTY
        movel   %d0,LDIRTY
        addql   #1,KMOD
        movel   %sp@+,%d0
        rts

| ed_spill: d4 = bank, d1 = slot -> d0 = 1 when the slot's working Part
| is in the pool under the Kit RESID
| names, 0 when the pool is full. Keeps d1-d7/a1-a6.
ed_spill:
        lea     %sp@(-16),%sp
        movem.l %d1-%d2/%a1/%a3,%sp@
        movel   %d4,%d0
        lsll    #2,%d0
        addl    %d1,%d0
        KLEA    O_RESID,%a0
        moveq   #0,%d2
        moveb   %a0@(0,%d0:l),%d2       | d2 = the slot's Kit
        movel   %d2,%d0
        bsr.w   ed_find
        tstl    %d0
        bpl.s   3f                      | its entry, overwritten
        lea     EDK,%a0
        moveq   #0,%d0
1:      tstb    %a0@(0,%d0:l)
        beq.s   2f
        addql   #1,%d0
        moveq   #NEDIT,%d1
        cmpl    %d0,%d1
        bne.s   1b
        moveq   #0,%d0                  | full
        bra.s   9f
2:      movel   %d2,%d1
        addql   #1,%d1
        moveb   %d1,%a0@(0,%d0:l)
        movel   #REC,%d1
        mulu.l  %d0,%d1
        moveal  EDBASE,%a0
        addal   %d1,%a0
3:      moveal  %a0,%a3                 | a3 = the entry's record
        addil   #NKITS,%d0              | its bit after the Kits'
        bsr.w   mark_kit
        movel   %d4,%d0
        bsr.w   bank_at
        addal   #WORKOFF,%a0
        movel   %sp@,%d1
        movel   #PARTSZ,%d0
        mulu.l  %d1,%d0
        addal   %d0,%a0
        pea     PARTSZ
        movel   %a0,%sp@-
        pea     %a3@(R_PAY)
        jsr     MEMCPY
        lea     %sp@(12),%sp
        bsr.w   ed_dirty
        moveq   #1,%d0
9:      movem.l %sp@,%d1-%d2/%a1/%a3
        lea     %sp@(16),%sp
        rts

| ed_restore: d0 = the Kit just loaded, d4 = bank, d1 = slot. With the
| Kit's edits in the pool: they become the slot's working Part, unsaved
| in CS1 for the current bank, and the
| entry is freed. Keeps d2-d7/a2-a6.
ed_restore:
        lea     %sp@(-20),%sp
        movem.l %d1-%d3/%a2-%a3,%sp@
        bsr.w   ed_find
        tstl    %d0
        bmi.w   9f
        lea     EDK,%a1
        clrb    %a1@(0,%d0:l)
        bsr.w   ed_dirty
        moveal  %a0,%a3                 | a3 = the entry's record
        movel   %d4,%d0
        bsr.w   bank_at
        moveal  %a0,%a2                 | a2 = the bank
        movel   %sp@,%d1
        movel   #PARTSZ,%d3
        mulu.l  %d1,%d3                 | d3 = slot * PARTSZ
        pea     PARTSZ
        pea     %a3@(R_PAY)
        movel   %a2,%d0
        addl    %d3,%d0
        addil   #WORKOFF,%d0
        movel   %d0,%sp@-
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %sp@,%d1                | the unsaved bit
        moveq   #1,%d0
        lsll    %d1,%d0
        moveal  %a2,%a0
        addal   #MODBITS,%a0
        moveq   #0,%d1
        moveb   %a0@,%d1
        orl     %d0,%d1
        moveb   %d1,%a0@
        moveal  %a2,%a0
        addal   #BDIRTY,%a0
        moveq   #1,%d0
        movel   %d0,%a0@
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        cmpl    %d4,%d0
        bne.s   2f
        pea     PARTSZ
        pea     %a3@(R_PAY)
        movel   %d3,%d0
        addil   #CS1_WORK,%d0
        movel   %d0,%sp@-
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %sp@,%d1
        moveq   #1,%d0
        lsll    %d1,%d0
        moveq   #0,%d1
        moveb   CS1_MOD,%d1
        orl     %d0,%d1
        moveb   %d1,CS1_MOD
        moveq   #1,%d0
        movel   %d0,GDIRTY
2:
9:      movem.l %sp@,%d1-%d3/%a2-%a3
        lea     %sp@(20),%sp
        rts

| set_pbyte: d0 = bank, d1 = pattern, d2 = slot; the bank's copy, CS1's
| for the current bank, and both marked for the bank writer. Keeps
| d2-d7/a2-a6.
set_pbyte:
        lea     %sp@(-8),%sp
        movem.l %d3-%d4,%sp@
        movel   %d0,%d3
        movel   %d1,%d4
        bsr.w   pbyte_at
        moveb   %d2,%a0@
        movel   %d3,%d0
        bsr.w   bank_at
        addal   #BDIRTY,%a0
        moveq   #1,%d0
        movel   %d0,%a0@
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        cmpl    %d3,%d0
        bne.s   1f
        movel   %d4,%d0
        movel   #PSTRIDE,%d1
        mulu.l  %d1,%d0
        addil   #CS1_PTN+PBYTE,%d0
        moveal  %d0,%a0
        moveb   %d2,%a0@
        moveq   #1,%d0
        movel   %d0,GDIRTY
1:      movem.l %sp@,%d3-%d4
        lea     %sp@(8),%sp
        rts

| ============================================================ LOAD / SAVE ==

| kits_load_current: d0 = Kit -> the current pattern plays it: the Kit in
| the current Part's saved copy, then the stock Part Reload.
kits_load_current:
        lea     %sp@(-44),%sp
        movem.l %d2-%d7/%a2-%a6,%sp@
        movel   %d0,%d5
        bsr.w   ed_drop                 | LOAD KIT is the Kit as saved
        moveq   #0,%d6
        moveb   CUR_BANK,%d6
        moveq   #0,%d7
        moveb   CUR_PART,%d7
        andil   #3,%d7
        moveq   #0,%d4
        moveb   CUR_PTN,%d4
        andil   #15,%d4
        movel   %d6,%d0                 | UNDO KIT: what the pattern had
        lsll    #4,%d0
        addl    %d4,%d0
        KLEA    O_ASSIGN,%a0
        moveq   #0,%d1
        moveb   %a0@(0,%d0:l),%d1
        cmpil   #0xff,%d1
        bne.s   1f
        movel   %d6,%d1
        lsll    #2,%d1
        addl    %d7,%d1
        KLEA    O_RESID,%a1
        moveb   %a1@(0,%d1:l),%d1
1:      moveb   %d5,%a0@(0,%d0:l)       | ASSIGN
        andil   #0xff,%d1
        cmpl    %d5,%d1                 | the same Kit again (RELOAD KIT): the undo stays
        beq.s   2f
        lea     UNDOK,%a0
        moveb   %d1,%a0@(0,%d0:l)
2:
        moveq   #1,%d0                  | the Kit as the slot's saved Part; the
        movel   %d0,LI_SAVEDONLY        | stock reload makes it the working one
        movel   %d5,%d0                 | (machine transitions from the Part
        movel   %d6,%d1                 | it replaces)
        movel   %d7,%d2
        bsr.w   load_into
        clrl    LI_SAVEDONLY
        movel   %d7,%sp@-
        jsr     P_RELOAD
        addql   #4,%sp
        moveq   #1,%d0                  | the screen as stock's FUNC+CUE leaves it
        movel   %d0,0x46c7c72c          | (0x4005e0a8..0x4005e0d8): drawn now,
        moveq   #-1,%d0                 | stopped or playing
        movel   %d0,%sp@-
        jsr     0x4004d948
        addql   #4,%sp
        jsr     0x40032208
        jsr     0x4004d640
        jsr     0x400486cc
        jsr     0x4006dbe8
        jsr     0x40077b00
        jsr     0x4002f2f8
        moveq   #1,%d0
        movel   %d0,KDIRTY
        bsr.w   cs1_save
        movem.l %sp@,%d2-%d7/%a2-%a6
        lea     %sp@(44),%sp
        rts

| kits_save_current: d0 = Kit, a0 = name (8 bytes) or 0 to keep the Kit's.
| The stock Part Save on the current Part; its tail fills the Kit.
kits_save_current:
        lea     %sp@(-44),%sp
        movem.l %d2-%d7/%a2-%a6,%sp@
        movel   %d0,%d5
        moveal  %a0,%a4
        moveq   #0,%d6
        moveb   CUR_BANK,%d6
        moveq   #0,%d7
        moveb   CUR_PART,%d7
        andil   #3,%d7
        movel   %d6,%d0
        lsll    #2,%d0
        addl    %d7,%d0
        KLEA    O_RESID,%a0
        moveb   %d5,%a0@(0,%d0:l)
        movel   %d7,%sp@-
        jsr     P_SAVE
        addql   #4,%sp
        movel   %d5,%d0
        bsr.w   kit_at
        moveal  %a0,%a3
        cmpl    #0,%a4
        beq.s   2f
        moveq   #7,%d1                  | the name, seven characters and a NUL
1:      moveb   %a4@+,%a3@+
        subql   #1,%d1
        bpl.s   1b
        clrb    %a3@(-1)
        movel   %d5,%d0
        bsr.w   kit_at
        moveal  %a0,%a3
2:      tstb    %a3@                    | a Kit has a name
        bne.s   3f
        lea     DEFNAME,%a1
        moveal  %a3,%a0
        moveq   #7,%d1
4:      moveb   %a1@+,%a0@+
        subql   #1,%d1
        bpl.s   4b
3:      movel   %d6,%d0                 | the stock Part's name: six characters
        bsr.w   bank_at
        movel   %d7,%d0
        mulu.w  #7,%d0
        addal   #PNAMES,%a0
        addal   %d0,%a0
        moveal  %a3,%a1
        bsr.w   name6
        movel   %d7,%d0                 | and its CS1 copy (the current bank)
        mulu.w  #7,%d0
        addil   #CS1_NAMES,%d0
        moveal  %d0,%a0
        moveal  %a3,%a1
        bsr.w   name6
        movel   %d6,%d0
        lsll    #4,%d0
        moveq   #0,%d1
        moveb   CUR_PTN,%d1
        andil   #15,%d1
        addl    %d1,%d0
        KLEA    O_ASSIGN,%a0
        moveb   %d5,%a0@(0,%d0:l)
        movel   %d5,%d0
        bsr.w   set_valid
        moveq   #1,%d0
        movel   %d0,KDIRTY
        bsr.w   cs1_save
        movem.l %sp@,%d2-%d7/%a2-%a6
        lea     %sp@(44),%sp
        rts

| ============================================================ the menus ====

| load_menu: the 255 Kits; the cursor on the current Part's.
load_menu:
        tstl    T_OBJ
        bne.w   m_out
        tstl    M_OBJ
        beq.s   1f
        jmp     M_CLOSE                 | PART again closes it
1:      lea     %sp@(-44),%sp
        movem.l %d2-%d7/%a2-%a6,%sp@
        bsr.w   labels
        lea     load_yes,%a0
        bsr.w   callbacks
        bsr.w   cur_kit
        cmpil   #NUSE,%d0
        bcs.s   2f
        moveq   #0,%d0
2:      movel   %d0,MSEL
        pea     CBTAB
        pea     LBTAB
        pea     MSEL
        movel   %d0,%sp@-
        pea     LROWS
        jsr     M_OPEN
        lea     %sp@(20),%sp
        moveq   #1,%d0
        movel   %d0,MOWN
        movem.l %sp@,%d2-%d7/%a2-%a6
        lea     %sp@(44),%sp
m_out:  rts

| cur_kit -> d0 = the Kit in the current Part's slot (0xff none).
cur_kit:
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        lsll    #2,%d0
        moveq   #0,%d1
        moveb   CUR_PART,%d1
        andil   #3,%d1
        addl    %d1,%d0
        KLEA    O_RESID,%a0
        moveq   #0,%d1
        moveb   %a0@(0,%d0:l),%d1
        movel   %d1,%d0
        rts

| a Kit row's YES
load_yes:
        movel   MSEL,%d0
        movel   %d0,%sp@-
        bsr.w   is_valid
        tstl    %d0
        bne.s   3f
        addql   #4,%sp
        pea     0x30
        pea     T_EMPTY
        jsr     NOTIFY
        addql   #8,%sp
        rts
3:      movel   %sp@+,%d0
        bsr.w   kits_load_current
        pea     0x30
        pea     T_LOADED
        jsr     NOTIFY
        addql   #8,%sp
        rts

| the name editor's done (confirmed)
save_named:
        tstl    %sp@(4)
        beq.s   1f
        movel   SAVEK,%d0
        lea     NAMEBUF,%a0
        bsr.w   kits_save_current
        pea     0x30
        pea     T_SAVED
        jsr     NOTIFY
        addql   #8,%sp
1:      rts

| labels: the list's rows "NNN name",
| "*" after a Kit no pattern plays, "NNN ---" for an empty Kit.
labels:
        lea     %sp@(-28),%sp
        movem.l %d2-%d5/%a2-%a4,%sp@
        lea     REFD,%a0                | which Kits an assignment names
        moveq   #7,%d1
1:      clrl    %a0@+
        subql   #1,%d1
        bpl.s   1b
        KLEA    O_ASSIGN,%a0
        lea     REFD,%a1
        movel   #255,%d2
2:      moveq   #0,%d0
        moveb   %a0@(0,%d2:l),%d0
        cmpil   #0xff,%d0
        beq.s   3f
        movel   %d0,%d1
        lsrl    #3,%d1
        andil   #7,%d0
        bset    %d0,%a1@(0,%d1:l)
3:      subql   #1,%d2
        bpl.s   2b
        lea     LBTAB,%a3
        lea     LBUF,%a4
        moveq   #0,%d2
5:      movel   %a4,%a3@+
        movel   %d2,%d0
        bsr.w   is_valid
        tstl    %d0
        bne.s   6f
        movel   %d2,%d0
        addql   #1,%d0
        movel   %d0,%sp@-
        pea     F_EMPTY
        movel   %a4,%sp@-
        jsr     SPRINTF
        lea     %sp@(12),%sp
        bra.s   8f
6:      lea     T_SPACE,%a2
        movel   %d2,%d0
        lsrl    #3,%d0
        lea     REFD,%a1
        moveb   %a1@(0,%d0:l),%d0
        movel   %d2,%d1
        andil   #7,%d1
        btst    %d1,%d0
        bne.s   7f
        lea     T_STAR,%a2
7:      movel   %d2,%d0
        bsr.w   kit_at
        movel   %a2,%sp@-
        movel   %a0,%sp@-
        movel   %d2,%d0
        addql   #1,%d0
        movel   %d0,%sp@-
        pea     F_ROW
        movel   %a4,%sp@-
        jsr     SPRINTF
        lea     %sp@(20),%sp
8:      lea     %a4@(16),%a4
        addql   #1,%d2
        cmpil   #NUSE,%d2
        bne.w   5b
        movem.l %sp@,%d2-%d5/%a2-%a4
        lea     %sp@(28),%sp
        rts

| callbacks: a0 = the YES handler for every row
callbacks:
        lea     CBTAB,%a1
        movel   #LROWS-1,%d0
1:      movel   %a0,%a1@+
        subql   #1,%d0
        bpl.s   1b
        rts

| ============================================================ the files ====

| path: a0 = format ("%s/kits.work"), a1 = 260 bytes. d0/d1/a0/a1 clobbered.
path:   movel   %a2,%sp@-
        movel   %a3,%sp@-
        moveal  %a0,%a2
        moveal  %a1,%a3
        clrl    %sp@-
        clrl    %sp@-
        jsr     PROJDIR
        addql   #8,%sp
        movel   %d0,%sp@-
        movel   %a2,%sp@-
        movel   %a3,%sp@-
        jsr     SPRINTF
        lea     %sp@(12),%sp
        movel   %sp@+,%a3
        movel   %sp@+,%a2
        rts

| fopen: a0 = path, a1 = mode -> d0 (< 0: failed)
fopen:  pea     IOB_LEN
        pea     IOB
        movel   %a1,%sp@-
        movel   %a0,%sp@-
        pea     FOBJ
        jsr     F_OPEN
        lea     %sp@(20),%sp
        bra.s   io_note
| fio: a0 = buffer, d0 = length, a1 = F_READ or F_WRITE -> d0 (1 = done)
fio:    movel   %d0,%sp@-
        movel   %a0,%sp@-
        pea     FOBJ
        jsr     %a1@
        lea     %sp@(12),%sp
        bra.s   io_note
fclose: pea     FOBJ
        jsr     F_CLOSE
        addql   #4,%sp
| io_note: d0 = stock's result: the first error (< 0) since IOERR was cleared
| stays in IOERR. Keeps d0, its flags set.
io_note:
        tstl    %d0
        bge.s   1f
        tstl    IOERR
        bne.s   1f
        movel   %d0,IOERR
1:      tstl    %d0
        rts

| io_fail: a write that failed: counted, and its reason shown by the next
| quiet tick (io_notice). Clobbers d0.
io_fail:
        addql   #1,CNT_IOERR
        movel   IOERR,%d0
        beq.s   1f
        movel   %d0,SHOWERR
1:      rts

| io_notice: SHOWERR in stock's message window (KITS NOT SAVED, stock's own
| reason), once the transport is stopped, no save runs and no other window is
| open. A save that fails for two files shows it once.
io_notice:
        tstl    SCHED
        bne.w   1f
        tstl    DIALOG_W
        beq.s   2f
        moveq   #3,%d0                  | its own window still up: the same message
        cmpl    DIALOG_N,%d0
        bne.w   1f
        movel   DIALOG_L3,%d0
        cmpl    T_KEPT,%d0
        bne.w   1f
        clrl    SHOWERR
        rts
2:
        tstl    MESSAGE_UP
        bne.s   1f
        tstl    M_OBJ
        bne.s   1f
        tstl    T_OBJ
        bne.s   1f
        moveq   #1,%d0                  | a save still running: once, after its last file
        cmpl    JOB_RUNNING,%d0
        beq.s   1f
        tstl    SAVE_PENDING
        bne.s   1f
        movel   SHOWERR,%sp@-
        clrl    SHOWERR
        jsr     ERR_TEXT
        movel   %d0,ERRLINES
        clrl    %sp@
        clrl    %sp@-
        pea     ERRLINES
        pea     3
        pea     T_NOTSAVED
        jsr     DIALOG
        lea     %sp@(20),%sp
1:      rts

| write_if_dirty: when READY and the files may be written, kits.work when
| KDIRTY and kitsedit.work when EDIRTY.
write_if_dirty:
        tstl    READY
        beq.w   9f
        tstl    NOWRITE
        bne.w   9f
        movel   %d3,%sp@-
        bsr.w   proj_id
        movel   KPROJ,%d0               | a directory with no kits.work of this library
        cmpl    WPROJ,%d0               | (SAVE TO NEW): both files, changed or not
        beq.s   0f
        moveq   #1,%d0
        movel   %d0,KDIRTY
        movel   %d0,EDIRTY
0:      movel   KMOD,%d3
        tstl    KDIRTY
        beq.s   1f
        bsr.w   write_kits
        tstl    %d0
        bne.s   1f
        clrl    KDIRTY
1:      tstl    EDIRTY
        beq.s   2f
        bsr.w   write_edits
        tstl    %d0
        bne.s   2f
        cmpl    KMOD,%d3                | the pool may have changed since: again next time
        bne.s   2f
        clrl    EDIRTY
2:      movel   KDIRTY,%d0              | both files whole and nothing changed since:
        orl     EDIRTY,%d0              | nothing for the log
        bne.s   3f
        cmpl    KMOD,%d3
        bne.s   3f
        clrl    LDIRTY
        clrl    LBITS+32
        clrl    LBITS+36
3:      movel   %sp@+,%d3
9:      rts

| write_edits -> d0 = 0 when kitsedit.work holds the pool: the header, EDK
| and every record (ED_LEN). Keeps d2-d7/a2-a6.
write_edits:
        movel   %d2,%sp@-
        clrl    IOERR
        lea     EDHDR,%a1
        movel   #EMAGIC,%d0
        movel   %d0,%a1@
        moveq   #EVERSION,%d0
        movel   %d0,%a1@(4)
        lea     EDK,%a0
        moveq   #NEDIT,%d0
        bsr.w   crc32
        movel   %d0,EDHDR+8
        moveal  EDBASE,%a0
        movel   #ED_LEN,%d0
        bsr.w   crc32
        movel   %d0,EDHDR+12
        lea     FMT_EWORK,%a0
        lea     PATH,%a1
        bsr.w   path
        lea     PATH,%a0
        lea     MODE_W,%a1
        bsr.w   fopen
        tstl    %d0
        bmi.s   8f
        lea     EDHDR,%a0
        moveq   #EHDR_LEN,%d0
        lea     F_WRITE,%a1
        bsr.w   fio
        movel   %d0,%d2
        subql   #1,%d2
        bne.s   7f
        lea     EDK,%a0
        moveq   #NEDIT,%d0
        lea     F_WRITE,%a1
        bsr.w   fio
        movel   %d0,%d2
        subql   #1,%d2
        bne.s   7f
        moveal  EDBASE,%a0
        movel   #ED_LEN,%d0
        lea     F_WRITE,%a1
        bsr.w   fio
        movel   %d0,%d2
        subql   #1,%d2
7:      bsr.w   fclose
        tstl    %d2
        bne.s   8f
        tstl    IOERR                   | the last sector or the size, at the close
        bne.s   8f
        moveq   #0,%d0
        bra.s   9f
8:      bsr.w   io_fail
        moveq   #-1,%d0
9:      movel   %sp@+,%d2
        rts

| read_edits: the pool from kitsedit.work; a missing or refused file leaves
| it empty. EDIRTY clear afterwards. Keeps d2-d7/a2-a6.
read_edits:
        bsr.w   ed_clear
        clrl    EDIRTY
        lea     FMT_EWORK,%a0
        lea     PATH,%a1
        bsr.w   path
        lea     PATH,%a0
        lea     MODE_R,%a1
        bsr.w   fopen
        tstl    %d0
        bmi.w   9f
        lea     EDHDR,%a0
        moveq   #EHDR_LEN,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.w   7f
        movel   EDHDR,%d0
        cmpil   #EMAGIC,%d0
        bne.w   7f
        moveq   #EVERSION,%d0
        cmpl    EDHDR+4,%d0
        bne.w   7f
        lea     EDK,%a0
        moveq   #NEDIT,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.w   7f
        moveal  EDBASE,%a0
        movel   #ED_LEN,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.w   7f
        bsr.w   fclose
        lea     EDK,%a0
        moveq   #NEDIT,%d0
        bsr.w   crc32
        cmpl    EDHDR+8,%d0
        bne.w   6f
        moveal  EDBASE,%a0
        movel   #ED_LEN,%d0
        bsr.w   crc32
        cmpl    EDHDR+12,%d0
        bne.w   6f
        rts
7:      bsr.w   fclose
6:      bsr.w   ed_clear                | refused: no edits rather than wrong ones
9:      rts

| edits_copy: a0 = the destination's format, a1 = the source's ->
| d0 (< 0: failed). Clobbers d0/d1/a0/a1.
edits_copy:
        movel   %a1,%sp@-
        lea     PSRC,%a1
        bsr.w   path
        movel   %sp@+,%a0
        lea     PATH,%a1
        bsr.w   path
        clrl    %sp@-
        pea     PATH
        pea     PSRC
        jsr     F_COPY
        lea     %sp@(12),%sp
        rts

| write_kits -> d0 = 0 when kits.work holds the image. A Kit changed while
| it was being written (KMOD) would fail its CRC: written again, three
| times at most. The logs on the card add to an older kits.work after it.
| Keeps d2-d7/a2-a6.
write_kits:
        movel   %d2,%sp@-
        movel   %d3,%sp@-
        movel   %d4,%sp@-
        bsr.w   proj_id
        clrl    IOERR
        moveq   #3,%d4
0:      movel   KMOD,%d3
        addql   #1,SEQ
        moveal  KBASE,%a0
        movel   SEQ,%d0
        movel   %d0,%a0@(H_GEN)
        movel   #MAGIC,%d0
        movel   %d0,%a0@
        moveq   #VERSION,%d0
        movel   %d0,%a0@(4)
        movel   #IMG_LEN,%d0
        movel   %d0,%a0@(8)
        KLEA    HDR_LEN,%a0
        movel   #IMG_LEN-HDR_LEN,%d0
        bsr.w   crc32
        moveal  KBASE,%a0
        movel   %d0,%a0@(12)
        lea     FMT_WORK,%a0
        lea     PATH,%a1
        bsr.w   path
        lea     PATH,%a0
        lea     MODE_W,%a1
        bsr.w   fopen
        tstl    %d0
        bmi.s   8f
        moveal  KBASE,%a0
        movel   #IMG_LEN,%d0
        lea     F_WRITE,%a1
        bsr.w   fio
        movel   %d0,%d2
        bsr.w   fclose
        subql   #1,%d2
        bne.s   8f
        tstl    IOERR                   | the last sector or the size, at the close
        bne.s   8f
        cmpl    KMOD,%d3
        beq.s   1f
        subql   #1,%d4
        bne.w   0b
        moveq   #1,%d0                  | the quiet write tries again
        movel   %d0,LDIRTY
        bra.s   8f
1:      clrl    SHOWERR
        movel   KPROJ,%d0
        movel   %d0,WPROJ
        bsr.w   log_kitbits             | every Kit is in kits.work
        bsr.w   card_same
        moveq   #0,%d0
        bra.s   9f
8:      clrl    WPROJ                   | no whole kits.work: the next write is one
        bsr.w   io_fail
        moveq   #-1,%d0
9:      movel   %sp@+,%d4
        movel   %sp@+,%d3
        movel   %sp@+,%d2
        rts

| read_kits -> d0 = 0 read and checked, 1 missing, 2 present but refused.
| A refused file leaves the image unknown; the caller decides.
read_kits:
        movel   %d2,%sp@-
        lea     FMT_WORK,%a0
        lea     PATH,%a1
        bsr.w   path
        lea     PATH,%a0
        lea     MODE_R,%a1
        clrl    WPROJ
        bsr.w   fopen
        tstl    %d0
        bpl.s   1f
        moveq   #1,%d0
        bra.w   9f
1:      moveal  KBASE,%a0
        moveq   #HDR_LEN,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.w   7f
        moveal  KBASE,%a0
        movel   %a0@,%d0
        cmpil   #MAGIC,%d0
        bne.w   7f
        moveq   #VERSION,%d0
        cmpl    %a0@(4),%d0
        bne.w   7f
        movel   %a0@(8),%d0
        cmpil   #IMG_LEN,%d0
        bne.s   7f
        KLEA    HDR_LEN,%a0
        movel   #IMG_LEN-HDR_LEN,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.s   7f
        bsr.w   fclose
        KLEA    HDR_LEN,%a0
        movel   #IMG_LEN-HDR_LEN,%d0
        bsr.w   crc32
        moveal  KBASE,%a0
        cmpl    %a0@(12),%d0
        bne.s   6f
        movel   %a0@(H_MARK),%d0        | written before 0.1.3: no numbers
        cmpil   #HMARK,%d0
        beq.s   2f
        bsr.w   hdr_new
2:      moveal  KBASE,%a0
        movel   %a0@(H_GEN),%d0
        bsr.w   seq_seen
        bsr.w   proj_id
        movel   KPROJ,%d0
        movel   %d0,WPROJ
        moveq   #0,%d0
        bra.s   9f
7:      bsr.w   fclose
6:      addql   #1,CNT_BADFILE
        moveq   #2,%d0
9:      movel   %sp@+,%d2
        rts


| strd_look -> d0 = 0 when kits.strd is whole, 1 missing, 2 damaged. Read
| in pieces beside the library, which it leaves alone. Keeps d2-d7/a2-a6.
strd_look:
        lea     %sp@(-16),%sp
        movem.l %d2-%d5,%sp@
        lea     FMT_STRD,%a0
        lea     PATH,%a1
        bsr.w   path
        lea     PATH,%a0
        lea     MODE_R,%a1
        bsr.w   fopen
        moveq   #1,%d5
        tstl    %d0
        bmi.w   9f
        moveq   #2,%d5
        lea     V3BUF,%a0
        moveq   #HDR_LEN,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.w   8f
        movel   V3BUF,%d0
        cmpil   #MAGIC,%d0
        bne.s   8f
        moveq   #VERSION,%d0
        cmpl    V3BUF+4,%d0
        bne.s   8f
        movel   V3BUF+8,%d0
        cmpil   #IMG_LEN,%d0
        bne.s   8f
        movel   V3BUF+12,%d4            | d4 = its CRC
        clrl    LCRC
        movel   #IMG_LEN-HDR_LEN,%d3    | d3 = what is left
1:      movel   #V3_REC,%d2             | d2 = this piece
        cmpl    %d2,%d3
        bcc.s   2f
        movel   %d3,%d2
2:      lea     V3BUF,%a0
        movel   %d2,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.s   8f
        lea     V3BUF,%a0
        movel   %d2,%d0
        movel   LCRC,%d1
        bsr.w   crc_more
        movel   %d0,LCRC
        subl    %d2,%d3
        bne.s   1b
        cmpl    %d4,%d0
        bne.s   8f
        moveq   #0,%d5
8:      bsr.w   fclose
9:      movel   %d5,%d0
        movem.l %sp@,%d2-%d5
        lea     %sp@(16),%sp
        rts

| read_project: kits.work, else Em's v3 files (IMPORT), else the stock
| Parts (MIGRATE) after the banks are in. A kits.work that is refused is
| never overwritten (NOWRITE) and the project plays its Parts as stock.
read_project:
        clrl    PENDING
        clrl    NOWRITE
        clrl    KDIRTY
        bsr.w   log_clear
        bsr.w   undo_none
        bsr.w   read_kits
        tstl    %d0
        bne.s   2f
        bsr.w   read_edits              | the pool belongs to this kits.work
        bsr.w   log_read                | and so may a log of later changes
        bra.w   card_same
2:      subql   #1,%d0
        beq.s   1f
        bsr.w   lib_empty
        moveq   #1,%d0                  | no prompt here (octabam's STORE had one):
        movel   %d0,NOWRITE             | README.md says how to start over
        bra.s   9f
1:      bsr.w   lib_empty
        moveq   #2,%d0                  | MIGRATE unless the import finds a file
        movel   %d0,PENDING
        bsr.w   v3_present
        tstl    %d0
        beq.s   9f
        moveq   #3,%d0                  | IMPORT
        movel   %d0,PENDING
9:      rts

| post_load: d0 = 1 when CS1's RESID and ASSIGN replace the file's (the
| power-up). Publish READY only after staging the current pattern's Kit.
post_load:
        movel   %d0,%d7
        tstl    PENDING                 | an empty library: no order on the card
        beq.s   0f
        bsr.w   card_same
0:
        bsr.w   proj_id                 | the CS1 copy is this project's
        movel   PENDING,%d0
        cmpil   #2,%d0
        bne.s   1f
        bsr.w   migrate
        bra.s   2f
1:      cmpil   #3,%d0
        bne.s   3f
        bsr.w   v3_import
2:      clrl    PENDING
        bsr.w   write_kits
        tstl    %d0
        sne     %d0
        extb.l  %d0
        negl    %d0
        movel   %d0,KDIRTY
        bra.s   4f
3:      tstl    %d7
        beq.s   4f
        bsr.w   cs1_load
4:      bsr.w   rescue_k256             | a kits.work saved into Kit 256
        tstl    %d0
        beq.s   5f
        moveq   #1,%d0
        movel   %d0,KDIRTY
5:      bsr.w   clips_none              | d0 = -1 after it
        movel   %d0,KCLIP
        clrl    KCLIP_SET
        movel   #MAGIC,%d0
        movel   %d0,KMAGIC
        lea     LRU,%a0
        moveq   #63,%d1
5:      clrl    %a0@+
        subql   #1,%d1
        bpl.s   5b
        tstl    NOWRITE                 | a refused kits.work: the Parts as stock
        bne.s   6f
        moveq   #1,%d0
        movel   %d0,JUSTLOADED
        bsr.w   cs1_save
        moveq   #0,%d0
        moveb   CUR_BANK,%d0
        moveq   #0,%d1
        moveb   CUR_PTN,%d1
        andil   #15,%d1
        moveq   #1,%d2
        bsr.w   kits_stage
        moveq   #1,%d0
        movel   %d0,READY
6:      rts

| ==================================================== the changes log ======
| kits.work is 1.6 MB, so it is written only when stock writes the project.
| Between those, a Kit that is saved, renamed, moved, pasted or cleared, and
| a pool entry, go to a log: the tables and only the records changed since
| kits.work was written (LBITS). The two log files are written in turn, so a
| power-off during a write leaves the one before it. A log counts only with
| the kits.work it adds to (its H_GEN and CRC) and with its CRCs right; the
| newest such log is laid over kits.work when that is read (log_read).

| mark_kit: d0 = a Kit (or NKITS + a pool entry): its record is not on the
| card. Keeps every register.
mark_kit:
        lea     %sp@(-12),%sp
        movem.l %d0-%d1/%a0,%sp@
        movel   %d0,%d1
        lsrl    #3,%d1
        lea     LBITS,%a0
        andil   #7,%d0
        bset    %d0,%a0@(0,%d1:l)
        moveq   #1,%d0
        movel   %d0,LDIRTY
        addql   #1,KMOD
        movem.l %sp@,%d0-%d1/%a0
        lea     %sp@(12),%sp
        rts

| log_clear: nothing for the log. log_kitbits: no Kit. Clobber d0/a0.
log_clear:
        clrl    LBITS+32
        clrl    LBITS+36
        clrl    LDIRTY
        clrl    LWAIT
log_kitbits:
        lea     LBITS,%a0
        moveq   #8,%d0
1:      clrl    %a0@+
        subql   #1,%d0
        bne.s   1b
        rts

| hdr_new: the header's numbers for a library no 0.1.3 wrote. Clobbers d0/a0.
hdr_new:
        moveal  KBASE,%a0
        clrl    %a0@(H_GEN)
        clrl    %a0@(H_ORDER)
        movel   #HMARK,%d0
        movel   %d0,%a0@(H_MARK)
        rts

| seq_seen: d0 = a number on the card: SEQ is never below it.
seq_seen:
        cmpl    SEQ,%d0
        bls.s   1f
        movel   %d0,SEQ
1:      rts

| card_same: the card's files number the Kits as the image does. Clobbers
| d0/a0.
card_same:
        moveal  KBASE,%a0
        movel   %a0@(H_ORDER),%d0
        movel   %d0,CORDER
        clrl    MOVED
        rts

| order_moved: KMAP was applied: a new order number, and CARD (a Kit now ->
| its number on the card, 0xff for one the card has not) follows. Clobbers
| d0/d1/a0/a1.
order_moved:
        movel   %d2,%sp@-
        tstl    MOVED
        bne.s   2f
        lea     CARD,%a0
        moveq   #0,%d0
1:      moveb   %d0,%a0@+
        addql   #1,%d0
        cmpil   #256,%d0
        bne.s   1b
2:      lea     CARD2,%a1
        moveq   #-1,%d1
        moveq   #64,%d0
3:      movel   %d1,%a1@+
        subql   #1,%d0
        bne.s   3b
        lea     KMAP,%a0
        lea     CARD,%a1
        movel   %a2,%sp@-
        lea     CARD2,%a2
        moveq   #0,%d0
4:      moveq   #0,%d1
        moveb   %a0@+,%d1
        moveb   %a1@+,%d2
        cmpil   #0xff,%d1
        beq.s   5f
        moveb   %d2,%a2@(0,%d1:l)
5:      addql   #1,%d0
        cmpil   #256,%d0
        bne.s   4b
        movel   %sp@+,%a2
        lea     CARD2,%a0
        lea     CARD,%a1
        moveq   #64,%d0
6:      movel   %a0@+,%a1@+
        subql   #1,%d0
        bne.s   6b
        moveq   #1,%d0
        movel   %d0,MOVED
        addql   #1,SEQ
        moveal  KBASE,%a0
        movel   SEQ,%d0
        movel   %d0,%a0@(H_ORDER)
        movel   %sp@+,%d2
        rts

| log_next: d2 = the last record looked at (-1 first) -> d2 = the next one
| in JTAB's bits and a0 = its place, or d2 = NLOG. Clobbers d0/d1.
log_next:
        lea     JTAB+JT_BITS,%a0
1:      addql   #1,%d2
        cmpil   #NLOG,%d2
        beq.s   9f
        movel   %d2,%d0
        movel   %d0,%d1
        lsrl    #3,%d1
        moveb   %a0@(0,%d1:l),%d1
        andil   #7,%d0
        btst    %d0,%d1
        beq.s   1b
        movel   %d2,%d0
        cmpil   #NKITS,%d0
        bcs.w   kit_at
        subil   #NKITS,%d0
        movel   #REC,%d1
        mulu.l  %d1,%d0
        addl    EDBASE,%d0
        moveal  %d0,%a0
9:      rts

| log_open: d0 = 0 or 1, the file, a1 = the mode -> d0 (< 0: failed)
log_open:
        movel   %a1,%sp@-
        lea     FMT_LOG1,%a0
        tstl    %d0
        beq.s   1f
        lea     FMT_LOG2,%a0
1:      lea     PATH,%a1
        bsr.w   path
        lea     PATH,%a0
        moveal  %sp@+,%a1
        bra.w   fopen

| log_write: the card task. The log, or both files whole when this project's
| directory has no kits.work of this library. A Kit changed meanwhile leaves
| LDIRTY set for the next write. An I/O error waits for the next change (or
| stock's own write: KDIRTY stays set), and the player is told (io_notice). -> d0 = 0 written. Keeps d2-d7/a2-a6.
log_write:
        lea     %sp@(-16),%sp
        movem.l %d2-%d5,%sp@
        moveq   #-1,%d5
        tstl    READY
        beq.w   9f
        tstl    NOWRITE
        bne.w   9f
        moveq   #1,%d0
        movel   %d0,LDIRTY
        tstl    MOVING                  | a move is half done: the next time
        bne.w   9f
        clrl    LDIRTY
        movel   KMOD,%d3
        bsr.w   proj_id
        movel   KPROJ,%d0
        cmpl    WPROJ,%d0
        beq.s   1f
        bsr.w   write_if_dirty
        moveq   #0,%d5
        bra.w   9f
1:      KLEA    O_ASSIGN,%a0            | the tables
        lea     JTAB,%a1
        movel   #JT_EDK/4,%d0
2:      movel   %a0@+,%a1@+
        subql   #1,%d0
        bne.s   2b
        lea     EDK,%a0
        moveq   #NEDIT/4,%d0
3:      movel   %a0@+,%a1@+
        subql   #1,%d0
        bne.s   3b
        lea     LBITS,%a0
        moveq   #10,%d0
4:      movel   %a0@+,%a1@+
        subql   #1,%d0
        bne.s   4b
        moveq   #0,%d4                  | the records' CRC
        moveq   #-1,%d2
5:      bsr.w   log_next
        cmpil   #NLOG,%d2
        beq.s   6f
        movel   #REC,%d0
        movel   %d4,%d1
        bsr.w   crc_more
        movel   %d0,%d4
        bra.s   5b
6:      addql   #1,SEQ
        lea     JHDR,%a1
        moveal  KBASE,%a0
        movel   #JMAGIC,%d0
        movel   %d0,%a1@
        moveq   #1,%d0
        movel   %d0,%a1@(4)
        movel   SEQ,%d0
        movel   %d0,%a1@(JH_SEQ)
        movel   %a0@(H_GEN),%d0
        movel   %d0,%a1@(JH_GEN)
        movel   %a0@(12),%d0
        movel   %d0,%a1@(JH_BASE)
        movel   %a0@(H_ORDER),%d0
        movel   %d0,%a1@(JH_ORDER)
        movel   %d4,%a1@(JH_RCRC)
        lea     JTAB,%a0
        movel   #JTAB_LEN,%d0
        bsr.w   crc32
        movel   %d0,JHDR+JH_TCRC
        lea     JHDR,%a0
        moveq   #JH_HCRC,%d0
        bsr.w   crc32
        movel   %d0,JHDR+JH_HCRC
        cmpl    KMOD,%d3                | changed since the look: not this one
        beq.s   60f
        moveq   #1,%d0
        movel   %d0,LDIRTY
        bra.w   9f
60:     clrl    IOERR
        movel   LOGSLOT,%d0             | the other file than the last
        eoril   #1,%d0
        movel   %d0,LOGSLOT
        lea     MODE_W,%a1
        bsr.w   log_open
        tstl    %d0
        bmi.w   8f
        lea     JHDR,%a0
        moveq   #JHDR_LEN,%d0
        lea     F_WRITE,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.w   7f
        lea     JTAB,%a0
        movel   #JTAB_LEN,%d0
        lea     F_WRITE,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.s   7f
        moveq   #-1,%d2
61:     bsr.w   log_next
        cmpil   #NLOG,%d2
        beq.s   62f
        movel   #REC,%d0
        lea     F_WRITE,%a1
        bsr.w   fio
        subql   #1,%d0
        beq.s   61b
        bra.s   7f
62:     bsr.w   fclose
        tstl    %d0
        bmi.s   8f
        moveq   #0,%d5
        clrl    SHOWERR
        moveq   #1,%d0                  | kits.work is behind the log
        movel   %d0,KDIRTY
        addql   #1,CNT_LOG
        movew   %sr,%d2                 | no key between the look and the marks
        movew   #0x2700,%sr
        cmpl    KMOD,%d3
        bne.s   63f
        bsr.w   card_same
        movew   %d2,%sr
        bsr.w   cs1_save
        bra.s   9f
63:     movew   %d2,%sr
        moveq   #1,%d0
        movel   %d0,LDIRTY
        bra.s   81f
7:      bsr.w   fclose
8:      bsr.w   io_fail
81:     movel   LOGSLOT,%d0             | not whole: the next write goes over this one
        eoril   #1,%d0
        movel   %d0,LOGSLOT
9:      movel   %d5,%d0
        movem.l %sp@,%d2-%d5
        lea     %sp@(16),%sp
        rts

| log_head: d0 = the file -> d0 = 1: open, its header and tables read and
| right, and it adds to this kits.work; 0 otherwise, closed.
log_head:
        lea     MODE_R,%a1
        bsr.w   log_open
        tstl    %d0
        bmi.w   9f
        lea     JHDR,%a0
        moveq   #JHDR_LEN,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.w   8f
        movel   JHDR,%d0
        cmpil   #JMAGIC,%d0
        bne.s   8f
        moveq   #1,%d0
        cmpl    JHDR+4,%d0
        bne.s   8f
        lea     JHDR,%a0
        moveq   #JH_HCRC,%d0
        bsr.w   crc32
        cmpl    JHDR+JH_HCRC,%d0
        bne.s   8f
        movel   JHDR+JH_SEQ,%d0
        bsr.w   seq_seen
        moveal  KBASE,%a0
        movel   %a0@(H_GEN),%d0
        cmpl    JHDR+JH_GEN,%d0
        bne.s   8f
        movel   %a0@(12),%d0
        cmpl    JHDR+JH_BASE,%d0
        bne.s   8f
        lea     JTAB,%a0
        movel   #JTAB_LEN,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.s   8f
        lea     JTAB,%a0
        movel   #JTAB_LEN,%d0
        bsr.w   crc32
        cmpl    JHDR+JH_TCRC,%d0
        bne.s   8f
        moveq   #1,%d0
        rts
8:      bsr.w   fclose
9:      moveq   #0,%d0
        rts

| log_read: after kits.work and the pool are read: the newest right log over
| them. Its records are read twice, first only to check them. Keeps
| d2-d7/a2-a6.
log_read:
        lea     %sp@(-16),%sp
        movem.l %d2-%d5,%sp@
        moveq   #0,%d0
        bsr.w   log_seq
        movel   %d0,%d4                 | d4, d5: the files' numbers, 0 for none
        moveq   #1,%d0
        bsr.w   log_seq
        movel   %d0,%d5
1:      moveq   #0,%d3                  | d3 = the newer one's file
        cmpl    %d4,%d5
        bls.s   2f
        moveq   #1,%d3
2:      movel   %d4,%d0
        orl     %d5,%d0
        beq.w   9f
        movel   %d3,LOGSLOT             | the next write goes to the other
        movel   %d3,%d0
        bsr.w   log_head
        tstl    %d0
        beq.s   6f
        moveq   #-1,%d2
        clrl    LCRC
3:      bsr.w   log_next
        cmpil   #NLOG,%d2
        beq.s   4f
        lea     V3BUF,%a0
        movel   #REC,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.s   5f
        lea     V3BUF,%a0
        movel   #REC,%d0
        movel   LCRC,%d1
        bsr.w   crc_more
        movel   %d0,LCRC
        bra.s   3b
4:      bsr.w   fclose
        movel   LCRC,%d0
        cmpl    JHDR+JH_RCRC,%d0
        beq.s   7f
        bra.s   6f
5:      bsr.w   fclose
6:      addql   #1,CNT_BADFILE          | not whole: the older one
        tstl    %d3
        beq.s   61f
        moveq   #0,%d5
        bra.w   1b
61:     moveq   #0,%d4
        bra.w   1b
7:      movel   %d3,%d0                 | right: into place
        bsr.w   log_head
        tstl    %d0
        beq.s   6b
        moveq   #-1,%d2
71:     bsr.w   log_next
        cmpil   #NLOG,%d2
        beq.s   72f
        movel   #REC,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        beq.s   71b
        bsr.w   fclose                  | the card failed between the two reads:
        addql   #1,CNT_IOERR            | kits.work alone again
        bsr.w   read_kits
        bsr.w   read_edits
        bra.s   9f
72:     bsr.w   fclose
        lea     JTAB,%a0
        KLEA    O_ASSIGN,%a1
        movel   #JT_EDK/4,%d0
73:     movel   %a0@+,%a1@+
        subql   #1,%d0
        bne.s   73b
        lea     EDK,%a1
        moveq   #NEDIT/4,%d0
74:     movel   %a0@+,%a1@+
        subql   #1,%d0
        bne.s   74b
        lea     LBITS,%a1
        moveq   #10,%d0
75:     movel   %a0@+,%a1@+
        subql   #1,%d0
        bne.s   75b
        moveal  KBASE,%a0
        movel   JHDR+JH_ORDER,%d0
        movel   %d0,%a0@(H_ORDER)
        moveq   #1,%d0                  | stock's next write folds it in
        movel   %d0,KDIRTY
        movel   %d0,EDIRTY
9:      movem.l %sp@,%d2-%d5
        lea     %sp@(16),%sp
        rts
| log_seq: d0 = the file -> d0 = its number, 0 when it does not count.
log_seq:
        bsr.w   log_head
        tstl    %d0
        beq.s   1f
        bsr.w   fclose
        movel   JHDR+JH_SEQ,%d0
1:      rts

| forget_bank: d0 = bank: its slots' Kits unknown.
forget_bank:
        lsll    #2,%d0
        KLEA    O_RESID,%a0
        moveq   #-1,%d1
        moveb   %d1,%a0@(0,%d0:l)
        moveb   %d1,%a0@(1,%d0:l)
        moveb   %d1,%a0@(2,%d0:l)
        moveb   %d1,%a0@(3,%d0:l)
        rts

| lib_empty: no Kit, no assignment, no slot holds one.
lib_empty:
        moveal  KBASE,%a0                | the header word at 16: unused, zero in a new library
        clrl    %a0@(16)
        bsr.w   hdr_new
        KLEA    O_ASSIGN,%a0
        moveq   #-1,%d0
        moveq   #63,%d1
1:      movel   %d0,%a0@+
        subql   #1,%d1
        bpl.s   1b
        KLEA    O_VALID,%a0
        moveq   #7,%d1
2:      clrl    %a0@+
        subql   #1,%d1
        bpl.s   2b
        KLEA    O_RESID,%a0
        moveq   #15,%d1
3:      movel   %d0,%a0@+
        subql   #1,%d1
        bpl.s   3b
        KLEA    O_LIB,%a0          | names cleared: a stale name never shows
        movel   #NKITS-1,%d1
4:      clrl    %a0@
        clrl    %a0@(4)
        lea     %a0@(REC),%a0
        subql   #1,%d1
        bpl.s   4b
        rts

| migrate: Kit bank*4+part = the stock Part as it plays (the working
| copy), its name; the slot holds it; each pattern with content plays its
| Part's Kit. Stock's saved copies are left as they are.
migrate:
        lea     %sp@(-44),%sp
        movem.l %d2-%d7/%a2-%a6,%sp@
        moveq   #0,%d4                  | bank
1:      movel   %d4,%d0
        bsr.w   bank_at
        moveal  %a0,%a2
        moveq   #0,%d5                  | part
2:      movel   %d4,%d6
        lsll    #2,%d6
        addl    %d5,%d6                 | d6 = Kit = slot
        movel   %d6,%d0
        bsr.w   kit_at
        moveal  %a0,%a3
        movel   #PARTSZ,%d0
        mulu.l  %d5,%d0
        lea     %a2@(0,%d0:l),%a4
        moveal  %a4,%a1
        addal   #WORKOFF,%a1
        pea     PARTSZ
        movel   %a1,%sp@-
        pea     %a3@(R_PAY)
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %d5,%d0
        mulu.w  #7,%d0
        moveal  %a2,%a1
        addal   #PNAMES,%a1
        addal   %d0,%a1
        moveal  %a3,%a0
        bsr.w   name6
        clrb    %a3@(6)
        clrb    %a3@(7)
        movel   %d6,%d0
        bsr.w   set_valid
        KLEA    O_RESID,%a0
        moveb   %d6,%a0@(0,%d6:l)
        addql   #1,%d5
        moveq   #4,%d0
        cmpl    %d5,%d0
        bne.w   2b
        moveq   #0,%d5                  | the patterns
5:      movel   %d4,%sp@-
        movel   %d5,%sp@-
        jsr     HASCONT
        addql   #8,%sp
        tstl    %d0
        beq.s   6f
        movel   %d4,%d0
        movel   %d5,%d1
        bsr.w   pbyte_at
        moveq   #0,%d0
        moveb   %a0@,%d0
        andil   #3,%d0
        movel   %d4,%d1
        lsll    #2,%d1
        addl    %d1,%d0
        movel   %d4,%d1
        lsll    #4,%d1
        addl    %d5,%d1
        KLEA    O_ASSIGN,%a0
        moveb   %d0,%a0@(0,%d1:l)
6:      addql   #1,%d5
        moveq   #16,%d0
        cmpl    %d5,%d0
        bne.s   5b
        addql   #1,%d4
        cmpl    %d4,%d0
        bne.w   1b
        movem.l %sp@,%d2-%d7/%a2-%a6
        lea     %sp@(44),%sp
        rts

| ---------------------------------------------------- Em's v3 files ------
| kits3a.work and kits3b.work: 0x600 bytes of superblock and manifests
| (root at 0x200, overlay at 0x400: assignments at +0x20, their valid
| bits at +0x120, the generation at +20, CRC-32 at +0x1fc), then 256
| records of 0x1a00 ('OTK3KITS', flags at +9 (bit 0 occupied), the
| generation at +20, the Kit at +24, the name at +0x20, the Part at +0x28,
| CRC-32 at +0x19fc). Per Kit the newest generation of either file;
| ASSIGN from the newest manifest. Read, never written.

v3_present:
        lea     FMT_V3A,%a0
        lea     PATH,%a1
        bsr.w   path
        lea     PATH,%a0
        lea     MODE_R,%a1
        bsr.w   fopen
        tstl    %d0
        bmi.s   1f
        bsr.w   fclose
        moveq   #1,%d0
        rts
1:      lea     FMT_V3B,%a0
        lea     PATH,%a1
        bsr.w   path
        lea     PATH,%a0
        lea     MODE_R,%a1
        bsr.w   fopen
        tstl    %d0
        bmi.s   2f
        bsr.w   fclose
        moveq   #1,%d0
        rts
2:      moveq   #0,%d0
        rts

v3_import:
        lea     %sp@(-44),%sp
        movem.l %d2-%d7/%a2-%a6,%sp@
        lea     V3GEN,%a0               | no record yet: generation 0, none taken
        movel   #NKITS-1,%d0
1:      clrl    %a0@+
        subql   #1,%d0
        bpl.s   1b
        lea     V3HAVE,%a0
        moveq   #7,%d0
2:      clrl    %a0@+
        subql   #1,%d0
        bpl.s   2b
        clrl    V3MGEN
        clrl    V3MHAVE
        lea     V3K256,%a0
        moveq   #7,%d0
3:      clrl    %a0@+
        subql   #1,%d0
        bpl.s   3b
        lea     FMT_V3A,%a0
        bsr.w   v3_file
        lea     FMT_V3B,%a0
        bsr.w   v3_file
        bsr.w   rescue_k256
        bsr.w   infer_resid
        movem.l %sp@,%d2-%d7/%a2-%a6
        lea     %sp@(44),%sp
        rts

| v3_file: a0 = the name's format. Keeps d2-d7/a2-a6 (v3_import saved them).
v3_file:
        lea     PATH,%a1
        bsr.w   path
        lea     PATH,%a0
        lea     MODE_R,%a1
        bsr.w   fopen
        tstl    %d0
        bmi.w   vf_out
        lea     V3BUF,%a0               | the superblock and both manifests
        movel   #V3_RECS,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.w   vf_close
        lea     V3BUF+0x200,%a2
        bsr.w   v3_manifest
        lea     V3BUF+0x400,%a2
        bsr.w   v3_manifest
        moveq   #0,%d4                  | the Kit
vf_rec: lea     V3BUF,%a0
        movel   #V3_REC,%d0
        lea     F_READ,%a1
        bsr.w   fio
        subql   #1,%d0
        bne.w   vf_close
        lea     V3BUF,%a2
        movel   %a2@,%d0                | 'OTK3KITS'
        cmpil   #0x4f544b33,%d0
        bne.w   vf_next
        movel   %a2@(4),%d0
        cmpil   #0x4b495453,%d0
        bne.w   vf_next
        moveq   #0,%d0
        movew   %a2@(24),%d0
        cmpl    %d4,%d0
        bne.w   vf_next
        moveal  %a2,%a0
        movel   #0x19fc,%d0
        bsr.w   crc32
        cmpl    %a2@(0x19fc),%d0
        bne.w   vf_next
        movel   %d4,%d0                 | newer than what is taken?
        lsrl    #3,%d0
        lea     V3HAVE,%a0
        moveb   %a0@(0,%d0:l),%d1
        movel   %d4,%d0
        andil   #7,%d0
        btst    %d0,%d1
        beq.s   1f
        lea     V3GEN,%a0
        movel   %d4,%d0
        lsll    #2,%d0
        movel   %a2@(20),%d1
        cmpl    %a0@(0,%d0:l),%d1
        bls.w   vf_next
1:      lea     V3GEN,%a0
        movel   %d4,%d0
        lsll    #2,%d0
        movel   %a2@(20),%d1
        movel   %d1,%a0@(0,%d0:l)
        movel   %d4,%d0
        lsrl    #3,%d0
        lea     V3HAVE,%a0
        movel   %d4,%d1
        andil   #7,%d1
        bset    %d1,%a0@(0,%d0:l)
        movel   %d4,%d0
        bsr.w   kit_at
        moveal  %a0,%a3
        btst    #0,%a2@(9)
        bne.s   2f
        clrl    %a3@                    | an empty Kit
        clrl    %a3@(4)
        movel   %d4,%d0
        bsr.w   clr_valid
        bra.s   vf_next
2:      movel   %a2@(0x20),%a3@
        movel   %a2@(0x24),%a3@(4)
        clrb    %a3@(7)
        pea     PARTSZ
        pea     %a2@(0x28)
        pea     %a3@(R_PAY)
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %d4,%d0
        bsr.w   set_valid
vf_next:
        addql   #1,%d4
        cmpil   #NKITS,%d4
        bne.w   vf_rec
vf_close:
        bsr.w   fclose
vf_out: rts

| v3_manifest: a2 = a manifest block; the newest valid one gives ASSIGN.
v3_manifest:
        movel   %a2@,%d0                | 'OTK3ROOT' or 'OTK3LINK'
        cmpil   #0x4f544b33,%d0
        bne.w   9f
        moveal  %a2,%a0
        movel   #0x1fc,%d0
        bsr.w   crc32
        cmpl    %a2@(0x1fc),%d0
        bne.w   9f
        tstl    V3MHAVE
        beq.s   1f
        movel   %a2@(20),%d0
        cmpl    V3MGEN,%d0
        bls.w   9f
1:      movel   %a2@(20),%d0
        movel   %d0,V3MGEN
        moveq   #1,%d0
        movel   %d0,V3MHAVE
        lea     V3K256,%a3              | this manifest's patterns on her Kit 256
        moveq   #7,%d0
5:      clrl    %a3@+
        subql   #1,%d0
        bpl.s   5b
        KLEA    O_ASSIGN,%a0
        moveal  %a2,%a1
        addal   #0x120,%a1              | the valid bits
        moveq   #0,%d2
2:      movel   %d2,%d0
        lsrl    #3,%d0
        moveb   %a1@(0,%d0:l),%d1
        movel   %d2,%d0
        andil   #7,%d0
        btst    %d0,%d1
        bne.s   3f
        moveq   #-1,%d1
        bra.s   4f
3:      moveq   #0,%d1
        moveb   %a2@(0x20,%d2:l),%d1
        cmpil   #0xff,%d1
        bne.s   4f
        movel   %d2,%d0                 | her Kit 256: noted, "no Kit" here
        lsrl    #3,%d0
        lea     V3K256,%a3
        addal   %d0,%a3
        movel   %d2,%d0
        andil   #7,%d0
        bset    %d0,%a3@
        moveq   #-1,%d1
4:      moveb   %d1,%a0@(0,%d2:l)
        addql   #1,%d2
        cmpil   #NKITS,%d2
        bne.s   2b
9:      rts

| infer_resid: each slot's working Part against every Kit: an equal one
| is the Kit the slot holds; a slot equal to none is saved into the next
| empty Kit (its stock name), so no Part is lost and every slot is known.
infer_resid:
        lea     %sp@(-44),%sp
        movem.l %d2-%d7/%a2-%a6,%sp@
        moveq   #0,%d6                  | the slot, 0..63
1:      movel   %d6,%d4
        lsrl    #2,%d4                  | d4 = bank
        movel   %d6,%d7
        andil   #3,%d7                  | d7 = part
        movel   %d4,%d0
        bsr.w   bank_at
        movel   #PARTSZ,%d0
        mulu.l  %d7,%d0
        addal   %d0,%a0
        moveal  %a0,%a5                 | a5 = the bank + part offset
        movel   %a0,%a2
        addal   #WORKOFF,%a2            | a2 = the working Part
        moveq   #0,%d5                  | the Kit
2:      movel   %d5,%d0
        bsr.w   is_valid
        tstl    %d0
        beq.s   4f
        movel   %d5,%d0
        bsr.w   kit_at
        lea     %a0@(R_PAY),%a3
        movel   %a2,%sp@-
        moveal  %a2,%a0
        moveal  %a3,%a2
        bsr.w   part_eq
        moveal  %sp@+,%a2
        tstl    %d0
        bne.s   6f                      | equal: d5 is the slot's Kit
4:      addql   #1,%d5
        cmpil   #NUSE,%d5
        bne.s   2b
        moveq   #-1,%d0                 | none: the next empty Kit
        bsr.w   next_free
        movel   %d0,%d5
        bmi.s   7f
        bsr.w   kit_at
        moveal  %a0,%a3
        pea     PARTSZ
        movel   %a2,%sp@-
        pea     %a3@(R_PAY)
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %d4,%d0
        bsr.w   bank_at
        movel   %d7,%d0
        mulu.w  #7,%d0
        addal   #PNAMES,%a0
        addal   %d0,%a0
        moveal  %a0,%a1
        moveal  %a3,%a0
        bsr.w   name6
        clrb    %a3@(6)
        clrb    %a3@(7)
        movel   %d5,%d0
        bsr.w   set_valid
6:      KLEA    O_RESID,%a0
        moveb   %d5,%a0@(0,%d6:l)
7:      addql   #1,%d6
        moveq   #64,%d0
        cmpl    %d6,%d0
        bne.w   1b
        movem.l %sp@,%d2-%d7/%a2-%a6
        lea     %sp@(44),%sp
        rts

| ============================================================ CS1 ==========
| cs1_save: RESID and ASSIGN into CS1, the magic written last. The sum
| starts from the project's id (proj_id), so a copy another project left in
| CS1 (Kits removed, another project loaded, Kits installed again) fails it.
| CS1 always names Kits as the card's files number them: after a move or a
| duplicate that is not on the card yet (MOVED), through CARD, so a power-off
| before the write leaves every pattern on its Kit. The sum holds that
| order's number (CORDER) too: a power-off between the file and this copy
| fails it, and the file's own tables are used.
cs1_save:
        lea     %sp@(-12),%sp
        movem.l %d0-%d1/%a0,%sp@
        addql   #1,KMOD                 | the tables changed: a file being written is behind
        clrl    KCS1A
        tstl    MOVED
        bne.s   3f
        KLEA    O_RESID,%a0
        lea     KCS1A+4,%a1
        moveq   #15,%d1
1:      movel   %a0@+,%a1@+
        subql   #1,%d1
        bpl.s   1b
        KLEA    O_ASSIGN,%a0
        lea     KCS1B,%a1
        moveq   #63,%d1
2:      movel   %a0@+,%a1@+
        subql   #1,%d1
        bpl.s   2b
        bra.s   4f
3:      movel   %a2,%sp@-
        lea     CARD,%a2
        KLEA    O_RESID,%a0
        lea     KCS1A+4,%a1
        moveq   #64,%d1
        bsr.s   cs1_card
        KLEA    O_ASSIGN,%a0
        lea     KCS1B,%a1
        movel   #256,%d1
        bsr.s   cs1_card
        movel   %sp@+,%a2
4:      bsr.s   cs1_sum
        movel   %d0,KCS1A+68
        movel   #CS1MAGIC,%d0
        movel   %d0,KCS1A
        movem.l %sp@,%d0-%d1/%a0
        lea     %sp@(12),%sp
        rts
| cs1_card: a0 -> a1, d1 bytes through CARD (a2). Clobbers d0.
cs1_card:
        moveq   #0,%d0
        moveb   %a0@+,%d0
        moveb   %a2@(0,%d0:l),%a1@+
        subql   #1,%d1
        bne.s   cs1_card
        rts
cs1_sum:
        movel   KPROJ,%d0
        addl    CORDER,%d0
        lea     KCS1A+4,%a0
        moveq   #15,%d1
1:      addl    %a0@+,%d0
        subql   #1,%d1
        bpl.s   1b
        lea     KCS1B,%a0
        moveq   #63,%d1
2:      addl    %a0@+,%d0
        subql   #1,%d1
        bpl.s   2b
        rts
| cs1_load: the CS1 copy, when whole, over RESID and ASSIGN.
cs1_load:
        movel   KCS1A,%d0
        cmpil   #CS1MAGIC,%d0
        bne.s   9f
        bsr.s   cs1_sum
        cmpl    KCS1A+68,%d0
        bne.s   9f
        lea     KCS1A+4,%a0
        KLEA    O_RESID,%a1
        moveq   #15,%d1
1:      movel   %a0@+,%a1@+
        subql   #1,%d1
        bpl.s   1b
        lea     KCS1B,%a0
        KLEA    O_ASSIGN,%a1
        moveq   #63,%d1
2:      movel   %a0@+,%a1@+
        subql   #1,%d1
        bpl.s   2b
        moveq   #1,%d0
        movel   %d0,KDIRTY
9:      rts

| ============================================================ helpers ======

| name6: a1 = a name -> a0: the stock Part name field, seven bytes: at
| most six characters, the rest NUL.
name6:  moveq   #7,%d1
1:      moveb   %a1@+,%d0
        moveb   %d0,%a0@+
        beq.s   3f
        subql   #1,%d1
        cmpil   #1,%d1
        bne.s   1b
2:      clrb    %a0@+
        subql   #1,%d1
        bne.s   2b
        rts
3:      subql   #1,%d1
        bne.s   2b
        rts

| kinit: the CRC table once.
kinit:  bsr.w   ed_clear
        tstl    CRCREADY
        bne.s   9f
        lea     CRCTAB,%a0
        moveq   #0,%d0
1:      movel   %d0,%d1
        moveq   #7,%d2
2:      lsrl    #1,%d1
        bcc.s   3f
        eoril   #0xedb88320,%d1
3:      subql   #1,%d2
        bpl.s   2b
        movel   %d1,%a0@+
        addql   #1,%d0
        cmpil   #256,%d0
        bne.s   1b
        moveq   #1,%d0
        movel   %d0,CRCREADY
9:      rts

| crc32: a0 = data, d0 = length -> d0 = the CRC-32 (zlib's). Keeps d2-d7/a2-a6.
crc32:  movel   %d2,%sp@-
        movel   %a2,%sp@-
        movel   %d0,%d2
        moveq   #-1,%d0
        bra.s   0f
| crc_more: as crc32, going on from the CRC in d1 (0 for the first piece).
crc_more:
        movel   %d2,%sp@-
        movel   %a2,%sp@-
        movel   %d0,%d2
        movel   %d1,%d0
        notl    %d0
0:      lea     CRCTAB,%a2
        tstl    %d2
        beq.s   2f
1:      moveq   #0,%d1
        moveb   %a0@+,%d1
        eorl    %d0,%d1
        andil   #0xff,%d1
        lsrl    #8,%d0
        movel   %a2@(0,%d1:l:4),%d1
        eorl    %d1,%d0
        subql   #1,%d2
        bne.s   1b
2:      notl    %d0
        movel   %sp@+,%a2
        movel   %sp@+,%d2
        rts

| bank_at: d0 = bank -> a0 = its RAM (d0, d1 clobbered)
bank_at:
        movel   #BSTRIDE,%d1
        mulu.l  %d1,%d0
        addil   #BLOB,%d0
        moveal  %d0,%a0
        rts
| saved_at: d0 = part of the current bank -> a0 = its saved Part
saved_at:
        movel   #PARTSZ,%d1
        mulu.l  %d1,%d0
        addil   #SAVEDOFF,%d0
        addl    0x46c82456,%d0
        moveal  %d0,%a0
        rts
| pbyte_at: d0 = bank, d1 = pattern -> a0 = the pattern's Part byte
pbyte_at:
        movel   %d2,%sp@-
        movel   #BSTRIDE,%d2
        mulu.l  %d2,%d0
        movel   #PSTRIDE,%d2
        mulu.l  %d1,%d2
        addl    %d2,%d0
        addil   #BLOB+PBYTE,%d0
        moveal  %d0,%a0
        movel   %sp@+,%d2
        rts
| kit_at: d0 = Kit -> a0 = its record
kit_at: movel   #REC,%d1
        mulu.l  %d1,%d0
        addil   #O_LIB,%d0
        addl    KBASE,%d0
        moveal  %d0,%a0
        rts
| rescue_k256: record 255 is no Kit (ASSIGN and RESID use 0xff for none),
| but a Part can be there: Em's Kit 256, or a save before NUSE (the SAVE
| KIT cursor opened on it for a slot with no Kit). It moves to the next
| empty Kit; the patterns V3K256 names (the import's) are assigned to it.
| -> d0 = 1 when a Part moved.
rescue_k256:
        lea     %sp@(-12),%sp
        movem.l %d2-%d3/%a2,%sp@
        moveq   #0,%d3
        KLEA    O_VALID+31,%a0
        btst    #7,%a0@
        beq.s   9f
        moveq   #-1,%d0
        bsr.w   next_free
        movel   %d0,%d2
        bmi.s   9f                      | no empty Kit: it stays where it is
        bsr.w   kit_at
        moveal  %a0,%a2
        movel   #NUSE,%d0
        bsr.w   kit_at
        pea     REC
        movel   %a0,%sp@-
        movel   %a2,%sp@-
        jsr     MEMCPY
        lea     %sp@(12),%sp
        movel   %d2,%d0
        bsr.w   set_valid
        KLEA    O_VALID+31,%a0
        bclr    #7,%a0@
        KLEA    O_ASSIGN,%a0
        lea     V3K256,%a1
        movel   #255,%d1
1:      movel   %d1,%d0
        lsrl    #3,%d0
        moveb   %a1@(0,%d0:l),%d0
        movel   %d1,%d3
        andil   #7,%d3
        btst    %d3,%d0
        beq.s   2f
        moveb   %d2,%a0@(0,%d1:l)
2:      subql   #1,%d1
        bpl.s   1b
        moveq   #1,%d3
9:      lea     V3K256,%a0              | used once
        moveq   #7,%d0
3:      clrl    %a0@+
        subql   #1,%d0
        bpl.s   3b
        movel   %d3,%d0
        movem.l %sp@,%d2-%d3/%a2
        lea     %sp@(12),%sp
        rts
| is_valid: d0 = Kit -> d0 = 1 when it holds a Part
is_valid:
        cmpil   #NUSE,%d0
        bcc.s   1f
        movel   %d0,%d1
        lsrl    #3,%d1
        KLEA    O_VALID,%a0
        moveb   %a0@(0,%d1:l),%d1
        andil   #7,%d0
        btst    %d0,%d1
        sne     %d0
        extb.l  %d0
        negl    %d0
        rts
1:      moveq   #0,%d0
        rts
set_valid:
        bsr.w   mark_kit
        movel   %d0,%sp@-               | a written Kit: its pooled edits are stale
        bsr.w   ed_drop
        movel   %sp@+,%d0
        movel   %d0,%d1
        lsrl    #3,%d1
        KLEA    O_VALID,%a0
        andil   #7,%d0
        bset    %d0,%a0@(0,%d1:l)
        rts
clr_valid:
        bsr.w   mark_kit
        movel   %d0,%sp@-
        bsr.w   ed_drop
        movel   %sp@+,%d0
        movel   %d0,%d1
        lsrl    #3,%d1
        KLEA    O_VALID,%a0
        andil   #7,%d0
        bclr    %d0,%a0@(0,%d1:l)
        rts

| proj_id: KPROJ = FNV-1a of the project directory's path (as MIDI Scenes
| tags its battery-RAM copy). A project-file or engine task. Keeps
| d2-d7/a2-a6.
proj_id:
        movel   %d2,%sp@-
        clrl    %sp@-
        clrl    %sp@-
        jsr     PROJDIR
        addql   #8,%sp
        moveal  %d0,%a0
        tstl    %d0
        beq.s   9f
        movel   #0x811c9dc5,%d0
        movel   #0x01000193,%d2
1:      moveq   #0,%d1
        moveb   %a0@+,%d1
        beq.s   9f
        eorl    %d1,%d0
        mulu.l  %d2,%d0
        bra.s   1b
9:      movel   %d0,KPROJ
        movel   %sp@+,%d2
        rts

| ==================================================== the base's hooks ====
| runtime.json; sdk/machines/octatrack/HOOKS.md. Every handler runs in the
| task stock loads and saves projects in, the engine task with the card free
| (ev_modules_ready), or the task of a Part Save or Clear (ev_part_saved,
| ev_part_clear): the file calls are made only from the first two, as
| octabam's STORE made them at the same sites. C convention: the arguments
| on the stack, d2-d7/a2-a6 kept, the result in d0 (0).

| hook_call: a1 = the handler, d0 and d1 its arguments. Nothing runs until
| the base has lent the pages (KBASE): Kits is inactive and stock alone.
hook_call:
        tstl    KBASE
        beq.s   1f
hook_any:
        lea     %sp@(-44),%sp
        movem.l %d2-%d7/%a2-%a6,%sp@
        jsr     %a1@
        movem.l %sp@,%d2-%d7/%a2-%a6
        lea     %sp@(44),%sp
1:      moveq   #0,%d0
        rts

kits_ev_banks_load:                     | a project load reads every bank
        lea     kits_st_loadall_pre,%a1
        bra.s   hook_call
kits_ev_banks_loaded:
        lea     kits_st_loadall_post,%a1
        bra.s   hook_call
kits_ev_bank_load:                      | (mask, caller)
        movel   %sp@(4),%d1
        movel   %sp@(8),%d0
        lea     kits_st_loadmask_pre,%a1
        bra.s   hook_call
kits_ev_bank_loaded:
        lea     kits_st_loadmask_post,%a1
        bra.s   hook_call
kits_ev_project_new:
        lea     kits_st_newproj,%a1
        bra.s   hook_call
kits_ev_bank_written:
        lea     kits_st_bankw_post,%a1
        bra.s   hook_call
kits_ev_project_store:
        lea     kits_st_pstore_pre,%a1
        bra.s   hook_call
kits_ev_project_stored:
        lea     kits_st_pstore_post,%a1
        bra.s   hook_call
kits_ev_project_reloaded:
        lea     kits_st_preload_post,%a1
        bra.s   hook_call
kits_ev_part_saved:                     | (part)
        movel   %sp@(4),%d0
        lea     kits_st_partsaved,%a1
        bra.s   hook_call
kits_ev_part_clear:                     | (part)
        movel   %sp@(4),%d0
        lea     kits_st_partclear,%a1
        bra.s   hook_call
kits_ev_modules_ready:
        lea     kits_ready,%a1
        bra.s   hook_any

| kits_ready: the base installed Kits (the restore at a power-up, or a set
| over USB) or changed the set beside it. Modules install after stock has
| loaded the project, so no load event reached this one: the first time the
| pages are lent, the loaded project's Kits are read as octabam's power-up
| load read them (kits.work, else the import or the migration, then CS1's
| RESID and ASSIGN when they are this project's). Once per install; while
| the base lends no pages (at 0) nothing happens and stock runs alone.
kits_ready:
        tstl    KBASE
        bne.s   9f
        movel   kits_pages+4,%d0        | at: written by the base before this event
        bne.s   1f
        moveq   #1,%d0
        movel   %d0,NO_PAGES
        rts
1:      clrl    NO_PAGES                | a later set change can grant the loan
        movel   %d0,KBASE
        addil   #IMG_LEN,%d0
        movel   %d0,EDBASE
        bsr.w   kits_st_loadall_pre     | kinit, READY 0, read_project
        moveq   #1,%d0                  | as at a power-up: CS1's RESID and ASSIGN win
        bsr.w   post_load
        clrl    JUSTLOADED              | no LOAD PROJECT's follow-up bank load comes after an install
9:      rts

| ============================================================ data =========
FMT_WORK:  .asciz  "%s/kits.work"
FMT_STRD:  .asciz  "%s/kits.strd"
FMT_EWORK: .asciz  "%s/kitsedit.work"
FMT_ESTRD: .asciz  "%s/kitsedit.strd"
FMT_LOG1:  .asciz  "%s/kitslog1.work"
FMT_LOG2:  .asciz  "%s/kitslog2.work"
FMT_V3A:   .asciz  "%s/kits3a.work"
FMT_V3B:   .asciz  "%s/kits3b.work"
MODE_R:    .asciz  "r"
MODE_W:    .asciz  "w"
F_ROW:     .asciz  "%03d %s%s"
F_EMPTY:   .asciz  "%03d ---"
F_STATUS:  .asciz  "%03d %.7s"
T_SPACE:   .asciz  ""
T_STAR:    .asciz  " *"
T_UNDO:    .asciz  "UNDO KIT"
T_LOADED:  .asciz  "KIT LOADED"
T_KRELOAD: .asciz  "KIT RELOADED"
T_SAVED:   .asciz  "KIT SAVED"
T_SAVEKIT: .asciz  "SAVE KIT"
T_EMPTY:   .asciz  "EMPTY KIT"
T_NOUNDO:  .asciz  "NO UNDO KIT"
T_KITNAME: .asciz  "KIT NAME"
DEFNAME:   .asciz  "NEW KIT"
T_COPIED:  .asciz  "KIT COPIED"
T_PASTED:  .asciz  "KIT PASTED"
T_CLEARED: .asciz  "KIT CLEARED"
T_UNDONE:  .asciz  "UNDO"
T_NOCOPY:  .asciz  "COPY A KIT FIRST"
T_CLONED:  .asciz  "KIT COPIED TO NEXT"
T_NOFREE:  .asciz  "NO EMPTY KIT"
T_NOPTN:   .asciz  "NO EMPTY PATTERN"
T_PCOPIED: .asciz  "PATTERN+KIT COPIED"
T_PCOPY:   .asciz  "PATTERN COPIED"
T_PPASTE:  .asciz  "PATTERN PASTED"
T_PCLEAR:  .asciz  "PATTERN CLEARED"
T_NOPCOPY: .asciz  "COPY A PATTERN FIRST"
T_KWAIT:   .asciz  "KITS WAITING"
T_KLOAD:   .asciz  "KITS LOADING"
T_KMEM:    .asciz  "KITS NO RAM"
T_KBAD:    .asciz  "KITS FILE ERROR"
T_NOTSAVED: .asciz "KITS NOT SAVED"
        .balign 2
T_KEPT:    .asciz  "KEPT UNTIL POWER OFF"
T_KITS:    .asciz  "KITS"
T_RELKIT:  .asciz  "RELOAD KIT"
T_RENKIT:  .asciz  "RENAME KIT"
T_RENAMED: .asciz  "KIT RENAMED"
T_NOKIT:   .asciz  "NO KIT ON PATTERN"
T_SAVENEW: .asciz  "SAVE AS NEW"
T_DUPKIT:  .asciz  "DUPLICATE KIT"
T_DUPED:   .asciz  "KIT DUPLICATED"

| State: .data, as the package loads it at every install.
        .section .data
        .align  4
| ot_sample_memory (hook 52, include/modwerk_events.h): abi 1, the pages,
| at (the base writes the pages' address here), two reserved longs.
| ot_part_menu (hook 53, include/modwerk_events.h): abi 2, the parent row,
| five or six actions (kits_pm_ask), their rows, choose, the icon, ask.
kits_part_menu:
        .long   2, T_KITS, 5, kits_pm_rows, kits_pm_choose, kits_pm_icon, kits_pm_ask
kits_pm_rows:
        .long   T_SAVEKIT, T_SAVENEW, T_DUPKIT, T_RELKIT, T_RENKIT, T_UNDO
| A chest of drawers, drawn for Kits: 9 rows, bit 18 the leftmost of 19.
kits_pm_icon:
        .long   0x00000, 0x07ff0, 0x04010, 0x04710, 0x07ff0, 0x04010, 0x04710, 0x07ff0, 0x00000
kits_pages:
        .word   1, PAGES
        .long   0
        .long   0, 0
KBASE:     .long   0               | the library image: at, once kits_ready took it; 0 = inactive
EDBASE:    .long   0               | the edit pool's records: KBASE + IMG_LEN
KPROJ:     .long   0               | proj_id: the project directory's FNV-1a, in the CS1 sum
KMAGIC:    .long   0               | MAGIC once a project's Kits are known
KSTATE:                            | the counters, read by the gate in this order
READY:     .long   0               | Kits known for the loaded project
KDIRTY:    .long   0               | kits.work behind the image
NOWRITE:   .long   0               | kits.work refused: never overwritten
PENDING:   .long   0               | 2 migrate, 3 import, at the post step
CNT_ISR:   .long   0               | requests in interrupt context
CNT_NOSLOT: .long  0               | requests with no free slot
CNT_INVALID: .long 0               | assignments naming an empty Kit
CNT_IOERR: .long   0               | kits.work writes that failed
CNT_BADFILE: .long 0               | kits.work files refused
CNT_STAGED: .long  0               | Kits copied into a slot
CNT_REPOINT: .long 0               | Part bytes repointed
STAMP:     .long   0
CLEARING:  .long   0
CRCREADY:  .long   0
LM_MODE:   .long   0
JUSTLOADED: .long  0               | a LOAD PROJECT's banks are what RESID says
LI_SAVEDONLY: .long 0
MSEL:      .long   0
MOWN:      .long   0               | 1: a Kit list was opened
KCLIP:     .long   -1              | the Kit FUNC+REC copied in a list (its index)
KCLIP_SET: .long   0               | 1: KCLIPREC holds a snapshot
KUNDO_OP:  .long   0               | 1 paste, 2 clear: what KUNDOREC undoes
KUNDO_K:   .long   0
KUNDO_VALID: .long 0
ACLIP:     .long   0               | the copied pattern's Kit
ACLIP_SET: .long   0
AUNDO:     .long   0               | the paste target's Kit before the paste
AUNDO_SET: .long   0
AUNDO_PTN: .long   0
AUNDO_BANK: .long  0
LASTPASTE: .long   -1              | bank*16 + pattern of the last pattern paste
FRIGHT_BUSY: .long 0
PTGT:      .long   -1              | PTN+FUNC+TRIG's target pattern
PUNDO_OP:  .long   0
PUNDO_T:   .long   -1              | bank * 16 + pattern
PUNDO_SUM: .long   0               | CRC-32 of stock's undo buffer after the snapshot
SAVEK:     .long   0
EDIRTY:    .long   0               | kitsedit.work behind the pool
CUEDOWN:   .long   0               | CUE held, as module_key saw it
KTAKEN:    .long   0               | bit 0 LEFT, 1 RIGHT: presses taken, so their releases are too
V3MGEN:    .long   0
V3MHAVE:   .long   0
NO_PAGES:  .long   0               | ev_modules_ready ran without a loan
IOERR:     .long   0               | the first card error of this write, 0 none
SHOWERR:   .long   0               | a failed write's error, not shown yet
ERRLINES:  .long   0, T_SPACE, T_KEPT
SHOWBAD:   .long   0               | kits.strd refused by RELOAD PROJECT, 0 none, else quiet ticks since
SHOW_REASON: .long 0               | PART opened stock after a refusal
LDIRTY:    .long   0               | a changed record or pool entry is not on the card
LPOSTED:   .long   0               | Kits' card job is in the queue
LWAIT:     .long   0               | quiet UI ticks since
KMOD:      .long   0               | counts every change to a record, the order or the pool
MOVING:    .long   0               | kit_shift or kit_swap is at work
SEQ:       .long   0               | the last number given to a kits.work, a log or an order
LOGSLOT:   .long   1               | the log file written or read last
WPROJ:     .long   0               | the project whose kits.work is this library's base; 0 none
CORDER:    .long   0               | H_ORDER as the card has it
MOVED:     .long   0               | the order differs from the card's: CARD is meant
CNT_LOG:   .long   0               | logs written
LCRC:      .long   0
kits_job:  .byte   15, 0, 0, 0     | stock's job 15 with no arrangement and no callback
        .space  28
NAMEBUF:   .space  9
        .align  4

| The library image (IMG_LEN) and the edit pool's records (ED_LEN) are not
| here: they are the pages the base lends (KBASE, EDBASE).
        .section .bss
        .align  4
LRU:    .space  64*4
DEFPART: .space PARTSZ                  | the default Part, slot_equal's reference
        .align  4
CRCTAB: .space  256*4
LBTAB:  .space  LROWS*4
CBTAB:  .space  LROWS*4
KUNDOREC: .space REC
KCLIPREC: .space REC
EDK:    .space  NEDIT                   | the edit pool: Kit + 1 per entry, 0 free (records at EDBASE)
        .align  4
LBUF:   .space  NKITS*16
REFD:   .space  32
KMAP:   .space  256                     | a move's Kit map: old -> new (map_apply)
REFRESH: .space 64
V3GEN:  .space  NKITS*4
V3HAVE: .space  32
V3K256: .space  32                      | patterns her manifest gives Kit 256
CARD:   .space  256                     | a Kit -> its number on the card
CARD2:  .space  256
UNDOK:  .space  256                     | per pattern: the Kit before its last load, 0xff none (undo_none)
LBITS:  .space  40                      | records changed since kits.work: 256 Kits, 64 pool entries
JHDR:   .space  JHDR_LEN
JTAB:   .space  JTAB_LEN
FOBJ:   .space  24
EDHDR:  .space  EHDR_LEN                | kitsedit.work's header
PATH:   .space  260
PSRC:   .space  260
        .align  4
IOB:    .space  IOB_LEN
V3BUF:  .space  V3_REC
