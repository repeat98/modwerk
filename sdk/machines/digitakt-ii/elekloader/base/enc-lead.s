| SPDX-License-Identifier: GPL-2.0-or-later
| Every base (base.json's add): the encoder lead site (enc-lead.c), OS 1.17 0x4011e05c, in the 120 Hz input routine
| (0x4011df48, PIT2, run from the task at 0x40002a46), in place of move.l 0x44dc75a0,%d0: the read of the counter that
| decides whether this tick flushes the encoders. d0-d1/a0-a1 are free there: stock sets each again before it reads
| it, and the routine itself saves only d2-d3/a2-a3. The only other way in is the ble at 0x4011e042, to this address.

        .section .run, "ax"
        .globl  mw_enc_lead_site
mw_enc_lead_site:
        jsr     mw_enc_lead
        move.l  0x44dc75a0, %d0         | the instruction the site replaced
        rts
