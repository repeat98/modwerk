"""LEVEL SCROLL -- LEVEL moves the cursor in stock's pop-up action menu and on AED's FILE page.

No stock site is patched. The Modwerk base delivers every encoder turn to the
installed modules (runtime.json: module_enc). While the live handler for UP is
the one that moves the list, and stock's live handler for LEVEL does nothing,
the module sets the row with stock's list routine 0x4007edb0 and draws as stock
does: 0x4006d784 for the menu, 0x4006df20 for the page, or 0x4006dbdc to have
stock draw it when a turn follows another within 16 ms.

Read from the OS 1.40C code. The menu and FILE ran on a MKII with 0.1.1.
"""
from remix.schema import Category, Gate, Kind, Module, Proof

MODULE = Module(
    name="level-scroll",
    key="LEVEL SCROLL",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,  # display group "machines and the sequencer"; the site category is system
    author="jonathanwardle1992-beep",
    author_url="https://github.com/jonathanwardle1992-beep",
    proof=Proof.UNTESTED,
    proof_note="0.1.1 ran on a MKII; 0.1.2 has not run on a unit yet.",
    doc="LEVEL moves the cursor in stock's pop-up action menus, such as AED > SLICE > YES, and on AED > FILE.",
    gates=(Gate("modules/level-scroll/verify.py", remix_arg=False),),
)
