"""SONGBOOK -- 128 arrangements per project, as 16 books of 8, and 16 setlists of up to 16 songs.

Book 1 is stock's arr01-arr08; book 2 is arr09-arr16, and so on to book 16, arr121-arr128: ordinary stock
arrangement files in the project directory, written and read by stock's own routines. In ARR > CHANGE, stopped,
LEFT/RIGHT step the book.

A switch posts stock's own "write the arrangements" job (card job 15, no project file or bank) and does its card work inside it, in
stock's card task: the module steps into stock's per-arrangement writer at its entry (0x400915ac, the one site it
patches; no hook or other module uses it). On book 1 stock writes arr01-08 as always; on another book the book's 8
files are written instead; then the next book is loaded. Leaving book 1 keeps a backup (arr01.bak .. arr08.bak);
arriving at book 1 loads it and marks all 8 changed, so arr01-08 are rewritten from it. SAVE/RELOAD PROJECT, project
loads and the install use the base's project hooks (runtime.json). Which book the slots hold is kept in the module's
battery-RAM range with a fingerprint of the slots. OS 1.40C addresses in songbook.c and RESEARCH.md.
"""

import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Poke, Proof, SymbolRef
from remix.stock_guard import stock_guard

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))
WRITER = 0x400915ac  # stock's arrangement writer: link.w %fp,#-324 ; movem.l %d2-%d7/%a2-%a5,(%sp)
CHANGE_NAME = 0x400be786   # the Arranger menu's third entry: its 8-byte name, CHANGE
MENU_NAME = 0x400be796     # the Arranger menu's fourth entry (descriptor 0x400be7e6): its 8-byte name, CHAIN
MENU_HANDLER = 0x400be7a2  # the same entry's YES routine (stock's CHAIN list, 0x40058b38)
MENU_ICON = 0x400be79e     # the same entry's icon (stock's CHAIN pictures, 0x400be5c2)
MENU_TITLE_INDEX = 0x40057f48  # the Arranger menu title's `mvz.b 0x80000005` operand (stock's index)
MENU_TITLE_FORMAT = 0x40057f54  # its `pea 0x400b47e6` operand ("ARR %d:%s")
COUNTER = (0x40045978,)  # the operand of the main screen's `pea 0x400b45a3` ("%d:%d:%d", the arranger position right of the name)
COUNTER_FILL = 0x400459d4  # the operand of the position routine's `lea 0x40012254,a2` (its box x 90-116 cleared and inverted)
HEAD_FILL = (0x4003cf16, 0x4003d002)  # the name bar's two `jsr 0x40012254` operands (x 45-88 cleared, then inverted)
HEAD_FIT = 0x4003cf48  # the name bar's `jsr 0x40012f88` operand (how much of the name fits 37 px)
HEAD_TEXT = 0x4003cf6e  # the name bar's `jsr 0x40012bd8` operand (the name drawn, at most 11 letters)
LIST_ROW = 0x40036e62  # ARR > BOOKS' rows: the operand of `lea 0x40013904,a5` ("%c%d:%s" of mark, number, slot name)
CHAIN_ROWS = (0x40048eb8, 0x400496e6)  # the operands of the arranger rows' `pea 0x400b4652` ("CHAIN ARR. %d", whose "%d" is shared)

MODULE = Module(
    name="songbook",
    key="SONGBOOK",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,  # display group "machines and the sequencer"; the site category is system
    author="Andrey-Sidorkin",
    author_url="https://github.com/Andrey-Sidorkin",
    proof=Proof.UNTESTED,
    proof_note="Host gate (264 checks); the test procedure and the developer's MKI checks on base 0.8.2, on the package tests.qualification names (a hash here would change the package it names).",
    doc="128 arrangements as 16 books of 8 (arr01-arr08 stay book 1), and 16 setlists of up to 16 songs from any book, played gapless.",
    linked=(Linked("songbook", os.path.join(_HERE, "songbook_core.s")),),
    detours=(Detour(WRITER, stock_guard(WRITER, 8, "b692e058a2f3049810c18b0571d61c085c3daba589a09b531fed42f528b96012"),
                    "songbook", "as_writer_entry",
                    "stock's arrangement writer: on book 1 stock's own, on another book its arr files; a switch's load",
                    kind="jmp", pad_to=8),),
    pokes=(
           Poke(CHANGE_NAME, stock_guard(CHANGE_NAME, 8, "605d9de7d5f7c77f5f9df4320ac47c4d5ebe3cd971d7aa18e1438edb2a31b12b"),
                b"BOOKS\0\0\0", "the Arranger menu's CHANGE item renamed BOOKS: its list shows the book in use (LEFT/RIGHT the others)"),
           Poke(MENU_NAME, stock_guard(MENU_NAME, 8, "78048c5f30cf2d55c3a3b36c966c7e6b6c55d55df4295ee1c9129101860b71c9"),
                b"SETLSTS\0", "the Arranger menu's CHAIN item renamed SETLSTS (stock draws the name with %s: 7 letters)"),),
    symbol_refs=(SymbolRef(MENU_HANDLER, 0x40058b38, "songbook", "as_setlists_open",
                           "the Arranger menu's CHAIN item opens the SETLSTS page instead of stock's CHAIN list"),
                 SymbolRef(MENU_ICON, 0x400be5c2, "songbook", "as_setlists_icon",
                           "the Arranger menu's CHAIN item shows the module's list icon"),
                 SymbolRef(MENU_TITLE_INDEX, 0x80000005, "songbook", "as_title_index",
                           "the Arranger menu's title reads the module's index byte: stock's, or a setlist song's place"),
                 SymbolRef(MENU_TITLE_FORMAT, 0x400b47e6, "songbook", "as_title_fmt",
                           "the Arranger menu's title format: stock's ARR %d:%s, or SONG %d:%s in a setlist"),
                 *(SymbolRef(at, 0x400b4652, "songbook", "as_chain_text",
                             "the arranger rows' chain line reads the module's text (the next song's name), not CHAIN ARR. %d")
                   for at in CHAIN_ROWS),
                 *(SymbolRef(at, 0x400b45a3, "songbook", "as_count_fmt",
                             "the arranger position right of the name on the main screen reads the module's format: stock's, or none in a setlist")
                   for at in COUNTER),
                 SymbolRef(COUNTER_FILL, 0x40012254, "songbook", "as_pos_fill",
                           "the position's box is filled through the module: stock's, or not while a setlist plays"),
                 *(SymbolRef(at, 0x40012254, "songbook", "as_head_fill",
                             "the name bar is filled through the module: to x 88 as stock, or to x 116 while a setlist plays")
                   for at in HEAD_FILL),
                 SymbolRef(HEAD_FIT, 0x40012f88, "songbook", "as_head_fit",
                           "the name's width through the module: 37 px as stock, or to the right edge while a setlist plays"),
                 SymbolRef(HEAD_TEXT, 0x40012bd8, "songbook", "as_head_text",
                           "the name drawn through the module: 11 letters as stock, or 16 while a setlist plays"),
                 SymbolRef(LIST_ROW, 0x40013904, "songbook", "as_list_row",
                           "ARR > BOOKS rows through the module: rows 7 and 8 name the book's own arrangements while a setlist borrows their slots"),),
    gates=(Gate("modules/songbook/verify.py", remix_arg=False),),
)
