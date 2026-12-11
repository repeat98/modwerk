| SPDX-License-Identifier: GPL-3.0-or-later
| ABI 4 tick smoke module. Only the base-owned test value can change.
        .text
        movea.l 4(%sp),%a0
        addq.l #1,(%a0)
        rts
