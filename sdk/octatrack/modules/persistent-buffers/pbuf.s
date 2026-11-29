| PERSISTENT BUFFERS -- project-folder recorder buffers (REC1.wav..REC8.wav).
| Ported from sambanks/octabam (ilia-murzinov); Modwerk uses pbuf_path in hooks.s.

        .text
        .globl  pbf_st_pstore_pre, pbf_st_loadall_post, pbf_st_loadmask_post
        .globl  pbf_st_preload_post, pbf_st_answer
        .globl  pbf_on_banks_loaded, pbf_on_bank_loaded, pbf_on_project_reloaded
        .globl  pbuf_path

        .set    PROJDIR,    0x40025230

        .set    F_OPEN,     0x40016864
        .set    F_CLOSE,    0x4001677c
        .set    FLEX_LOAD,  0x40096548
        .set    POST_LOAD,  0x40099148
        .set    REARM,      0x40093468
        .set    REFRESH,    0x4009da20
        .set    SPRINTF,    0x40013a08
        .set    WAV_WRITE,  0x40020f04
        .set    MODE_R,     0x400b3289
        .set    MODE_W,     0x400b328b
        .set    SETTINGS,   0x100b14f0
        .set    SET_STRIDE, 0x448
        .set    CTL_BASE,   0x46c922c4
        .set    CTL_STRIDE, 44
        .set    CTL_LEN,    16
        .set    CTL_NAME,   24
        .set    WAV_GUARD,  0x46105408
        .set    FS_MKDIR,   0x46c8240a
        .set    MIN_FRAMES, 64
        .set    MAX_FRAMES, 5292000
        .set    IOB_LEN,    0x10000

pbf_st_answer:
        rts

| Modwerk runtime subscribers (ev_*): raised hooks expect d0 = 0.
pbf_on_banks_loaded:
        jsr     pbf_st_loadall_post
        clrl    %d0
        rts
pbf_on_bank_loaded:
        jsr     pbf_st_loadmask_post
        clrl    %d0
        rts
pbf_on_project_reloaded:
        jsr     pbf_st_preload_post
        clrl    %d0
        rts

pbuf_path:
        movel   %a2,%sp@-
        movel   %a3,%sp@-
        moveal  %a0,%a2
        moveal  %a1,%a3
        movel   %d0,%sp@-
        clrl    %sp@-
        clrl    %sp@-
        jsr     PROJDIR
        addql   #8,%sp
        movel   %d0,%sp@-
        movel   %a2,%sp@-
        movel   %a3,%sp@-
        jsr     SPRINTF
        lea     %sp@(16),%sp
        movel   %sp@+,%a3
        movel   %sp@+,%a2
        rts

pbf_st_pstore_pre:
        lea     %sp@(-40),%sp
        movem.l %d2-%d7/%a2-%a5,%sp@
        clrl    IDX
        clrl    MADE_DIR
sv_loop:
        movel   #128,%d3
        addl    IDX,%d3
        movel   %d3,SLOT
        bsr.w   slot_ctl
        movel   %a3@(CTL_LEN),%d5
        cmpl    #MIN_FRAMES,%d5
        bls.w   sv_next
        cmpl    #MAX_FRAMES,%d5
        bhi.w   sv_next
        movel   %d5,FRAMES
        tstl    MADE_DIR
        bne.s   sv_have_dir
        moveq   #0,%d0
        lea     FMT_DIR,%a0
        lea     PATH,%a1
        jsr     pbuf_path
        moveal  FS_MKDIR,%a0
        pea     PATH
        jsr     %a0@
        addql   #4,%sp
        moveq   #1,%d0
        movel   %d0,MADE_DIR
sv_have_dir:
        moveq   #1,%d0
        addl    IDX,%d0
        lea     FMT_ABS,%a0
        lea     PATH,%a1
        jsr     pbuf_path
        moveq   #1,%d0
        movel   %d0,WAV_GUARD
        pea     IOB_LEN
        pea     IOB
        pea     MODE_W:l
        pea     PATH
        pea     FO
        jsr     F_OPEN
        lea     %sp@(20),%sp
        tstl    %d0
        bmi.w   sv_next
        movel   SLOT,%sp@-
        movel   FRAMES,%sp@-
        clrl    %sp@-
        pea     FO
        jsr     WAV_WRITE
        lea     %sp@(16),%sp
        pea     FO
        jsr     F_CLOSE
        addql   #4,%sp
        bsr.w   bind_path
