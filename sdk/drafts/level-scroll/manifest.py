"""LEVEL SCROLL -- LEVEL moves the cursor in stock's pop-up action menu.

No stock site is patched. The Modwerk base delivers every encoder turn to the
installed modules (runtime.json: module_enc). While the menu is open and on
top, and stock's own handler for LEVEL is empty, the module sets the row with
stock's list routine 0x4007edb0 and draws with the menu's 0x4006d784, the two
calls stock makes when it opens the menu.

Read from the OS 1.40C code; not run on a unit yet.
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
    proof_note="Host test only; not run on a unit yet.",
    doc="LEVEL moves the cursor in stock's pop-up action menus, such as AED > SLICE > YES.",
    gates=(Gate("modules/level-scroll/verify.py", remix_arg=False),),
)
