# Songbook testing

Version 0.2.4-experimental (a book switch posts stock's arrangements-only card job: about 0.2 s instead of 1.3-1.6 s;
section "Faster book switches (0.2.4)") on 0.2.3-experimental (book preview over a setlist, FUNC + ARR on the MKII,
unchanged slots not written again; section "Book preview over a setlist (0.2.3)"), 0.2.2-experimental (a setlist no
longer writes its tempo into a pattern), 0.2.1-experimental (RELOAD in pattern mode keeps the sound), 0.2.0-experimental
(setlists; section "Setlists (0.2.0)") and 0.1.0-experimental (books), called Arr Setlists until 22 November 2026. Host
gate, emulator runs and the developer's own tests on their MKI and MKII, each on the named build below; the release
build is package `603a2f3e`, tested on the developer's MKII on 14 December 2026 on the development twin 355cfdfa of base
0.8.6 and kept on the flashed base 0.8.6.

## Host gate

`verify.py`: 218 checks of songbook.c (89 for the books of 0.1.0) against simulated battery RAM and simulated stock file routines: switching
both ways, arr09-arr128 named and written 8 at a time, book 1's backup and arr01-08 repaired on return, a file that
will not read never written back, refusals (playing, card busy, no project), reinstall and power-cycle detection by
the battery record, SAVE and RELOAD PROJECT, returning to where a project was left (in stock's order of hooks and its two
load jobs, and a write between them), arranger mode after LOAD, the label. Passes.

## Emulator (ot_emu, adapted, beta base, OS 1.40C MKI layout), 18 November 2026

Not hardware evidence. Package `songbook.mwrm` built from this folder, trial over the emulator's USB link
(`--dsp-rt`), a project created on an empty Set, the card written back (`--card-rw`).

- Book 1 to 2: stock's SYNC TO CARD job ran (NOW SAFE TO EJECT!), book 2 came up with 8 empty arrangements, the label
  read BOOK 2. Five rows added on book 2. Book 2 to 3 to 2: its five rows back. Back to book 1: its three rows back,
  unchanged. Book 1 to 2 again: the five rows.
- On the card afterwards: arr01-arr08.work, ARR01.BAK-ARR08.BAK and arr09-arr16.work, all 11,336 bytes; arr09 has
  stock's header and differs from arr01 in 9 bytes.
- Earlier build (own file format, same switching): a power cycle on book 2 with no project load kept book 2 in the
  slots and the module took it as book 2; a power cycle with the project loaded put book 1 in the slots, as recorded.
  Switching after that power-up could not be checked here (this emulator then reports "no project"): on the unit.
- Not run in the emulator: SAVE PROJECT and RELOAD PROJECT, switching while playing, removing the module on book 2,
  a file that will not read.

## On the unit

Andrey Sidorkin's MKI, flashed base `6c189889…`, scratch project, 18 November 2026. The development base did not
upload over USB that day (four attempts dropped at 10-20 %), so my driven stage 1 could not run: a 10-second and a
15-second trial of package `101941a7…` logged no crash, stall, freeze or skipped track, and it was kept for the
developer's own test.

- As the developer reported it: the label stepped BOOK 1 to BOOK 16 in about half a second a press, but ARR > CHANGE's
  list kept book 1's names, and an arrangement opened straight from it still showed book 1's rows. Leaving to the main
  screen showed the new book's (empty) arrangement; reopening CHANGE showed its names.
- A 2-minute trial of a diagnostic build counted, on the unit: each switch to a new book cleared all 8 arrangements
  (arrangement 1 then had 0 rows); book 1 read its 8 backup files back. So the switch worked and only the open list
  was stale: stock draws it once, when it opens.
- Fixed in the next build: after a switch the module has stock draw the open list again (0x40036e18). Under ot_emu,
  names SONG ALPHA, BRAVO, CHARLIE on book 1: RIGHT showed an empty list with BOOK 2 at once, LEFT the three names.
  On the unit (package `caab80cb…`, kept): books 3 and up showed empty lists at once; book 2 showed book 1's names.
  As the developer reported it, a clean run on books 3 and 4 then passed: rows added on book 3 came back after book 4,
  book 1 was unchanged, book 4 stayed empty. Book 2's copy of book 1 dates from the first test, before the fix;
  how it was written is not known.
- The developer asked that each book come back on the arrangement last chosen in it. Built with stock's own choice,
  select_arr (0x400a03a0), and the list's cursor moved onto it. Under ot_emu: book 1 on arrangement 3, book 2 then on
  1, arrangement 2 chosen there, book 1 back on 3, book 2 on 2, a new book on 1; after a switch DOWN and YES chose the
  row below the remembered one.
- On the unit, package `351f45ab…` kept, as the developer reported it: book 1 on arrangement 3 to book 3 on 1;
  arrangement 2 chosen there; book 1 came back on 3 and book 3 on 2. While playing, LEFT/RIGHT said STOP TO CHANGE
  BOOK and nothing changed. ARR SAVE, an edit and ARR RELOAD in book 3 brought the saved version back. A power cycle on
  book 3 came back on BOOK 3 with book 3's arrangements: the unit keeps them in battery memory, and the module's record
  matched them (not a project load, so not book 1, as I had expected).

Package `c6b2c9a4…`, as the developer reported it: after FUNC + PATTERN (arranger mode off), SYNC and CHANGE the
project opened in pattern mode (passed); SAVE on book 3, arrangement 5 and RELOAD landed on book 1 (failed). Event
log: save, reload, stock's new-project step, then arranger mode off/on twice, and no ev_banks_load, where the module
now read the saved place. Fixed: the RELOAD hook reads it too. `verify.py`: 69 checks.

Package `da945df5…`, as the developer reported it: SAVE on book 3, arrangement 5 and RELOAD showed book 1, then
came back to book 3, arrangement 5 (passed); SYNC in arranger mode on book 2 and CHANGE to the same project came back
on that book and arrangement in arranger mode (passed).

### Book 1 overwritten with book 2 (found on the unit after the module was removed, 19 November 2026)

As the developer reported it: after removing the module (on book 1, as the module said) the arrangements shown were
book 2's. Cause, from stock's code: LOAD and RELOAD are two card jobs. The first (0x40085276: project, banks, and the
arrangement files checked only) raises ev_banks_load and ev_banks_loaded; the second (job 27, 0x40085342) starts with
the new-project step (0x400909d8, ev_project_new) and loads arr01-08 into the slots last (0x4008fd28). The module took
ev_banks_load as "the slots hold book 1". When its return switch ran between the two jobs (its event log once showed
the switch before ev_project_new), leaving "book 1" made stock's writer save the slots, still holding book 2, as
arr01-08, and the backup took the same; the second job then loaded them. Fixed: the book changes to 1 only at
ev_project_new, and the return switch is asked for only after it, so it queues behind the job that loads arr01-08.
`verify.py` (71 checks) simulates both jobs and a write between them; against the previous code 8 checks fail,
among them that write landing in arr01-08. On the unit: not yet (the unit is paused while #1980, base freezes, is
open).

Package `7b4329e6…` (the book 1 load fix), kept beside USB AUDIO on base 0.7.13 (`6d23e888…`), a new project with
book 1's arrangements named B1 ONE and B1 TWO, as the developer reported it, 22 November 2026: book 2 with B2 ONE, SYNC
and PROJECT > CHANGE came back on book 2, B2 ONE, in arranger mode; book 1's B1 ONE and B1 TWO were intact (passed).
SAVE and RELOAD on book 2 came back on book 2, but the main screen showed book 1's arrangement name until the ARR menu
was opened and closed. Stock refuses select_arr while a change of its own is pending (0x800066a0), as after a RELOAD in
arranger mode; the module now tries again on the next frames, up to two seconds. `verify.py`: 72 checks.

Package `d731cb92…` (the retry), as the developer reported it: the main screen still showed book 1's arrangement
after RELOAD. Event log: the reload's load, stock's new-project step, arranger mode off, return posted, arranger mode
on (stock's end of the load, before the module's switch ran), switch to book 2. Stock had set up the arranger over
book 1's slots; choosing the arrangement does not rebuild that. Fixed: after a return switch that follows a load, with
arranger mode on, the module applies it again with stock's own routine (0x40055fd8, as stock's end of a load does);
never after LEFT/RIGHT. `verify.py`: 74 checks.

Package `08d0833a…` (source `f068cd608`), kept beside USB AUDIO on base 0.7.13, as the developer reported it,
22 November 2026: in arranger mode on book 2, SAVE and RELOAD PROJECT came back with the main screen showing B2 ONE,
PLAY played B2 ONE's rows, and book 1's B1 ONE and B1 TWO were intact afterwards (passed). Together with the round
before on `7b4329e6…` (LOAD back on book 2 in arranger mode, book 1 intact), the book 1 load fix is tested on the MKI.

### A backup file missing or unreadable (found by the owner in review, #1737, 22 November 2026)

