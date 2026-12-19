#NO_APP
	.file	"registration.c"
	.text
	.align	2
	.type	signed_track, @function
signed_track:
	move.l %d2,-(%sp)
	move.l 8(%sp),%a0
	move.l 12(%sp),%d0
	mvz.b 34(%a0,%d0.l),%d1
	subq.l #1,%d1
	tst.l %d1
	jeq .L2
.L4:
	move.l (%sp)+,%d2
	clr.l %d0
	rts
.L2:
	mulu.w #30,%d0
	moveq #70,%d1
	lea 60(%a0,%d0.l),%a0
	mvz.b (%a0),%d0
	cmp.l %d0,%d1
	jne .L4
	mvz.b 1(%a0),%d0
	moveq #77,%d2
	cmp.l %d0,%d2
	jne .L4
	move.b 2(%a0),%d0
	mov3q.l #1,%d1
	move.l (%sp)+,%d2
	eor.l %d1,%d0
	tst.b %d0
	seq %d0
	mvs.b %d0,%d0
	neg.l %d0
	rts
	.size	signed_track, .-signed_track
	.align	2
	.type	fm_seed_amp, @function
fm_seed_amp:
	lea (-40,%sp),%sp
	movem.l #1084,(%sp)
	move.l fm_seed_part,%d4
	move.l %d4,%d3
	move.l 1187521622,%d5
	sub.l %d5,%d3
	move.l %d3,%d0
	add.l #-585088,%d0
	move.l %d4,20(%sp)
	mvz.w #6322,%d4
	move.l %d0,%d1
	move.l %d5,24(%sp)
	remu.l %d4,%d2:%d1
	tst.l %d2
	jne .L8
	cmp.l #25287,%d0
	jhi .L8
	move.l fm_seed_part,%a0
	mov3q.l #3,%d5
	move.l 1187521622,%d1
	add.l #585088,%d1
	move.l #-2147481572,%d4
	add.l #268526190,%d3
	move.l %a0,28(%sp)
	move.b 269161679,%d0
	and.l %d5,%d0
	mvz.w #6322,%d5
	muls.l %d5,%d0
	add.l %d1,%d0
	move.l %d0,36(%sp)
.L14:
	mvz.b fm_seed,%d0
	btst %d2,%d0
	jne .L26
.L11:
	addq.l #1,%d2
	add.l #72,%d4
	add.l #24,%d3
	moveq #8,%d0
	cmp.l %d2,%d0
	jne .L14
.L27:
	clr.b %d4
	move.b %d4,fm_seed
	movem.l (%sp),#1084
	lea (40,%sp),%sp
	rts
.L8:
	clr.b %d5
	move.b %d5,fm_seed
	movem.l (%sp),#1084
	lea (40,%sp),%sp
	rts
.L26:
	move.l %d2,-(%sp)
	move.l 32(%sp),-(%sp)
	jsr signed_track
	addq.l #8,%sp
	tst.l %d0
	jeq .L11
	move.l 24(%sp),%d0
	lea fm_amp,%a0
	move.l 28(%sp),%d1
	add.l #-268525902,%d1
	sub.l 20(%sp),%d0
	move.l %a0,32(%sp)
	move.l %d3,%a0
	lea fm_amp,%a1
	add.l %d0,%d1
.L12:
	move.b (%a1)+,%d0
	move.b %d0,(%a0)
	move.b %d0,(%a0,%d1.l)
	addq.l #1,%a0
	cmp.l #fm_amp+3,%a1
	jne .L12
	move.l 28(%sp),%a2
	cmp.l 36(%sp),%a2
	jne .L11
	mvz.w %d2,%d0
	move.l %d4,%a1
	lsl.l #6,%d0
	move.l %d0,%a0
	add.l #-2147480984,%a0
.L13:
	move.l 32(%sp),%a2
	addq.l #1,32(%sp)
	move.b (%a2)+,%d0
	move.l %d0,%d1
	lsl.l #8,%d1
	move.b %d0,(%a1)+
	move.w %d1,(%a0)+
	cmp.l #fm_amp+3,%a2
	jne .L13
	move.l %d2,%d0
	add.l #-67108754,%d0
	lsl.l #5,%d0
	addq.l #1,%d2
	add.l #72,%d4
	add.l #24,%d3
	move.l %d0,%a0
	moveq #8,%d0
	clr.l (%a0)
	cmp.l %d2,%d0
	jne .L14
	jra .L27
	.size	fm_seed_amp, .-fm_seed_amp
	.align	2
	.globl	fm_admit_track
	.type	fm_admit_track, @function
