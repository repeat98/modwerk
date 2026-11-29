| SPDX-License-Identifier: GPL-3.0-or-later
| Modwerk's Rytm base: performance and scene edit redraw on LEFT and RIGHT
| (Nathaniel Pavel). OS 1.74.
|
| Performance edit (PerformanceEditView, vtable 0x401e2a54, key handler
| 0x400cf676) and scene edit (vtable 0x401e2ee8, key handler 0x400d1378) are
| the screens a held PERF or SCENE key, or a held pad in PERF or SCNE mode,
| opens. LEFT and RIGHT (key codes 64 and 65) move the menu strip's cursor
| (the list at view + 104: move at its vtable + 24, then the focus at + 52)
| and return 1, but never ask for a redraw. A view asks with 0x40078580(view):
| it sets view + 20 and the view manager's dirty flag, which the next frame
| step draws (20 a second); the GLOBAL menu does so right after its own move
| (0x40077b9c). So stock's edit screens showed the new cursor only when
| something else redrew the screen, up to a second later.
|
| Each handler ends the LEFT and RIGHT path with `lea 20(%sp),%sp` and a
| `bra` to its `moveq #1,%d3` exit (0x400cf78e in performance edit,
| 0x400d1484 in scene edit; 8 bytes each, base.json). These replace both: the
| same pop, the view's redraw, then the same exit. Key 68's path branches to
| the same pop (0x400cf70e, 0x400d1410) with its own 20 bytes, so it redraws
| too. The view is the handler's own argument, read from its frame (8(%fp):
| both handlers keep %fp from `link` and never write it); the View base is at
| the object's start (its constructor 0x400784c8 runs on it). The redraw
| leaves %d2 to %d4 and %a2 to %a4 alone; the exit restores them from the
| frame. NO, UP, DOWN and the pads keep stock's paths.

        .equ    MW_ER_INVALIDATE, 0x40078580      | View::invalidate(view)
        .equ    MW_ER_PERF_EXIT,  0x400cf892      | moveq #1,%d3; the handler's return
        .equ    MW_ER_SCENE_EXIT, 0x400d1548      | the same in scene edit

        .text
        .align  2
        .globl  mw_perf_edit_arrow
mw_perf_edit_arrow:
        lea     20(%sp),%sp                       | stock's pop of the move's arguments
        move.l  8(%fp),-(%sp)                     | the view: the handler's this
        jsr     MW_ER_INVALIDATE
        addq.l  #4,%sp
        jmp     MW_ER_PERF_EXIT

        .globl  mw_scene_edit_arrow
mw_scene_edit_arrow:
        lea     20(%sp),%sp
        move.l  8(%fp),-(%sp)
        jsr     MW_ER_INVALIDATE
        addq.l  #4,%sp
        jmp     MW_ER_SCENE_EXIT