Leaving book 1, deleting one of its `.bak` files and returning made the backup read treat the missing file as an empty
slot and report success; all eight slots were then marked changed, and the next save replaced the valid arr03.work
with an empty arrangement. Fixed: book 1 is restored slot by slot; a slot whose backup is missing or does not read
comes from its own arr0N.work and is not marked, so that file stays as it was. A backup counts only when all eight
files were written, so a partial one is never read back. `verify.py` (80 checks): a missing arr03.bak, an unreadable
arr05.bak and a backup write failing after three files; the previous code fails the missing-file case (arr03.work
saved empty). On the unit: not yet.

### An arrangement file that is there but fails to open (found by the owner in review, #1737, 22 November 2026)

Every failed open counted as "no such file": a book's file that failed to open once (a card fault) gave an empty slot
with no error, and the next sync wrote that empty slot over the saved arrangement. Fixed: a failed open is "no such
file" only when stock's own exists check (the file system's, at 0x46c823fa, as stock's copy uses for its -12) says the
file is not there and a second open fails too. A file that is there but did not open is a read failure, so the book
is reported (BOOK FILE ERROR) and written back only where edited. `verify.py` (86 checks): arr11.work failing to open
once on the way back to book 2 (reported, the next sync writes nothing, arr11.work keeps its arrangement, an edit of
another slot is still saved, the file reads again later), and the open and the exists check failing together with the
second open working; the previous rule fails six of them (arr11.work saved empty). Not covered: a card on which the
open and the exists check keep failing for a file that is there, which still reads as missing. On the unit: not yet.

### A reload between the failed read and the next sync (found by the owner in review, #1737, 23 November 2026)

The module kept which book is in the slots across a reinstall, but not that the book was read only in part: after a
reinstall, or back after another build's trial (Undo), the next sync wrote the empty slot over arr11.work. Fixed:
the battery record keeps that state too (its byte 6), and the install handler reads it back with the book.
`verify.py` (88 checks): the reinstall and the return after Undo, each between arr11.work's failed open and the next
sync; without the record byte both overwrite arr11.work. On the unit: not yet.

## The test procedure on the MKI (owner's request, #1737, 23 November 2026)

Package `37f7e94f7fff7b1828fc6a4eb3c8aab21ccf2f84a78739851929ab6b8b7233ba` (source `b976e98ff`), Andrey Sidorkin's
MKI, flashed base 0.7.13 (`6d23e888…`), USB directly on the Mac, the developer's scratch project, kept beside USB AUDIO
and Arr Rows 0.2.0.

| # | Step | Result |
|---|---|---|
| 1 | Software checks (`module:doctor --draft songbook`) | green |
| 2 | Beside every other module | by the doctor (a draft) |
| 3 | Name the build | `37f7e94f…` from `b976e98ff`, rebuilt to the same SHA-256 |
| 4 | DSP cost model (`cycle-scan.mjs check`) | current (no DSP code) |
| 5 | Emulator rehearsal | not run on this build (the setlists build ran in ot_emu the same day) |
| 6, 10 | Read the unit, put back | status and inventory read before and after: USB AUDIO and Arr Rows kept before; Songbook added by the Keep the test needed |
| 7, 8, 9 | Scripted pass, soak, cost | not run: they need a development base, and its RAM boot (`device boot DIR --chunk 4096`) broke off twice ("chunk was not confirmed", Errno 5), the unit running on but gone from USB until replugged; the flashed base refuses development requests |
| 11 | By hand | the owner's checks below, through installs, Keep and a trial over USB |
| 12 | The developer | as they reported it, below |

The owner's checks, as the developer reported them (books 1 and 2 given distinct arrangements first: book 1's first
arrangement "ONE", last row 147; book 2's "DS SET", last row 046):

- Installed with a Keep (no crash, stall, freeze or skipped track logged), then book switches both ways: both books
  as made.
- Reinstall: a power cycle on book 2 (the module loads from the card with fresh memory): back on book 2, both books as
  made; then SYNC TO CARD on book 2: both books as made.
- A trial of another build (the setlists build `4016d35e…`) over the kept one, 110 s, a switch to book 1 and back during
  it (its event log: two switches done, on book 2 at the end), rolled back (Undo); then SYNC TO CARD: both books as made.

Seen on the way:

- Twice, EDIT opened right after the module wrote book 2 (a switch to book 2, a SYNC on book 2) showed an empty
  arrangement; NO and EDIT again showed every row. Display only, nothing lost; cause not yet found (stock's writer,
  which the module replaces on books 2-16, calls a per-slot callback the module does not; whether that is it is open).
- Once, opening the PROJECT menu froze the unit (no USB answer; the base logged no crash or new stall record before the
  power cycle). Not repeated: the PROJECT menu opened without a freeze afterwards, SYNC TO CARD included. Like the
  freezes of #1980 (base 0.7.5, no modules); the module does nothing when that menu opens.

### Book 1 read only in part, then a sync (found after the unit run, 23 November 2026)

Stock's arrangement writer writes each slot its mask names (a sync: all 8) or whose file is missing, and then SETS that
slot's bit in 0x1001614c (0x40091680, 0x40091748); it never chooses by that byte. The host test had modelled it as
writing the marked slots and clearing the byte, which hid a loss path: with book 1 read only in part (a `.bak` and its
`arr0N.work` both unreadable), the module still handed every write to stock's writer, and the next sync would write the
empty slots over arr01-08. Fixed: book 1 read only in part is written as books 2-16 are, only the edited slots. The host
model now writes as stock does; `verify.py` (89 checks) adds the sync on a partly read book 1, which the previous code
fails (with the corrected model, three checks). Host-tested only.

## Setlists (0.2.0)

Host gate: `verify.py`, 218 checks; the setlist part plays through a simulated CHAIN (stock taking it past a song's
last row), the end on END OF ARR, edits during a show, copy and paste, names and the old file format, the main-screen
and title displays, the CUE + YES window, and every path that can touch slots 7 and 8.

Emulator (ot_emu, adapted, the beta base, MKI panel, 23 November 2026), screenshots by the panel link: SETLSTS fits its
menu cell; the page, the window, the add message, the LIST box, the Part-box display and the menu titles drawn in
stock's font where intended; "SETLSTS" and "BOOKS" in the menu, the list icon. The emulator's sequencer does not advance
after PLAY (stock pattern mode neither), so no song change could be seen there. The busy refusal and the RELOAD loss
below were reproduced there and their fixes checked there.

On the developer's MKI (OS 1.40C, base 0.7.13, kept beside USB AUDIO and Arr Rows 0.2.0, a scratch project), as the
developer reported it, 23-24 November 2026, the last build `1d576a3e…` (source `7a53e26af`): a setlist of three songs
plays through with each song following the last, the last ending on END OF ARR; the window chooses the next song at
once with YES and follows a song change; copy and paste of songs and setlists; names; the Part-box display, the menu
titles and the playing mark; an edit made during a show (row 000 set to A16 in song 2) is in that song's book after
the setlist ends; RELOAD and a power cycle in a setlist come back into it on the song it was on, songs intact.
Not run: LOAD of another project and back during a setlist (host-tested); an MKII.

### Faults found on the unit and fixed

- **Installs refused as busy until a power cycle** (`7f2c9fb4` and later): the module wrote the next song's name into
  the bytes of its own declared poke; the loader's check of declared bytes then failed every later switch (refusal 5).
  Reproduced in ot_emu (starting a setlist, then an install). Fixed in `a5d48552c`: the chain line's operands point at
  the module's own text. Installs after a setlist went through on the unit from then on.
- **Tempo, MIDI channel and bank numbers blank** (`88922349` to `c4e6b541`): the chain-text poke covered stock's shared
  `"%d"`. Fixed in `d3a8ace28`, then replaced by the operands above.
- **Data loss on RELOAD in a setlist** (`3382ca4f`): the reload hooks did not end the setlist in memory; stock refilled
  slots 7 and 8 with book 1's (empty) arrangements 7 and 8, and the module took them back as edits of songs 2-8 and
  wrote them when the setlist ended. Reproduced in ot_emu. Fixed in `a542bc4d4`: every load, reload and new project lets
  go of a setlist, and a slot no longer holding its song (name changed or rows gone) is never taken back.
- **Data loss on a power cycle in a setlist** (`26f14530`): slots 7 and 8 kept the setlist's copies (battery RAM) with
  a stale fingerprint; the module took them for book 1 and the resume's card job wrote them into arr07/arr08. Fixed in
  `5a67c187b`: the battery record alone says the slots hold setlist songs, and while it does and no setlist plays, a
  card job reads the book back first and writes none of it. The host test fails on the faulty code.
- **No resume after a power cycle** (`dc591db7`): the module comes up after stock's project load, so no load hook told
  it; fixed in `065d1bd20` (the first card job reads arrbook.work).