fm_admit_track:
	moveq #1,%d1
	move.l %d2,-(%sp)
	move.l 12(%sp),%d0
	mov3q.l #7,%d2
	move.b %d1,fm_picked
	cmp.l %d0,%d2
	jcc .L38
	mov3q.l #7,%d1
	cmp.l %d0,%d1
	scc %d0
	move.l (%sp)+,%d2
	mvs.b %d0,%d0
	neg.l %d0
	rts
.L38:
	move.l 8(%sp),%a0
	mvz.b 34(%a0,%d0.l),%d1
	subq.l #1,%d1
	tst.l %d1
	jeq .L39
.L30:
	move.l 8(%sp),%a0
	cmp.l fm_seed_part.l,%a0
	jeq .L31
	clr.b %d1
	move.b %d1,fm_seed
.L31:
	move.l 8(%sp),%d2
	move.l %d2,fm_seed_part
	move.b fm_seed,%d1
	move.w %d1,%a0
	mov3q.l #1,%d1
	lsl.l %d0,%d1
	move.l %a0,%d2
	or.l %d2,%d1
	move.l (%sp)+,%d2
	move.b %d1,fm_seed
	mov3q.l #7,%d1
	cmp.l %d0,%d1
	scc %d0
	mvs.b %d0,%d0
	neg.l %d0
	rts
.L39:
	moveq #30,%d1
	moveq #70,%d2
	muls.l %d0,%d1
	lea 60(%a0,%d1.l),%a0
	mvz.b (%a0),%d1
	cmp.l %d1,%d2
	jne .L30
	mvz.b 1(%a0),%d1
	moveq #77,%d2
	cmp.l %d1,%d2
	jne .L30
	mvz.b 2(%a0),%d1
	subq.l #1,%d1
	tst.l %d1
	jne .L30
	mov3q.l #7,%d1
	cmp.l %d0,%d1
	scc %d0
	move.l (%sp)+,%d2
	mvs.b %d0,%d0
	neg.l %d0
	rts
	.size	fm_admit_track, .-fm_admit_track
	.align	2
	.globl	fm_in_use
	.type	fm_in_use, @function
fm_in_use:
	lea (-16,%sp),%sp
	movem.l #28,(%sp)
	move.b fm_sweep,%d2
	move.l 1187521622,%d0
	move.l #635712,%d4
	move.l %d0,12(%sp)
	mvz.b %d2,%d3
	move.l %d3,%d1
	lsr.l #3,%d1
	muls.l %d4,%d1
	move.w %d2,%ccr
	jeq .L66
	mov3q.l #3,%d0
	and.l %d2,%d0
	mvz.w #6322,%d4
	move.l #585088,%a0
	muls.l %d4,%d0
	add.l %d1,%d0
	add.l #1074668000,%d0
	add.l %a0,%d0
	move.l %d0,%a1
	move.l %d0,%a0
	lea (34,%a1),%a1
	add.l #300,%d0
	lea (60,%a0),%a0
.L44:
	mvz.b (%a1),%d1
	addq.l #1,%a1
	subq.l #1,%d1
	tst.l %d1
	jeq .L86
.L42:
	lea (30,%a0),%a0
	cmp.l %d0,%a0
	jne .L44
	mulu.w #1096,%d3
	move.l %d3,%a0
	add.l #269161712,%a0
	move.l %d3,%a1
	move.l %a0,%d3
	add.l #269161967,%a1
.L48:
	move.b (%a0),%d0
	addq.l #1,%a0
	mvz.b %d0,%d1
	tst.b %d0
	jeq .L46
	moveq #47,%d0
	cmp.l %d1,%d0
	jeq .L87
	cmp.l %a1,%a0
	jne .L48
.L46:
	move.l %d3,%a0
	moveq #70,%d1
	mvz.b (%a0),%d0
	cmp.l %d0,%d1
	jeq .L88
.L51:
	move.l %d3,%a0
	moveq #83,%d1
	mvz.b (%a0),%d0
	cmp.l %d0,%d1
	jeq .L89
.L52:
	addq.l #1,%d2
	moveq #127,%d0
	and.l %d0,%d2
	move.b %d2,fm_sweep
	tst.l %d2
	jne .L53
	tst.b fm_seen.l
	seq %d0
	clr.b %d1
	neg.l %d0
	move.b %d1,fm_seen
	move.b %d0,fm_clean
.L53:
	tst.b fm_picked.l
	jne .L82
	tst.b 269161709.l
	jne .L83
	tst.b fm_seen.l
	jne .L61
	tst.b fm_clean.l
	jeq .L82
	move.l 12(%sp),%a0
	cmp.l #1073741823,%a0
	jls .L83
	move.l 12(%sp),%d1
	cmp.l #1206910975,%d1
	jhi .L82
	move.l 1187521622,%d3
	mov3q.l #3,%d1
	move.b 269161679,%d0
	mvz.w #6322,%d4
	add.l #585088,%d3
	clr.l %d2
	and.l %d1,%d0
	muls.l %d4,%d0
	add.l %d0,%d3