sv_next:
        addql   #1,IDX
        moveq   #7,%d0
        cmpl    IDX,%d0
        bcc.w   sv_loop
        pea     -1
        jsr     REARM
        addql   #4,%sp
        pea     -1
        jsr     REFRESH
        addql   #4,%sp
        movem.l %sp@,%d2-%d7/%a2-%a5
        lea     %sp@(40),%sp
        rts

pbf_st_loadall_post:
pbf_st_loadmask_post:
pbf_st_preload_post:
        lea     %sp@(-40),%sp
        movem.l %d2-%d7/%a2-%a5,%sp@
        clrl    IDX
ld_loop:
        moveq   #1,%d0
        addl    IDX,%d0
        lea     FMT_ABS,%a0
        lea     PATH,%a1
        jsr     pbuf_path
        pea     IOB_LEN
        pea     IOB
        pea     MODE_R:l
        pea     PATH
        pea     FO
        jsr     F_OPEN
        lea     %sp@(20),%sp
        tstl    %d0
        bmi.w   ld_next
        pea     FO
        jsr     F_CLOSE
        addql   #4,%sp
        movel   #128,%d3
        addl    IDX,%d3
        movel   %d3,SLOT
        bsr.w   load_slot
ld_next:
        addql   #1,IDX
        moveq   #7,%d0
        cmpl    IDX,%d0
        bcc.w   ld_loop
        pea     -1
        jsr     REARM
        addql   #4,%sp
        pea     -1
        jsr     REFRESH
        addql   #4,%sp
        movem.l %sp@,%d2-%d7/%a2-%a5
        lea     %sp@(40),%sp
        rts

bind_path:
        bsr.w   set_path
        bsr.w   set_ctl_name
        bsr.w   flex_post
        rts

load_slot:
        bsr.w   set_path
        clrl    %sp@-
        movel   SLOT,%sp@-
        jsr     FLEX_LOAD
        addql   #8,%sp
        bsr.w   flex_post
        rts

set_path:
        movel   SLOT,%d3
        bsr.w   slot_settings
        moveq   #1,%d0
        addl    IDX,%d0
        lea     FMT_REL,%a0
        moveal  %a2,%a1
        movel   %d0,%sp@-
        movel   %a0,%sp@-
        movel   %a1,%sp@-
        jsr     SPRINTF
        lea     %sp@(12),%sp
        rts

set_ctl_name:
        movel   SLOT,%d3
        bsr.w   slot_ctl
        moveq   #1,%d0
        addl    IDX,%d0
        lea     FMT_NAME,%a0
        lea     %a3@(CTL_NAME),%a1
        movel   %d0,%sp@-
        movel   %a0,%sp@-
        movel   %a1,%sp@-
        jsr     SPRINTF
        lea     %sp@(12),%sp
        rts

flex_post:
        movel   SLOT,%sp@-
        pea     1
        jsr     POST_LOAD
        addql   #8,%sp
        rts

slot_settings:
        movel   %d3,%d0
        movel   #SET_STRIDE,%d1
        mulsl   %d1,%d0
        addil   #SETTINGS,%d0
        moveal  %d0,%a2
        rts

slot_ctl:
        movel   %d3,%d0
        movel   #CTL_STRIDE,%d1
        mulsl   %d1,%d0
        addil   #CTL_BASE,%d0
        moveal  %d0,%a3
        rts

        .data
        .align  4
FMT_DIR:  .asciz  "%s/BUFFERS"
FMT_ABS:  .asciz  "%s/BUFFERS/REC%d.wav"
FMT_REL:  .asciz  "BUFFERS/REC%d.wav"
FMT_NAME: .asciz  "REC%d"
        .align  4

        .section .bss
        .align  4
IDX:    .space  4
MADE_DIR: .space  4
SLOT:   .space  4
FRAMES: .space  4
PATH:   .space  260
FO:     .space  32
IOB:    .space  0x10000