- **Another project's setlists after a LOAD** (`a95a5a5a` and earlier): the module read arrbook.work and arrlists.work
  while stock's project directory still named the last project (at `ev_banks_load`, and at `ev_banks_loaded` too), so
  project B came up with A's setlists and A then with B's. Fixed with #1737's three LOAD fixes (`be24ed97a`): read after
  the whole load when the project names differ, a stuck arranger run state reset before the return or a setlist's
  first song, the closed list's cursor set.
- **CUE left held after renaming a setlist** (`8c54d96b`): no key reaches the module in stock's name editor, so a CUE
  released there stayed held; LEFT/RIGHT then moved songs and arrangements. Fixed in `2bf33b38b` (CUE and FUNC forgotten
  around the editor).
- **PROJECT > CHANGE opened SETLSTS** (`83d01931` and earlier): the page took the release of the YES that opened it, so
  stock kept YES routed to the Arranger menu's dispatcher and every later YES ran its last item. Reproduced in ot_emu.
  Fixed in `d23b2fe85`: the page takes a release only when it took the press.
- **FUNC closed the SETLSTS page** (`83d01931`, `a94cdbd0`): a check on YES's route, which FUNC and CUE re-route, closed
  it. Removed in `d80a49602`.
- **NOW SAFE TO EJECT! after restarting a playing setlist from another song**: only switches and a stopped start closed
  it. Fixed in `d80a49602`: every card job the module posts closes it.

On `d80a49602` (package `8878af4a`), as the developer reported it: B on its own book 2, arrangement 1, with its own
setlists; PROJECT > CHANGE opens the project list after SETLSTS was used; A left on song 2 of a setlist came back into
it after LOAD of B and back, and PLAY went on to song 3; FUNC, FUNC + YES, FUNC + REC and FUNC + STOP on the page;
CUE + YES and CUE + LEFT/RIGHT in BOOKS; no message on a restart from another song. After a LOAD back into a setlist,
the main screen shows the book for a moment before the setlist. Once, in stock's name editor, the character choice
stayed open after every key was released; not reproduced.

After a LOAD back into a setlist the module took two or three card jobs of its own (read the project's files; switch
the book; start the setlist) and the main screen showed the book before the setlist. Since `3186f4341` the Part box
shows the setlist while it is due to come back, and since `331dd4536` one job of the module's does all three. On
`331dd4536` (package `346fd848`), as the developer reported it: A back in its setlist on song 2 and PLAY going on to song
3; the module's event log showed one job of its own after stock's load; about as many jobs on the screen as loading a
project the module brings nothing back for (B on book 1), one more.

## Faster book switches (0.2.4, the developer's request, 14 December 2026), package `603a2f3e`

What changed: a switch no longer posts SYNC TO CARD's job (project file, arrangements, then the bank in use, 0.62 s even
unchanged) but stock's card job 15, which runs only the arrangement writer the module steps into, with no SYNCING or
NOW SAFE TO EJECT! box. Edits to the project and its banks stay in RAM until the musician's own SYNC TO CARD or SAVE
PROJECT.

Timing builds on the developer's MKII (DTIM3, hundredths of a second; the agent switching over USB on the development
twin 355cfdfa): under SYNC TO CARD 0.44 s from the post to the writer, the writer 0.20-0.47 s, then 0.62 s of bank write,
1.3-1.6 s in all. With job 15: 0 before the writer, 0.19-0.20 s in it, no bank write. The first job-15 build left the
record's per-file progress callback (+12) unset: the unit restarted on the first switch that wrote a file (address error
at 0x40062474 in stock's progress call); book 1's files were intact afterwards. With it zeroed, 1 to 2, 2 to 1, 1 to 2 and
2 to 3 ran in a 120 s trial with no crash, stall or freeze.