.L62:
	move.l %d2,-(%sp)
	move.l %d3,-(%sp)
	jsr signed_track
	addq.l #8,%sp
	addq.l #1,%d2
	tst.l %d0
	jne .L61
	moveq #8,%d1
	cmp.l %d2,%d1
	jne .L62
	clr.b %d4
	moveq #1,%d1
	move.b %d4,fm_picked
	movem.l (%sp),#28
	move.b %d1,fm_fr+10
	lea (16,%sp),%sp
	rts
.L86:
	mvz.b (%a0),%d1
	moveq #70,%d4
	cmp.l %d1,%d4
	jne .L42
	mvz.b 1(%a0),%d1
	moveq #77,%d4
	cmp.l %d1,%d4
	jne .L42
	mvz.b 2(%a0),%d1
	subq.l #1,%d1
	tst.l %d1
	jne .L42
	moveq #1,%d4
	move.b %d4,fm_seen
	jra .L52
.L66:
	mov3q.l #3,%d0
	and.l %d2,%d0
	mvz.w #6322,%d4
	move.l #610378,%a0
	muls.l %d4,%d0
	add.l %d1,%d0
	add.l #1074668000,%d0
	add.l %a0,%d0
	move.l %d0,%a1
	move.l %d0,%a0
	lea (34,%a1),%a1
	add.l #300,%d0
	lea (60,%a0),%a0
	jra .L44
.L87:
	move.l %a0,%d3
	cmp.l %a1,%a0
	jne .L48
	jra .L46
.L82:
	clr.b %d4
	move.b %d4,fm_picked
.L55:
	tst.b fm_fr+10.l
	jeq .L64
	moveq #1,%d4
	clr.b %d0
	move.b %d4,fm_fr+11
	move.b %d0,fm_fr+10
.L64:
	movem.l (%sp),#28
	mov3q.l #1,%d0
	lea (16,%sp),%sp
	rts
.L83:
	clr.b %d0
	move.b %d0,fm_picked
	jra .L55
.L61:
	clr.b %d1
	move.b %d1,fm_picked
	jra .L55
.L89:
	mvz.b 1(%a0),%d0
	moveq #89,%d4
	cmp.l %d0,%d4
	jne .L52
	mvz.b 2(%a0),%d0
	moveq #78,%d1
	cmp.l %d0,%d1
	jne .L52
	mvz.b 3(%a0),%d0
	moveq #84,%d4
	cmp.l %d0,%d4
	jne .L52
	mvz.b 4(%a0),%d0
	moveq #72,%d1
	cmp.l %d0,%d1
	jne .L52
	moveq #1,%d4
	move.b %d4,fm_seen
	jra .L52
.L88:
	mvz.b 1(%a0),%d0
	moveq #77,%d4
	cmp.l %d0,%d4
	jne .L51
	addq.l #2,%d3
	move.l %d3,%a0
	moveq #83,%d1
	mvz.b (%a0),%d0
	cmp.l %d0,%d1
	jne .L52
	jra .L89
	.size	fm_in_use, .-fm_in_use
	.align	2
	.globl	fm_type
	.type	fm_type, @function
fm_type:
	move.l %d2,-(%sp)
	move.l 1187521622,%d0
	mov3q.l #1,%d2
	move.b 269161679,%d1
	cmp.l 8(%sp),%d2
	jeq .L99
.L92:
	move.l 8(%sp),%d0
	move.l (%sp)+,%d2
	rts
.L99:
	mov3q.l #3,%d2
	and.l %d1,%d2
	mvz.w #6322,%d1
	add.l #585088,%d0
	move.l 12(%sp),%a0
	muls.l %d1,%d2
	add.l %d2,%d0
	move.l %d0,%a1
	mov3q.l #7,%d2
	lea (34,%a1),%a1
	sub.l %a1,%a0
	cmp.l %a0,%d2
	jcs .L92
	move.l %a0,-(%sp)
	move.l %d0,-(%sp)
	jsr signed_track
	addq.l #8,%sp
	tst.l %d0
	jeq .L92
	mov3q.l #5,8(%sp)
	move.l 8(%sp),%d0
	move.l (%sp)+,%d2
	rts
	.size	fm_type, .-fm_type
	.align	2
	.globl	fm_track_page
	.type	fm_track_page, @function
fm_track_page:
	jmp 1074603216
	.size	fm_track_page, .-fm_track_page
	.align	2
	.globl	fm_ui_tick
	.type	fm_ui_tick, @function
fm_ui_tick:
	jsr 1074603216
	move.l %d0,1074618188
	tst.b fm_seed.l
	jne .L106
	rts
