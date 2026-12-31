| SPDX-License-Identifier: GPL-3.0-or-later
| A new file's name across the edge of two directory clusters (OS 1.40C).
|
| Creating a file looks for enough free rows in a row in the folder: erased
| rows, then never used ones. Stock keeps the row where the run began (a3
| erased, a2 never used) but takes the number of the cluster it is reading
| when the run is long enough (d4, or d3 for an erased run). When the run
| crossed into that cluster, the name goes to the wrong one, over the names of
| other files. SAVE PROJECT, which erases and creates each saved bank, lost up
| to 21 names in four saves.
|
| These entries note the cluster in which each run begins and use that one.
| d1 = the row, d2/d6 = rows in the run, d5 = rows needed - 1, fp@(-8) = rows
| in a cluster. One file task creates files, as stock's shared sector buffer
| already asks, so two longs of RAM do.
|
| Not covered: a run of never used rows that fills the whole last cluster and
| is still too short. That needs a name of over 195 letters on 512-byte
| clusters.
        .text
        .globl  mw_dir_free, mw_dir_found, mw_dir_unused
        .set    DIR_READ,    0x40016e28         | (cluster, &rows): reads it into stock's buffer
        .set    SCAN_FREE,   0x4001a4ee         | counts a free row, erased or never used
        .set    SCAN_COUNT,  0x4001a4f6
        .set    SCAN_NEXT,   0x4001a522
        .set    WRITE_NAME,  0x4001a5c4         | d4 = the cluster, a2 = the row, d6 = follow the chain at its edge

| 0x4001a4ee: a free row. The first of a run: note its row, and its cluster.
mw_dir_free:
        moveq   #-1,%d0
        cmpl    %a3,%d0
        bne.s   1f
        moveal  %d1,%a3
        movel   %d4,run_cluster
1:      jmp     SCAN_COUNT

| 0x4001a4fc: the run is long enough. Stock took d4.
mw_dir_found:
        moveq   #-1,%d0
        cmpl    %d3,%d0
        bne.s   1f
        movel   run_cluster,%d3
1:      jmp     SCAN_NEXT

| 0x4001a4d2: a never used row. Enough of them end the search, and the name is
| written from the buffer: read the first cluster again when it is another.
mw_dir_unused:
        moveq   #-1,%d0
        cmpl    %a2,%d0
        bne.s   1f
        moveal  %d1,%a2
        movel   %d4,unused_cluster
1:      addql   #1,%d6
        cmpl    %d6,%d5
        bcs.s   2f
        jmp     SCAN_FREE
2:      cmpl    unused_cluster,%d4
        beq.s   3f
        movel   unused_cluster,%d4
        pea     %fp@(-8)
        movel   %d4,%sp@-
        jsr     DIR_READ
        addql   #8,%sp
3:      moveq   #1,%d6                          | the rest of the run is in the chain already
        jmp     WRITE_NAME

        .section .bss
        .balign 4
run_cluster:
        .space  4
unused_cluster:
        .space  4