Host gate (`python3 verify.py`): 325 checks pass (job 15 leaves a message box alone; a restarted setlist's job too).

ot_emu (adapted, MKI panel, package `603a2f3e`; emulator, not hardware): the five UI captures match 0.2.3's; the writer
from its entry to its return into job 15 (0x40085a52) costs 13,782,211 instructions on book 1 to 2 (2 to 1: 8,957,272);
40 stress cycles ran without a stall.

By the developer on their MKII (OS 1.40C), flashed release base 0.8.6, package `603a2f3e` kept, as they reported: books
switch fast; book 2's arrangement 3 chosen, then 1 and back to 2: the cursor on 3, and on 1 in book 4, never chosen; an
edit in book 2 survives a switch away and back; after a power cycle with nothing saved the same book came back with its
arrangements; browsing books over a setlist works as in 0.2.3 (the cursor stays on the setlist's slot 7).

#### Test procedure: songbook 0.2.4-experimental, 2026-12-13

Build: revision `b752383a44b0`, package `0.2.4-experimental.mwrm` SHA-256 `603a2f3ee538a2130d6e439b1a56c1831040daf409d9b6e94e5f9e3e8221422c`. `npm run test:procedure -- songbook --package public/octatrack-modules/songbook/0.2.4-experimental.mwrm --share /tmp/modwerk-share.sock`, 405 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure songbook` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- songbook` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal (emulator) | emulator | passed: the development twin 355cfdfa5938acb7 in ot_emu, not hardware evidence; Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs status --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-52023/share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-52023/share.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-b752383a/emulator/part-start.json`<br>`node scripts/device.mjs do inventory --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-52023/share.sock`<br>`npm run device:test -- --share /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-52023/share.sock --testing-entry /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-b752383a/emulator/device-test.md /Users/drossel/Projects/modwerk-sb024/public/octatrack-modules/songbook/0.2.4-experimental.mwrm`<br>`node scripts/device.mjs do inventory --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-52023/share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-52023/share.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-b752383a/emulator/part-start.json` | logs/05-emulator.log |
| 6 | Read the unit | unit | passed: Part 1 on B16: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-b752383a/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-b752383a/device-test.md /Users/drossel/Projects/modwerk-sb024/public/octatrack-modules/songbook/0.2.4-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on B16: nothing to put back; working = saved | `node scripts/device.mjs try /Users/drossel/Projects/modwerk-sb024/public/octatrack-modules/songbook/0.2.4-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 16-19 --log /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-b752383a/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-b752383a/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-b752383a/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' /Users/drossel/Projects/modwerk-sb024/public/octatrack-modules/songbook/0.2.4-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on B16: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-b752383a/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed on package 603a2f3e: step 7's scripted trial on the twin ran it with no crash, stall or freeze and rolled it back (self-test passed, inventory unchanged, longest frame 377 us); the agent then kept it on the flashed base 0.8.6 for step 12 (`device try --accept`). The agent's own USB switch timings ran on timing builds, not this package: see "Timing builds" above | `npm run device:test` (step 7); `npm run device -- try 0.2.4-experimental.mwrm --seconds 20 --accept` | logs/07-unit-pass.log |
| 12 | Submitter's own stage | unit | passed, as the developer reported it, on package 603a2f3e kept on the flashed base 0.8.6: see "By the developer on their MKII" above and the edge cases below | by hand | the developer's report, 14 Dec |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- a key gesture: the gesture in menus, SETUP pages, dialogs and the message box; a quick second press; a module holding a neighbouring gesture; each modifier (FUNC, SCENE A, SCENE B, a held trig) held before the window opens and pressed once it is open, the Part's working copy still equal to its saved one after (a screen check misses a silent lock) (docs/OCTATRACK_MODULE_EDGE_CASES.md#key-gestures-in-windows)
- a page of its own: the page open when the trial ends or Undo runs; the page open during a Part or bank change (docs/OCTATRACK_DRIVING.md)
- memory: the module pool nearly full; a delay buffer next to it; the largest set it can join (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- boot and restore: PROJ held at power-on; the restore held back; a RAM boot back to the flashed base (docs/OCTATRACK_MODULE_EDGE_CASES.md#boot-and-power)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Book switch that writes files (1 to 2, after edits) | job 15 calls a per-file progress callback from the job record; unset it crashed the MKII (address error 0x40062474, timing build tm5, 13 Dec) | agent over USB, MKII, twin 355cfdfa, fixed timing build (same job code), 120 s trial: 1 to 2, 2 to 1, 1 to 2, 2 to 3 | no crash, stall or freeze; each switch 0.19-0.20 s, no bank write, no SYNCING or NOW SAFE TO EJECT! |
| Normal switches with the remembered arrangement | the choice and cursor are restored after the card job, which now ends differently | the developer by hand, MKII, base 0.8.6 (e05aee5b), package 603a2f3e kept: book 2 arrangement 3 chosen, 1 and back to 2, then book 4 | cursor on 3 in book 2, on 1 in book 4 |
| An edit in a book, switch away and back | job 15 writes only arrangements: the book's own edits must still reach its files | the developer by hand, same build: edit in book 2, 2 to 1 to 2 | the edit stayed |
| Power cycle after switches, nothing saved | the project file and bank are no longer synced by a switch | the developer by hand, same build | the same book came back with its arrangements |
| Books browsed over a setlist (0.2.3 preview) | the preview's names read runs in the new job | the developer by hand, same build; agent timing build | other books shown at once, cursor stays on the setlist's slot 7 as in 0.2.3 |
| Book 1's arrangements after the tm5 crash | the crash came on the first file write | the developer and agent looked at book 1 after the reboot | all names present (SET 1 ... 2TECH SET) |

## Book preview over a setlist (0.2.3, the developer's requests, 13 December 2026), package `5b8d659d`

What changed: opening ARR > BOOKS no longer ends a playing setlist. LEFT, RIGHT and the trig keys there only show
another book's names (read from the card once and kept, about 2 KB for all 16 books); CUE + YES adds from the book
shown; YES on an arrangement ends the setlist, switches to the book shown and chooses that arrangement. Closing the
list, PLAY or the setlist's end show the playing book again. On the MKII, FUNC + ARR while a setlist plays is refused
with STOP TO LEAVE SETLIST, like FUNC + PATTERN. A book switch no longer writes a slot whose fingerprint matches the file
it came from.

Host gate (`python3 verify.py`): 325 checks pass (preview, CUE + YES from the book shown, YES ending and switching, the
view reset, SYNC writing nothing again, one unmarked edit writing one file).

ot_emu (adapted, MKI panel, development twin 46c30886 of base 0.8.2, package `5b8d659d`; emulator, not hardware): the
five UI captures match 0.2.2's; the book switch 1 to 2 costs 14,522,952 instructions (2 to 1: 9,066,567) on a fresh
project, where every slot is still written; 40 stress cycles ran without a stall.

By the developer on their MKII (OS 1.40C), flashed release base 0.8.6, package `5b8d659d` in 120 s trials, as they
reported: BOOKS opened over a playing setlist keeps it; LEFT and RIGHT show other books' names without switching;
CUE + YES adds from the book shown; YES on a shown arrangement ends the setlist and opens that book on it; FUNC + ARR
while a setlist plays is refused (an earlier "it left" was pressed after the trial had rolled back). A switch takes
about a second. A timing build of the same code (DTIM3, hundredths of a second) put most of it in stock's SYNC TO CARD
job before the writer (0.31-0.48 s); the module's own writes took 0.29 s leaving book 1 and 0.03 s for unchanged books,
its reads 0.17 s. A trial install while a setlist plays starts the module's memory afresh, and the next card job ends
the setlist: known, as on 0.2.2.

Test procedure on the developer's MKII, development twin 355cfdfa booted in RAM over the flashed base 0.8.6, scratch
project B16 (`npm run test:procedure`, 13 December 2026). Earlier runs that day stopped before installing or at step 7
for reasons outside the module: an unsaved Part and a pattern with 7 tracks of trigs (preflight); a share server started
on 9 December for the MKI, which still opened the Part menu the MKI's way (restarted); arranger mode left on, which
took the queued bank change; and a 12-second longest frame in the self-test, most likely left from before the run:
a self-test alone cleared it (0.2.2 and 0.2.3 then passed step 7 alone at 376 and 385 us).

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure songbook` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- songbook` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal (emulator) | emulator | passed: the development twin 355cfdfa5938acb7 in ot_emu, not hardware evidence; Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs status --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-429/share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-429/share.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-0520176c/emulator/part-start.json`<br>`node scripts/device.mjs do inventory --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-429/share.sock`<br>`npm run device:test -- --share /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-429/share.sock --testing-entry /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-0520176c/emulator/device-test.md /Users/drossel/Projects/modwerk-sb021/public/octatrack-modules/songbook/0.2.3-experimental.mwrm`<br>`node scripts/device.mjs do inventory --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-429/share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-429/share.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-0520176c/emulator/part-start.json` | logs/05-emulator.log |
| 6 | Read the unit | unit | passed: Part 1 on B16: working = saved, saved once so that RELOAD works at the end; T5, T6, T7 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-0520176c/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-0520176c/device-test.md /Users/drossel/Projects/modwerk-sb021/public/octatrack-modules/songbook/0.2.3-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on B16: nothing to put back; working = saved | `node scripts/device.mjs try /Users/drossel/Projects/modwerk-sb021/public/octatrack-modules/songbook/0.2.3-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 16-19 --log /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-0520176c/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-0520176c/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-0520176c/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' /Users/drossel/Projects/modwerk-sb021/public/octatrack-modules/songbook/0.2.3-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on B16: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-13-0520176c/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| FUNC + ARR on the MKII while a setlist plays (new gesture claim beside FUNC + PATTERN) | stock's FUNC + ARR left arranger mode and the setlist with it | hand, MKII, base 0.8.6 (e05aee5b), package 5b8d659d, 120 s trial: setlist playing, FUNC then ARR | refused with STOP TO LEAVE SETLIST, setlist kept; after STOP it leaves as before |
| ARR > BOOKS opened over a playing setlist | opening BOOKS used to end the setlist | hand, same build | setlist kept playing |
| LEFT / RIGHT / trig keys in BOOKS over a setlist, then close and reopen | names now come from a per-book cache read by the card job; the view must reset | hand, same build; host checks (325, 0 failed) | other books' names shown, nothing switched; closing resets to the playing book |
| CUE + YES on a previewed book's row | the song must come from the book shown, not the playing one | hand, same build; host check "B2 2 ADDED" | added from the shown book |
| YES on a previewed arrangement | ends the setlist, switches books and chooses the row in one card job | hand, same build; host end-of-main test | setlist ended, book switched, that arrangement chosen |
| Book switch with unchanged slots, then one edited slot | write skip trusts a fingerprint: a missed edit would be lost on the card | host checks: SYNC rewrites nothing, one unmarked edit writes one file; MKII timing build: writer 0.03 s for unchanged books | edited slot written, unchanged skipped |
| A trial install while a setlist plays | the install starts the module's memory fresh | hand, same build | the next card job ends the setlist (foreign slots), no damage; known, unchanged from 0.2.2 |

Steps 11 and 12 were the developer's hand tests above.

Tested on a unit: package 5b8d659dbc01, MKII, OS 1.40C, development twin 355cfdfa of base 0.8.6, test:procedure steps 5, 6, 7, 8, 9, 10; the developer's stage done on 5b8d659d (120 s trials on the flashed base 0.8.6).
Edge cases: the table above, one row a case.

## A setlist no longer writes its tempo into a pattern (0.2.2, the developer's report, 9 December 2026), package `0f04d409`

What was wrong (0.2.0 and 0.2.1): with per-pattern tempo on, pattern D02 stored at 70 came back at 140 after a setlist
rehearsal. A setlist left for pattern mode, or CUE + YES there, restarted the setlist with the arranger off, and stock's
`select_arr` applied the song's first row anyway: its tempo went into the pattern in front, saved with the bank. What
changed: CUE + YES on the main screen is the module's only in arranger mode; pattern mode only pauses a setlist, and
FUNC + PATTERN back returns into it on the same song; FUNC + PATTERN while a setlist plays is refused with STOP TO LEAVE
SETLIST. And, after book 1 twice showed book 2's arrangements on the developer's unit after an update (card files
intact, RELOAD brought book 1 back; not reproduced on the development twin with one module or with their set): after
every start the module compares the slots' names with book 1's files and keeps another book's slots as that book.

Host gate (`python3 verify.py`): 311 checks pass; the new pattern-mode and name-check cases fail on 0.2.1's code.

ot_emu (adapted, MKI panel, development twin 46c30886 of base 0.8.2, package `0f04d409`; emulator, not hardware): the
five UI captures match 0.2.1's byte for byte; the book switch 1 to 2 costs 13,997,734 instructions (2 to 1:
7,967,323); 20 stress cycles ran without a stall.

By the developer on their MKI (OS 1.40C), flashed base 0.8.6 with their set, on `e1e0536e` (the same code but for the
start-up name check), as they reported:

| Case | Result |
|---|---|
| D02 saved at 70, a setlist from D01 played, then pattern mode and D02 again | 70 (on 0.2.1: 140) |
| Pattern mode while a setlist is stopped, then FUNC + PATTERN back | back in the setlist, on the same song, from its start; tempo stays 70 everywhere |
| CUE + YES on the main screen in pattern mode | stock's; nothing chosen |
| FUNC + PATTERN while a setlist plays | STOP TO LEAVE SETLIST, mode unchanged; stopped, it switches |
| Book 1 after a Keep of a new package (twice, 9 December) | book 1 showed book 2's arrangements until RELOAD; card intact. On 0.2.1 / `e1e0536e` |

On package `0f04d409`, kept in the developer's set of 11 modules on the flashed base 0.8.6 (the owner's review of
#2888), as they reported:

| Case | Result |
|---|---|
| Keep of the set, then a power cycle | book 1 is book 1; RIGHT shows book 2, LEFT book 1 again |
| Book 2 open in ARR > BOOKS, power cycle | BOOK 2 with book 2's arrangements; LEFT shows book 1 unchanged |
| Book 1 open, one arrangement renamed and not saved, power cycle | BOOK 1 with the new name and the other arrangements in place; books 2 and 1 unchanged after RIGHT and LEFT. The main screen's name bar showed the old name (stock's text; the module only widens the bar) |

|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure songbook` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- songbook` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: no adapted ot_emu: build it once (scripts/octatrack-emulator/README.md) and set MODWERK_OT_EMU to it, or pass --emulator OT_EMU; no development twin: build one outside Git (docs/OCTATRACK_DRIVING.md, the first paragraph) and set MODWERK_OT_TWIN to its folder, or pass --twin DIR |  |  |
| 6 | Read the unit | unit | passed: Part 1 on B02: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-09-f217e75e/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-09-f217e75e/device-test.md /Users/drossel/Projects/modwerk-sb021/public/octatrack-modules/songbook/0.2.2-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on B02: nothing to put back; working = saved | `node scripts/device.mjs try /Users/drossel/Projects/modwerk-sb021/public/octatrack-modules/songbook/0.2.2-experimental.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 16-19 --log /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-09-f217e75e/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-09-f217e75e/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-09-f217e75e/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' /Users/drossel/Projects/modwerk-sb021/public/octatrack-modules/songbook/0.2.2-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on B02: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-09-f217e75e/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |


Step 5 ran by hand in ot_emu (above). Steps 11 and 12 were the developer's hand tests above, on `e1e0536e`.

Tested on a unit: package 0f04d409f42c, MKI, OS 1.40C, development twin 355cfdfa of base 0.8.6, test:procedure steps 6, 7, 8, 9, 10; the developer's stage done on e1e0536e, the start-up name check on 0f04d409.
Edge cases: the table above, one row a case.

## RELOAD in pattern mode keeps the sound (0.2.1, the developer's report, 7 December 2026), package `47745c2a`

What was wrong (0.1.0 and 0.2.0 before this): a project saved in pattern mode on book 2 or later came back from LOAD or
RELOAD with every track but T5 (a THRU) silent and the tempo at 60, until a power cycle. The return to the book called
stock's `select_arr` with the arranger off; it applies the arrangement's first row anyway (its mute mask, here 0x4f:
T1-T4 and T7, its tempo and its pattern, G01), and with the arranger off nothing shows those mutes or clears them
(FUNC + PATTERN twice did). What changed: in pattern mode the return only puts the book's arrangement under ARR >
CHANGE's cursor and chooses it once arranger mode is on, stopped, unless the musician chose another meanwhile.

- **Bisection, the developer's MKI, release base 0.8.5, 14-module set, 120 s trials (Modules lab session):** silence
  after RELOAD with Songbook in the set (0.1.0, and 0.2.0 `b1f58a84`); sound kept without Songbook only. Songbook's event
  log over USB on `b1f58a84`: RELOAD, place read (book 2), new project, return, book switched, nothing else. The card's
  `arr13` (book 2, the book's last choice) starts on G01 at 60 BPM with mute mask 0x4f.
- **Host gate:** 302 checks. New or changed: a return after LOAD or RELOAD in pattern mode chooses nothing and puts the
  arrangement under the list's cursor; arranger mode on, the choice is made then (refusals retried); a card job meanwhile
  keeps the book's choice; a choice of the musician's in pattern mode stands.
- **ot_emu, twin 46c30886 of base 0.8.2:** book switch 14,000,145 instructions on `47745c2a` (13,955,783 for `b1f58a84` in
  the same run of the plan); 20 switch cycles with no hang. The perf plan needed one more YES and a longer wait to create
  its project on a date with no set yet.
- **By hand, the developer's MKI, release base 0.8.5, 14 modules:** a 120 s trial of `47745c2a`, RELOAD: sound, the
  saved tempo; then kept, saved on D02 at 70 BPM, RELOAD: D02, sound, 70 BPM. The same steps on 0.1.0 right after the
  trial: G01, silent but T5.
- **test:procedure, the developer's MKI, 7 December 2026:** steps 1-4 and 6-10 passed on `47745c2a` on the development
  twin 17abd3e0 booted in RAM over the release base 0.8.5 (D02 Part 1, after a reload of the Part; step 5 not run in that
  session). Evidence: `~/.cache/modwerk-procedure/songbook-47745c2a`.
- **0.2.1-experimental:** the version string is not in the package, so `0.2.1-experimental.mwrm` is the same bytes,
  `47745c2a`; the trials, the procedure and the perf figure above are its own. The five UI captures were retaken on it in
  ot_emu (`media/capture.json`).

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| RELOAD, saved in pattern mode on book 2 | the return chose the arrangement with the arranger off | unit by hand, host gate | `b1f58a84`: G01, silent but T5, 60 BPM; `47745c2a`: D02, sound, 70 BPM |
| Arranger mode on after that RELOAD | the choice now waits for it | host gate | the book's arrangement chosen, stopped |
| A choice in ARR > CHANGE in pattern mode, then arranger mode on | the wait must not override it | host gate | the musician's choice stands |

## Book check by name, setlists from song 1, CUE + YES stopped (the owner's third review of #2431 and the developer's requests, 6 December 2026), package `b1f58a84`

What changed: after a power cycle the slots are taken for book 1 only when their names match book 1's files (arr01-08,
or the `.bak` while it counts); otherwise the module stays on the record's book and writes only what was edited. LOAD
and RELOAD start a setlist from its first song; a power cycle returns to the song that played. CUE + YES on the main
screen, stopped, picks the song to start from, and the setlist starts once CUE is released. Stock's narrow name bar no
longer keeps a dot after the name at x 89 once the wide bar has been drawn. Stopped, YES on a setlist's next-song row
shows that song from its first row (stock's cursor and first shown row, `0x460d16e4` and `0x460d16e8`, are set back to
0; they stayed on the chain row, and a long song showed from its end).

- **Host gate:** 299 checks. New or changed: a rename on book 2, unsaved, then a power cycle (stays book 2, the rename
  saved into arr09, book 1 untouched); LOAD and RELOAD from song 1, a power cycle on its song; CUE + YES stopped (no card
  job while CUE is held, one once it is up); the x 89 gap cleared once; a stopped hand-over sets the cursor and first row to 0, a playing one leaves them. Each
  fails on the code before it.
- **ot_emu, twin 46c30886 of base 0.8.2:** CUE + YES stopped on package `0aba35d8` reproduced the developer's report: the
  restart's SYNCING PROJECT box took CUE's release, stock stayed in its CUE layer (YES routed to 0x400402ec, the level
  meter read CUE) and the main screen lost the setlist's mark. On `fa7c656b` the setlist restarted from song 1 with
  song 2 chained, YES back on the main screen's handler, PLAY in the setlist. With 24-row songs and Arr Rows 0.2.0 and Smart
  Reload 0.1.0 installed, YES on the next-song row left the rows scrolled at 021 (`set_cursor(0)` alone moved only the
  cursor); on `b1f58a84` the new song shows from row 000. Book switch 13,963,370 instructions, 20 cycles with no hang.
- **test:procedure, the developer's MKI, 6 December 2026:** steps 1-4 and 6-10 passed on `b1f58a84` on the development
  twin 17abd3e0 booted in RAM over the release base 0.8.5 (D02 Part 1; step 5 not run in that session, rehearsed in
  ot_emu as above; the first run after each RAM boot failed step 7's selftest as "stopped", and the rerun passed). A run
  with the project saved in a setlist failed step 7: installing the module brought the setlist back (J03, arranger mode),
  as designed; the setlist was ended and the project saved first. Evidence: `~/.cache/modwerk-procedure/songbook-b1f58a84`;
  packages `0aba35d8`, `fa7c656b` and `3ff79858` passed the same steps that evening.
- **By hand, release base 0.8.5, the developer's set of 14 modules (Arr Rows 0.2.0, Smart Reload 0.1.0 among them),
  developer:** cases 1-4 and 6 on `0aba35d8`; CUE + YES stopped failed there and passed on `fa7c656b`; YES on the
  next-song row, stopped, showed the song's end on `fa7c656b` and `3ff79858` and its first row on `b1f58a84`.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Rename on book 2, unsaved, power cycle | the names match neither book | unit by hand, host gate | book 2 with the new name, book 1 unchanged |
| LOAD in a setlist on song 3 | it returned to the saved song | unit, by hand | setlist from song 1 |
| RELOAD in a setlist on song 3 | as LOAD | unit, by hand | setlist from song 1 |
| Power cycle on song 3 | LOAD and RELOAD now start from song 1 | unit, by hand | back on song 3 |
| CUE + YES stopped, a song chosen | the card job's box took CUE's release | unit by hand, ot_emu, host gate | `0aba35d8`: next song in book mode; `fa7c656b`: setlist from the chosen song, the next one in the setlist |
| CUE + YES while playing | the stopped branch must not change it | unit, by hand | the song comes next, as before |
| Name bar after the wide bar (Embrion-M, CHANGE in book mode) | a dot left at x 89 | unit by hand, host gate | no dot |
| Stopped, YES on the next-song row of a long song | stock's cursor and first row stay on the chain row | unit by hand, ot_emu, host gate | `3ff79858`: the song's end shown; `b1f58a84`: its first row, the play position unchanged |

## Book 1 kept, SAVE TO NEW, trig conditions per song (the developer's report, 6 December 2026), package `104f8a11`

What changed: the slots are taken for book 1 only once stock's job shows they changed (USB DISK MODE's return) and once
their names match book 1's files (a power cycle); SAVE TO NEW copies every book, book 1's backup, the setlists and the
borrowed slots' note into the new project; a setlist left for pattern mode comes back in pattern mode; the trig keys and
LEDs are the module's only with ARR > BOOKS in front; a setlist's start draws the rows again; each setlist song's trig
conditions count from its first step (stock's pass counters reset when its step counter returns at the new row).

- **Host gate:** 288 checks. New: a new-project step with the slots kept or replaced; SAVE TO NEW into another directory
  (book 1 from its backup, book 2, the setlists, no second copy) and back; a power cycle after an unsaved edit keeps book
  2; pattern mode in a setlist, then a power cycle (no resume); a trig on the main screen with a stale window does
  nothing; the counters reset once at the step counter's return after a hand-over, not at the index change, not again.
- **ot_emu, twin 46c30886 of base 0.8.2:** SAVE TO NEW with book 2 and a setlist open (the copy has both books and the setlist),
  USB DISK MODE and back on book 2 (book 2 kept, switches 2 → 1 → 2); book switch 13,964,581 instructions (2 → 1:
  7,888,315), 20 cycles with no hang.
- **test:procedure, the developer's MKI, 6 December 2026:** steps 1-10 passed on the development twin 17abd3e0 booted in
  RAM over the release base 0.8.5 (D02 Part 1; two earlier runs stopped: arranger mode on blocked the scripted pattern
  change, and on bank J the soak's program numbers passed 127). Evidence: `~/.cache/modwerk-procedure/songbook-104f8a11`.
- **By hand, release base 0.8.5, beside Arr Rows 0.2.0 and Smart Reload 0.1.0 (developer):** listed in the table.
  Once, USB DISK MODE left on the unit with the card still mounted on the Mac froze the unit at the next BOOKS open
  (diaglog freeze PC 0x4001d078: stock's mass-storage reply waiting on the host); the open failure in
  `sdk/octabam/docs/FAILURE_MODES.md`. Left by Eject (which ends DISK MODE on this Mac), it did not.

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| USB DISK MODE left on book 2 with a setlist | the new-project step took the slots for book 1 | unit, by hand | book 2 and the setlist kept |
| Setlist left for pattern mode, saved, power cycle | the record brought the setlist back | unit, by hand | pattern mode |
| Unsaved edit on book 2, power cycle | the slots differ from the record | unit, by hand | book 2, book 1 unchanged |
| Saved on a setlist's last song, power cycle | END OF ARR and a cut name | unit, by hand | rows and name drawn |
| SAVE TO NEW with book 2 open | only the book in use was copied | unit by hand, ot_emu | every book and setlist copied, the source unchanged |
| RUMBLETEK GM → RH-NOIZ OLD EM, 4:4 on T3 | a track of its own length kept a pass | unit, by hand | fourth pass, as from START |
| Trig conditions inside one song | the reset must stay at hand-overs | unit, by hand | unchanged |
| Next song on the same pattern | no pattern switch to wait for | host gate | reset at the step counter's return; not played (no such pair in the developer's sets) |

## The give-back keeps newer work (the second review of #2431), package `e06c9f98`

The review: `give_back()` restored 7 and 8 from `arrNN.sl` whenever the note said they were lent, so work saved in
`arrNN.work` while the module was away (a week on 0.1.0 or the stock OS) would be lost; and a second setlist on another
book overwrote a note never given back. Now `arrlend.work` ("ASL2") keeps the book's own two names and each setlist
song's name and fingerprint (FNV-1a of its working block), filled once the songs are in memory. A slot comes back from
`arrNN.sl` only while it holds such a copy (the exact block, or a song's name that is not the book's own); otherwise
`arrNN.work` is kept and the note cleared. Before a new setlist, a note still on for another book repairs that book's
files the same way, through slot 8 (and book 1's `.bak`), then slot 8 gets this book's own back. The build references
in `proof_note` and the first limitation name the record instead of a hash: `manifest.py` is part of the package, so a
hash written there changes the package it names.

- **Host gate:** 264 checks. New: arrangement 7 edited and saved with the module away, then the module back: the edit
  kept and arrangement 8 (a copy) restored; a note never given back for book 1, a setlist on book 2: book 1's 7 and 8
  repaired in `arr07/08.work` and `arr07/08.bak`, the note then book 2's. Three older checks now expect no write where
  `.work` held no copy, and the note's new magic.
- **ot_emu, 0.8.2 twin:** the setlist flow and ARR > BOOKS rows 7 and 8 as before; book switch 13,950,460 instructions
  (book 2 to 1: 7,817,335), the 20-cycle stress with no hang.
- **test:procedure on `e06c9f98`, the developer's MKI, 1 December 2026:** steps 1-10 passed (two runs stopped at the
  preflight first: Part 2 of bank D unsaved, then pattern D06 with trigs on 7 tracks; on D02 Part 1 it ran).

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Arrangement 7 edited and saved without the module, then Songbook again | the backup must not win over newer work | host gate | the edit kept, the copy in 8 restored |
| A note never given back, then a setlist on another book | the new note dropped the old backup | host gate | the old book repaired first, .bak too |

## Slots 7 and 8 kept safe (the owner's review of #2431), package `c8eb7186`

The review: a setlist borrows the open book's arrangements 7 and 8, so nothing may leave a setlist's copies in them.
Package `c8eb7186061b4003…` built from `7d1e11fb` in the pinned toolchain.

- **What changed.** Before a setlist borrows slots 7 and 8 the module writes the book's own arrangements 7 and 8 to
  `arrNN.sl` and notes it in `arrlend.work` (a file of its own: Songbook 0.1.0 rewrites `arrbook.work` after a power
  cycle, stock writes neither). Whenever it gives the slots back (the setlist's end, a reread after a load, a reinstall
  or a power cycle) it reads them from `arrNN.sl` and writes them to `arrNN.work` too, then clears the note. While byte
  7 of the record says the slots are lent, no path writes slots 7 and 8 to a book's file: `write_book`, `write_changed`
  and stock's writer (its mask loses bits 6 and 7), the mid-load save of the last project included. ARR > BOOKS names
  rows 7 and 8 by the book's own arrangements while they are lent (stock's row routine 0x40036e18, its call to
  0x40013904, through `as_list_row`; the developer asked for it on the unit).
- **Host gate:** 259 checks. New: the backup and the note at a setlist's start; stock alone saving the copies over
  arr07/08.work, then the module installed again putting them back (with `arrbook.work` rewritten as 0.1.0 does); a
  write inside a LOAD in a setlist writing no copy; the BOOKS rows 7 and 8; two older checks now count the two writes
  of the give-back.
- **ot_emu, base 0.8.2 twin:** Songbook 0.1.0 (`84a8ba8a`) on book 2 with arrangement 1 named B2 ONE, then 0.2.0
  installed in place: still book 2, the menu title ARR B2:1:B2 ONE, book 1 empty and untouched, and B2 ONE back after
  book 2 to 1 to 2. A setlist playing: slot 7 holds the copy, ARR > BOOKS shows rows 7 and 8 by the book's own
  (empty) arrangements. Book switch 13,809,657 instructions (book 2 to 1: 7,994,970), the 20-cycle stress with no hang
  (evidence/performance.json).
- **The developer's MKI, flashed base 0.8.2, kept set Arr Rows, Smart Reload and Songbook 0.1.0, book 1's arrangements
  7 and 8 named SEVEN and EIGHT,** as the developer reported it, 1 December 2026: with `1c1d4549` in a trial, a setlist
  playing put its copies in slots 7 and 8 and BOOKS showed them (the developer asked to show SEVEN and EIGHT instead:
  done in `c8eb7186`); STOP and BOOKS brought SEVEN and EIGHT back. With `c8eb7186` in a trial: BOOKS during the
  setlist showed SEVEN and EIGHT (passed). A power cycle while the setlist played, then SAVE PROJECT: the slots showed
  the copies until the project's load, then SEVEN and EIGHT, which the save kept (passed: nothing lost).

`npm run test:procedure -- songbook --package public/octatrack-modules/songbook/0.2.0-experimental.mwrm --soak-seconds 90
--emulator <ot_emu> --twin <0.8.2 twin>` on `c8eb7186`, 1 December 2026: steps 1-10 passed (emulator rehearsal on the
twin, scripted pass, 90 s soak, cost at rest 0 points of the frame interrupt, put back).

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A power cycle in a setlist, then SAVE PROJECT with 0.1.0 kept | stock saves what its slots hold | the developer's MKI | arrangements 7 and 8 intact |
| Stock alone saved the copies over arrangements 7 and 8 | the module was not there | host gate | put back from arrNN.sl once installed again |
| A write inside a LOAD in a setlist | the mid-load save goes to stock's writer | host gate | no copy written |
| ARR > BOOKS during a setlist | it showed the copies | the developer's MKI, ot_emu | the book's own names |
| Update in place from 0.1.0 on book 2 | the record and arrbook.work from 0.1.0 | ot_emu; the developer's MKI (flashed 0.8.2, 0.1.0 kept on book 2, then Arr Rows, Smart Reload and Songbook `c8eb7186` kept) | book 2 and its arrangements kept, book 2 to 1 to 2 and a power cycle too (passed) |
| A setlist edited and ended, its songs from the open book's 7 or 8 | the backup must take the edit too | code: the edit is also written to arrNN.sl | not run on its own |
| The stock OS with no Songbook at all | the owner's exact case | not run | the project load restores the slots before a save, as with 0.1.0 |

## Faster book switches again (0.2.6), package `23bd88a6`

The first switch after a start or a load wrote the whole book left (book 1: 8 files and 8 backups), because the module
could not know what the files hold. That write now runs as ARR > BOOKS opens, stopped, once: the same writer, the same
files. A switch chosen while it runs follows it. A setlist started while it runs starts after it, and a switch
still waiting when a project load begins is dropped. Host checks: 362.

Emulator only (ot_emu, adapted, MKI panel, `--dsp --dsp-rt`), 23 December 2026, on a local combined base 0.8.11
(60fa89cf) and a copy of the developer's card: ten other modules, a project with eight named arrangements in book 1.
Not hardware evidence. Not tested on a unit: the test procedure, the CPU price.

- `try` over the kept 0.2.5 accepted at the first attempt; the restored set after a restart ran 0.2.6; `uninstall`
  accepted. MISSING MODULES stayed empty throughout.
- Executed ColdFire instructions: the job as the list opens 12.5 million; the first 1 to 2 after it 5.7 to 5.8 million
  (0.2.5: 20.6), every other switch 4.2 to 5.8 million (0.2.5: 5.6 to 6.0, 14.3 for the next 1 to 2).
- RIGHT 60 ms after the list opened: the switch was made after the job, 18.3 million for both. PLAY 60 ms after it
  opened: still playing 1.5 s later; stopped again, the next switch 5.8 million.
- A project load right after the list opened, also with RIGHT pressed first: the project came up on book 1, its
  arrangement files unchanged. A setlist started right after the list opened (YES, NO, RIGHT, YES, YES): it plays.
- After six switches only `arrbook.work` (where the project is) differed in the project's folder from the card before.
- Two runs of 10 cycles of PLAY, a switch while playing (STOP TO CHANGE BOOK), STOP twice, a switch: no hang.
- The five captures retaken: identical to 0.2.5's.

The same day on the next local combined base 0.8.11 (80cbb6d4), the same package and card: `try`, the restored set
after a restart, the switches, RIGHT and PLAY 60 ms after the list opened, a project load right after it opened (also
after RIGHT), the setlist start, both runs of 10 cycles and `uninstall`. Every screen is the same as on 755842f0, the
base between them, except the clock; the job 12.5 million instructions, the switches 4.2 to 5.8 million. The five
captures were not retaken.

25 December 2026, main with base 0.8.11 merged: the package builds to the same `23bd88a6`. The same nine runs on the
local release image cf0e6ea6 (0.8.11 with later base fixes): same results. One run, the project load, first broke off
in the test harness (its load call did not return in time) and passed when repeated from a fresh start.

By hand, reported by the developer: MKII, 24 December 2026, base 80cbb6d4 in RAM, package 23bd88a6 as a trial. The first
1 to 2 as fast as the next switches; RIGHT right after the list opens is followed after a short pause; PLAY right after
it plays on; a setlist starts; back in book 1 the arrangements and names are there. No times were taken.

**Kept on the author's MKII, 25 December 2026.** Package `23bd88a6` beside ten other modules, on the flashed local base
cf0e6ea6 (0.8.11 with later base fixes). Read over USB after a cold start: 11 of 11 modules, none missing, no new crash
record. Reported by the author, project ScRATCH: book 1 to 2 with RIGHT and back works, and book 1 has its arrangements
and names. After a Kit edit, a book change at once, SYNC TO CARD and a power cycle, the unit came back in book 2 with
its arrangement, and the edit was kept. In the emulator the same kind of restart opened book 1. The first switch
into each book after this start (1 to 2, then 2 to 3) was slower than the later ones, but bearable; then all were fast.
No times were taken.

**Test procedure on the same MKII, 25 December 2026 (289 s), run by the author's agent.** Package `23bd88a6`, revision
cb5d5e69b, the development build of base cf0e6ea6 (8d7eda73) in RAM, no other modules, ScRATCH, B16, Part 1.
- Passed: steps 1 to 4 and 6 to 10. 12 of 12 Part switches; no new crash record, no stall. All four Parts of bank B equal
  their state before the run, unsaved edits included.
- Soak: 2400 operations in 122 s. It made no pattern change (as in the runs of 0.2.3 and 0.2.4), so this soak does not
  cover changing patterns.
- Cost at rest, `device:price`: 0.1 points of the frame interrupt (29.0 to 29.1 %), CPU and both DSP cores 0.
- Step 5, the emulator rehearsal, was left out. Tried before, without the unit, it failed on this base: Part 2 did not
  become active at the first Part switch and a stall was recorded, with the emulator's DSP frames standing still. 0.2.5
  fails there the same way, and 0.2.6 passes on bases 80cbb6d4 and d324c269, so the module is not the cause. Not explained.

## Two guards for book 1 (0.2.5, 20 December 2026), package `35ea319a`

What changed, after the developer lost book 1 on their MKII (20 December 2026): a start with no set ran while book 2 was
in the slots, so stock saved book 2 over arr01-08, and the module's next switch then replaced book 1's backup with that
copy.

- SAVE PROJECT and RELOAD PROJECT write nothing when no project is open (no project directory): before, a SAVE seen with an
  empty project path wrote `arrlists.strd` to the card's root (ARRLIS~1.STR on the developer's card, 15 December 2026).
- On a start on book 1, if book 1's slots hold another book's names (at least 3 of them) and book 1's backup differs,
  the module goes to that book, marks book 1 damaged and shows `BOOK 1 LOST: OPEN IT`; opening book 1 brings it back
  from its backup. Leaving such a book 1 keeps the backup (`BOOK 1 BACKUP KEPT`) instead of overwriting it. An ordinary
  book 1 still writes its backup on the way out.

Host gate (`python3 verify.py`): 333 checks pass, among them the 20 December case (book 2's names in book 1's slots, a
different backup: the notice, the restore on opening book 1, the backup kept on leaving) and an ordinary book 1 whose
backup is still written.

ot_emu (adapted, MKI panel, development twin 46c30886 of base 0.8.2, package `35ea319a`; emulator, not hardware): the
UI captures used on the library page are byte-identical to 0.2.4's; the writer from book 1 to 2 costs 13,784,150
instructions (0.2.4: 13,782,211), book 2 to 1 9,005,691 (8,957,272); 40 writer runs in the stress plan without a stall.

On the developer's MKII (OS 1.40C), flashed base e05aee5b (0.8.6), by the agent: a 120 s and a 300 s RAM trial of
`35ea319a`, no crash, stall or freeze (the 120 s trial's rollback was not confirmed over USB; a power cycle returned the
kept 0.2.4). Then `35ea319a` kept in the developer's set of 9 (the first install-set failed on the frame counters left by
the trials, a power cycle and the retry passed); after the next power cycle the restore loaded Songbook at 37,300 bytes,
0.2.5's size, with no refusal.

By the developer on their MKII, as they reported: during the 300 s trial, books switch as before, book 1 and book 2 stay
different, an edit in a book survives a switch away and back, SAVE PROJECT then RELOAD PROJECT in ScRATCH2 comes back to
the same book and arrangement; neither notice appeared (the books were intact). Book 1's loss itself was not reproduced
on the unit: it would mean overwriting a real book 1.

#### Test procedure: songbook 0.2.5-experimental, 2026-12-21

Build: revision `0154ea0be6e2`, package `0.2.5-experimental.mwrm` SHA-256 `35ea319ae3984651b5f03fc1c288dce8ef11b59e4c38103950922527006ff433`. `npm run test:procedure -- songbook --package public/octatrack-modules/songbook/0.2.5-experimental.mwrm --share /tmp/mw-sb025.sock --emulator /Users/drossel/.cache/modwerk-songbook-emu/emu-adapted/ot_emu --twin /Users/drossel/twin-6627`, 436 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --procedure songbook` | logs/01-software.log |
| 2 | Beside every other module | contract | passed | `npm run modules:compat -- songbook` | logs/02-compat.log |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal (emulator) | emulator | passed: the development twin e8c97b339d1f3821 in ot_emu, not hardware evidence; Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs status --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-93679/share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-93679/share.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-21-0154ea0b/emulator/part-start.json`<br>`node scripts/device.mjs do inventory --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-93679/share.sock`<br>`npm run device:test -- --share /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-93679/share.sock --testing-entry /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-21-0154ea0b/emulator/device-test.md /Users/drossel/Projects/modwerk-sb025/public/octatrack-modules/songbook/0.2.5-experimental.mwrm`<br>`node scripts/device.mjs do inventory --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-93679/share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/mw-emu-93679/share.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-21-0154ea0b/emulator/part-start.json` | logs/05-emulator.log |
| 6 | Read the unit | unit | passed: Part 1 on E11: working = saved, saved once so that RELOAD works at the end; T5, T6 muted at the start, as step 10 leaves them | `node scripts/device.mjs status --socket /tmp/mw-sb025.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/mw-sb025.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-21-0154ea0b/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/mw-sb025.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/mw-sb025.sock --testing-entry /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-21-0154ea0b/device-test.md /Users/drossel/Projects/modwerk-sb025/public/octatrack-modules/songbook/0.2.5-experimental.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on E11: nothing to put back; working = saved | `node scripts/device.mjs test /Users/drossel/Projects/modwerk-sb025/public/octatrack-modules/songbook/0.2.5-experimental.mwrm --seconds 420 --socket /tmp/mw-sb025.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 64-67 --log /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-21-0154ea0b/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/mw-sb025.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-21-0154ea0b/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/mw-sb025.sock --out /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-21-0154ea0b/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' /Users/drossel/Projects/modwerk-sb025/public/octatrack-modules/songbook/0.2.5-experimental.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on E11: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/mw-sb025.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/mw-sb025.sock --start /var/folders/7w/c9jrjkp51jjdp_6nr6z41kcw0000gn/T/modwerk-procedure/songbook-2026-12-21-0154ea0b/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: the agent's 120 s and 300 s RAM trials of this package and its Keep on the flashed base e05aee5b, 20 December 2026 (above); the agent drove no keys in them | `npm run device -- test public/octatrack-modules/songbook/0.2.5-experimental.mwrm --seconds 300 --socket /tmp/modwerk-share.sock`<br>`npm run device -- install-set <the set of 9> --socket /tmp/modwerk-share.sock` | this section |
| 12 | Submitter's own stage | unit | done: the developer's checks during the 300 s trial (above) | | this section |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| SAVE or RELOAD with no project open | the new guard on the project directory | host gate (verify.py: `as_project_stored`, `as_project_reloaded` with an empty directory write nothing) | passed (host); not run on the unit |
| Book 1 overwritten by another book while the module was away | the new check at a start | host gate, the 20 December state | passed (host); not reproduced on the unit (it would overwrite a real book 1) |
| Leaving an overwritten book 1 | the backup must survive | host gate | passed (host): `BOOK 1 BACKUP KEPT`, backup unchanged |
| Leaving an ordinary book 1 | the check must not stop the backup | host gate (mark 0x40); the developer's switches on the unit | passed (host and unit) |
| SAVE then RELOAD PROJECT | the guarded paths with a project open | the developer, ScRATCH2, 300 s trial | passed (unit, as reported) |
| Kept, then a power cycle | the package restored from the card | the agent read the restore after the developer's power cycle | passed: Songbook 37,300 bytes, no refusal |

## Earlier records

Superseded procedure records, in Git history: package `8f9c50a6` (0.2.0, steps 1-10 on the 0.8.2 twin), `84a8ba8a`
(0.1.0, the first qualification) and the 24 November 2026 run on the beta base.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Switching books 1 to 16 and back, stopped | each switch writes 8 files and reads 8 inside stock's SYNC job, on the card task | the developer's MKI, builds 101941a7 to c5027552c | pass |
| LEFT/RIGHT in ARR > CHANGE while playing | stock's write job would stop playback | the developer's MKI, c5027552c | pass: refused with STOP TO CHANGE BOOK, nothing changed |
| PROJECT > CHANGE (load) on book 2, arranger mode | stock loads in two jobs; a return switch between them overwrote book 1 on an earlier build | the developer's MKI, 7b4329e6 (base 0.7.13) | pass: back on book 2 in arranger mode, book 1 intact |
| RELOAD PROJECT on book 2, arranger mode | stock re-applies arranger mode over book 1's slots before the return | the developer's MKI, 08d0833a (base 0.7.13) | pass: main screen and PLAY on book 2, book 1 intact |
| SAVE, edit, RELOAD on a book other than 1 | arr09+ need their own .strd copies | the developer's MKI, c5027552c | pass: the saved version came back |
| Power cycle on book 3 | the slots stay in battery RAM; the module must recognise them | the developer's MKI, c5027552c | pass: back on book 3 |
| FUNC + PLAY clear in the list, and its undo | stock's list clear sets no changed bit | the developer's MKI, 06f593e3 | pass: cleared stayed cleared, undo restored |
| A trial of another build over the kept one, switching during it | the kept copy came back with stale memory on an early build | the developer's MKI, 06f593e3 | pass: the kept copy reread its record |
| Beside USB AUDIO (installed with base 0.7.13) | both kept in one set, sharing the base | the developer's MKI, 08d0833a | pass: kept together, no crash, stall or freeze |
| Removing the module on book 1 | stock's next save writes the slots as arr01-08 | the developer's MKI, package 08d0833a removed on book 1, then a power cycle (an earlier build had left book 2 in book 1, the load fault since fixed) | pass: the stock arrangements were book 1's |
| An arr09+ file there but failing to open once | taken for a missing file, its empty slot was written back (owner's review) | host test (verify.py) | pass in the host test; not run on a unit |
| A reinstall or Undo between that failed read and the next sync | the module forgot the book was read only in part (owner's review) | host test (verify.py); on the MKI, `37f7e94f…`: distinct books 1 and 2 through a power cycle and a trial + Undo, each followed by a sync | pass on the MKI (both books as made); the failed read itself only in the host test |
| A sync on book 1 read only in part | stock's writer writes all 8 slots on a sync, the empty ones too | host test (verify.py), with stock's writer modelled as it works | pass in the host test; not run on a unit |
| Removing the module on a book other than 1 | stock would write that book into arr01-08 | README asks to step back to book 1 first | not run: documented limitation |
| A book file that does not read | must not be written back | host test (verify.py) | not run on a unit |
| A new project (ev_project_new outside a load) | must reset the books, not keep a load's return | host test (verify.py) | not run on a unit |
| A setlist's songs in the open book's arrangements 7 and 8 | the setlist borrows those slots | the developer's MKI (songs at 1:6, 1:7, 1:8), `214efe0e`/`1d576a3e` | pass: intact through a power cycle (lost on `26f14530`, fixed) |
| RELOAD during a setlist | stock refills slots 7 and 8 ~10 s into the reload | ot_emu reproduction; host test; the developer's MKI | pass on `fbb53513` and later (lost on `3382ca4f`, fixed) |
| Power cycle during a setlist | the slots keep the copies; no load hook reaches the module | host test (both); the developer's MKI | pass on `214efe0e`: back on song 2, songs intact |
| LOAD another project and back during a setlist | stock replaces the slots; its project directory names the last project until the load is over | host test; the developer's MKI | pass on `d80a49602` (package `8878af4a`): each project with its own setlists, A back on song 2 |
| An install while a setlist plays | fresh module memory, slots 7 and 8 not the book's | host test | pass in the host test; on the unit the install after each test ran without loss |
| An empty song in a setlist | stock takes the chain at once when it starts an empty arrangement | host test (slots emptied) | pass in the host test |
| Removing the module during a setlist | stock would save the copies into arrangements 7 and 8 | README asks to end the setlist first | not run: documented limitation |
| MKII | another panel and key layout | none | not run: no MKII |
| device:test / device:qualify lifecycle | install, Keep, Undo, removal on the scripted path | none | not run: the development base's RAM boot broke off over USB (18 and 23 November 2026); install, Keep and a trial + Undo were run by hand on the flashed base |

## Stock flows

Not tested on the unit. In the emulator, ARR > CHANGE with the module and book 1 behaved as stock: YES chose the
arrangement, NO left the list.

## Performance

`evidence/performance.json` (perf:audit, stamped on the source of package `47745c2a`): the dearest press, RIGHT in
ARR > BOOKS from book 1 to 2, 14,000,145 ColdFire instructions under ot_emu (twin 46c30886 of base 0.8.2; executed
instructions, not chip cycles) against a 26.6 M budget; 20 presses while playing (refused: STOP TO CHANGE BOOK) and 20
switches stopped with no hang. The switch's card work runs inside stock's SYNC TO CARD job on its card task. CPU price
on the unit: `evidence/cpu-price.json` (device:price, step 9 of the 6 December 2026 procedure).