.L106:
	jra fm_seed_amp
	.size	fm_ui_tick, .-fm_ui_tick
	.align	2
	.globl	fm_validate_part
	.type	fm_validate_part, @function
fm_validate_part:
	lea (-140,%sp),%sp
	movem.l #31996,(%sp)
	move.l 144(%sp),%d2
	mov3q.l #6,%a6
	lea (44,%sp),%a2
	clr.l %d5
	move.l %a2,%a4
	clr.l %d3
.L111:
	move.l %d5,-(%sp)
	move.l %d2,-(%sp)
	jsr signed_track
	addq.l #8,%sp
	tst.l %d0
	jne .L136
.L108:
	addq.l #1,%d5
	lea (30,%a6),%a6
	lea (12,%a4),%a4
	cmp.l #246,%a6
	jne .L111
	move.l %d2,-(%sp)
	jsr fm_stock_validate
	addq.l #4,%sp
	clr.l %d5
	mov3q.l #6,%a0
.L116:
	btst %d5,%d3
	jne .L137
	addq.l #1,%d5
	lea (30,%a0),%a0
	lea (12,%a2),%a2
	cmp.l #246,%a0
	jne .L116
.L140:
	movem.l (%sp),#31996
	lea (140,%sp),%sp
	rts
.L136:
	mov3q.l #1,%d0
	lsl.l %d5,%d0
	sub.l %a0,%a0
	or.l %d0,%d3
.L110:
	move.l #1074606604,%a5
	mov3q.l #5,%d0
	add.l %a0,%a5
	lea 42(%a6,%a0.l),%a3
	move.l %a5,%a1
	cmp.l %a0,%d0
	jcc .L109
.L138:
	move.l %a0,%d1
	mov3q.l #6,%d7
	remu.l %d7,%d0:%d1
	lea (%a6,%d0.l),%a1
	moveq #12,%d0
	lea (474,%a1),%a1
	add.l %d2,%a1
	move.b (%a1),(%a4,%a0.l)
	addq.l #1,%a0
	move.b (%a5),(%a1)
	cmp.l %a0,%d0
	jeq .L108
	move.l #1074606604,%a5
	mov3q.l #5,%d0
	add.l %a0,%a5
	lea 42(%a6,%a0.l),%a3
	move.l %a5,%a1
	cmp.l %a0,%d0
	jcs .L138
.L109:
	lea (%a3,%d2.l),%a5
	move.b (%a5),(%a4,%a0.l)
	addq.l #1,%a0
	move.b (%a1),(%a5)
	jra .L110
.L137:
	clr.l %d1
	lea (%a0,%d2.l),%a3
.L115:
	mov3q.l #5,%d4
	cmp.l %d1,%d4
	jcs .L113
.L139:
	lea (%a2,%d1.l),%a4
	mov3q.l #5,%d4
	move.l %d2,%a1
	add.l %d1,%a1
	move.b (%a4),42(%a0,%a1.l)
	addq.l #1,%d1
	cmp.l %d1,%d4
	jcc .L139
.L113:
	move.l %d1,%d6
	mov3q.l #6,%d7
	remu.l %d7,%d4:%d6
	lea (%a2,%d1.l),%a4
	addq.l #1,%d1
	lea (%a3,%d4.l),%a1
	moveq #12,%d4
	move.b (%a4),474(%a1)
	cmp.l %d1,%d4
	jne .L115
	addq.l #1,%d5
	lea (30,%a0),%a0
	lea (12,%a2),%a2
	cmp.l #246,%a0
	jne .L116
	jra .L140
	.size	fm_validate_part, .-fm_validate_part
	.section	.data,"aw"
	.type	fm_clean, @object
	.size	fm_clean, 1
fm_clean:
	.zero	1
	.type	fm_seen, @object
	.size	fm_seen, 1
fm_seen:
	.zero	1
	.type	fm_sweep, @object
	.size	fm_sweep, 1
fm_sweep:
	.zero	1
	.section	.rodata
	.type	fm_amp, @object
	.size	fm_amp, 3
fm_amp:
	.base64	"BCBA"
	.section	.data
	.type	fm_seed, @object
	.size	fm_seed, 1
fm_seed:
	.zero	1
	.align	2
	.type	fm_seed_part, @object
	.size	fm_seed_part, 4
fm_seed_part:
	.zero	4
	.type	fm_picked, @object
	.size	fm_picked, 1
fm_picked:
	.zero	1
	.globl	fm_defaults
	.section	.rodata
	.type	fm_defaults, @object
	.size	fm_defaults, 12
fm_defaults:
	.string	"@\f @"
	.string	"("
	.base64	"AAAAAAA="
	.ident	"GCC: (GNU) 16.2.0"
