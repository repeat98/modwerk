# Songbook

128 arrangements per project, as 16 books of 8, every one an ordinary stock arrangement file, and 16 setlists of up to
16 songs from any book, played one after the other without a gap. OS 1.40C, MKI and MKII.

## Overview

Songbook has two modes. In **book mode** the arranger plays the open book's arrangements as stock does. In **setlist
mode** it plays a setlist's songs, from any book, one after another. A setlist starts from the SETLSTS page and ends
when you press YES on an arrangement in ARR > BOOKS with the transport stopped; while it is on, the Part box on the main screen shows the
setlist's name instead of the Part. The arranger menu's title shows which mode is on: `ARR B2:3:NAME` is book 2,
arrangement 3 and its name; `STL:GIG:2:NAME` is the setlist GIG, its song 2 and that song's name.

Stock keeps 8 arrangements per project, in `arr01.work` to `arr08.work`. Songbook makes them book 1 of 16
books of 8: book 2 is `arr09` to `arr16`, book 3 `arr17` to `arr24`, and so on up to book 16, `arr121` to `arr128`.
In ARR > BOOKS, with the transport stopped, LEFT and RIGHT step to the book before or after,
and BOOK 2 (and so on) shows at the screen's top right; the list shows the new book's names at once. Inside a book, every stock arrangement function works as usual: edit, ARR SAVE,
RELOAD, COPY, CLEAR, chaining and playback.

The Octatrack's own code writes and reads every one of these files, so they are stock arrangement files in every
byte. A project saved with the module opens on a unit without it with book 1 as it was, and an arrangement from a
later book can be moved into book 1 on a computer by renaming its file (`arr37.work` to `arr03.work`, say).

A setlist plays songs from any book in a chosen order. Songbook keeps its songs in memory and plays them through
two of the open book's arrangement slots, 7 and 8, chaining each to the next with stock's own CHAIN, so each song
follows the last without a gap. While a setlist plays, the main screen shows it: the setlist's name in the Part box,
the song's place (`|≡ 2/6`) under it, and the next song's name after the playing song's last row.

## Controls

| Where | Keys | What it does |
| --- | --- | --- |
| ARR > BOOKS, stopped | RIGHT | Write the current book to the card, then load the next one (up to 16) |
| ARR > BOOKS, stopped | LEFT | The same, to the book before (down to 1) |
| ARR > BOOKS, stopped | A trig key | The same, straight to that book (trig 1 to 16) |
| ARR > BOOKS, playing | LEFT / RIGHT | Nothing changes; it says STOP TO CHANGE BOOK |
| ARR > BOOKS | CUE + YES | Add the arrangement under the cursor to the end of the open setlist (B2 5 ADDED TO LIST 3) |
| ARR > BOOKS, stopped | CUE + LEFT / RIGHT | Move the arrangement under the cursor one place up or down in its book |
| Arranger menu | SETLSTS (stock's CHAIN, replaced) | Open the setlists page |
| SETLSTS page | LEFT / RIGHT | The setlist before or after (1 to 16) |
| SETLSTS page | A trig key | That setlist |
| SETLSTS page | UP / DOWN | Move the cursor |
| SETLSTS page, stopped | YES | Start the setlist from the song under the cursor (PLAY then plays it) |
| SETLSTS page | CUE + LEFT / RIGHT | Move the song under the cursor up or down |
| SETLSTS page | FUNC + PLAY | Take the song out of the setlist (the arrangement stays in its book) |
| SETLSTS page | FUNC + REC / CUE + FUNC + REC | Copy the song / the whole setlist |
| SETLSTS page | FUNC + STOP | Paste after the cursor |
| SETLSTS page | FUNC + YES | Name the setlist (stock's name editor, 15 characters) |
| SETLSTS page | NO | Close it |
| Main screen, arranger mode, a setlist playing | hold CUE, press YES | Show the setlist: the playing song ▶, the next one >; UP/DOWN move the cursor, YES makes the song under it the next one at once; releasing CUE closes it |
| Main screen, arranger mode, a setlist stopped | hold CUE, press YES | The same window; YES on a song, then CUE released: the setlist restarts from that song, and PLAY plays it |
| ARR > BOOKS, a setlist on, stopped | LEFT / RIGHT / a trig key | Shows another book's arrangements to add from with CUE + YES; the setlist stays on and nothing is loaded |
| ARR > BOOKS, a setlist on, stopped | YES | Ends the setlist (songs edited while it played are written to their own files), opens the book shown and chooses that arrangement |
| A setlist playing | FUNC + PATTERN (MKII: FUNC + ARR) | Refused with STOP TO LEAVE SETLIST: stop first |
| A setlist stopped | FUNC + PATTERN (arranger mode off, then on) | Pattern mode keeps the setlist waiting: CUE + YES is stock's there and no song is chosen. Arranger mode on again comes back into it on the same song; stock's arranger starts it from the top |

A book never used starts as 8 empty arrangements. Each book comes back on the arrangement you last chose in it (a
book not visited yet on arrangement 1), with the list's cursor on it; after a power cycle or a project load every book
but the one in use starts on arrangement 1 again. Switching writes only the arrangements
that changed, through stock's own card job for them, with no SYNCING or NOW SAFE TO EJECT! message. After switching on
or loading a project, Songbook saves the book you are in once, as you open ARR > BOOKS with the transport stopped. If
you choose another book meanwhile, it opens right after. Edits to the
project and its banks stay in memory until your own SYNC TO CARD or SAVE PROJECT, as without the module. Without a
project loaded it says NO PROJECT; while the card is busy, CARD BUSY. If an
arrangement file does not read, it says BOOK FILE ERROR, that arrangement shows empty, and its file is left as it is
unless you edit that arrangement.

## Usage

1. Stop the transport.
2. Open ARR > BOOKS. MKII: ARR, then BOOKS. MKI: FUNC + PATTERN switches arrangement mode on, FUNC +
   BANK opens the arranger menu, then BOOKS.
3. Press RIGHT or LEFT, or a trig key. The label at the top right shows the book, for example BOOK 3.
4. Choose one of its 8 arrangements as usual.

### Setlists

1. In ARR > BOOKS, put the cursor on an arrangement and press CUE + YES: it is added to the open setlist (LIST 1 at
   the bottom right). Add songs from any book this way.
2. Open SETLSTS in the arranger menu: the setlist, its songs as `book.arrangement NAME`. Move them with CUE +
   LEFT/RIGHT, take one out with FUNC + PLAY, name the setlist with FUNC + YES.
3. Put the cursor on the first song, press YES, close the menu with NO, and press PLAY. Each song is followed by the
   next; the last ends as any arrangement ends.
4. CUE + YES on the main screen shows the setlist. While it plays, YES picks the song to come next (never the one
   playing); stopped, YES picks the song under the cursor (the one it is on included), and the setlist starts again
   from it once CUE is released.
5. YES on an arrangement in ARR > BOOKS (stopped) ends the setlist and opens that book on it. Opening ARR > BOOKS
   alone ends nothing: LEFT and RIGHT only show the other books, to add songs from with CUE + YES. Pattern mode (FUNC + PATTERN) only pauses
   it (stop first): back in arranger mode, you are on the same song. Until 0.2.1, CUE + YES in pattern mode
   chose a song with the arranger off, and with per-pattern tempo on stock wrote its first-row tempo into the pattern.

### Quick tutorial

1. In ARR > BOOKS, press RIGHT: BOOK 2, with 8 empty arrangements.
2. Choose arrangement 1, open the editor and add a few rows.
3. Back in ARR > BOOKS, press CUE + YES on it: it goes to setlist 1.
4. Press LEFT: BOOK 1, your original arrangements. Add one of them with CUE + YES too.
5. Open SETLSTS, press YES on the first song, close the menu with NO and press PLAY: book 2's song, then book 1's, without a gap.
6. Stop, open ARR > BOOKS and press YES on an arrangement of book 1 to end the setlist.

## Compatibility and limitations

- **Setlists borrow the open book's arrangements 7 and 8.** While a setlist is active, slots 7 and 8 hold copies of
  setlist songs, and nothing writes them to the book's files; ARR > BOOKS still names rows 7 and 8 by the book's own
  arrangements. Before a setlist starts, the module copies the book's own arrangements 7 and 8 into `arrNN.sl` files
  and notes in `arrlend.work` what the setlist's copies look like. If the module was not there to stop it (a trial
  ended by a power cycle, the module removed) and stock saved those copies over arrangements 7 and 8, installing
  Songbook again and opening that project puts them back from `arrNN.sl`; anything else saved there in between is
  kept. A copy edited there without the module but not renamed still counts as a copy, and the backup comes back
  over it. Still, **end a setlist (YES on an arrangement in ARR > BOOKS) before removing the module.**
- **Edits during a show** are written to each song's own file when the setlist ends (YES on an arrangement in ARR > BOOKS, stopped).
  A RELOAD or a power cycle drops edits not yet written, as stock does for unsaved changes. A song renamed while a
  setlist plays keeps its old name.
- **A project comes back into its setlist.** LOAD and RELOAD PROJECT return to the setlist saved with the project
  and start it from its first song, as a show starts; a power cycle (a power cut on stage) returns to the song that
  was playing. The Part box shows the setlist while it comes back. Without the module the
  project opens on book 1.
- **Changes to stock flows (only while the module is installed):** the arranger menu reads BOOKS for CHANGE and
  SETLSTS for CHAIN (CHAIN itself is replaced: a two-song setlist does its job, across books too); the menu's title
  reads `ARR B2:3:NAME` (book, arrangement, name) or, in a setlist, `STL:<setlist>:<song no>:<song name>`; the
  arranger rows' chain line reads `>` and the next song's name; while a setlist plays, the main screen's Part box and
  pattern line show the setlist instead of the Part and the pattern. CUE + YES on the main screen is taken only while a
  setlist is in use (stock does nothing with it there).

- **Takes:** LEFT and RIGHT in ARR > BOOKS (stock does nothing with them there), the top right corner of that list
  for the label, and stock's arrangement writer, which it steps into at its entry: on book 1 stock writes arr01 to
  arr08 exactly as always, on another book that book's 8 files are written instead. For setlists: the arranger menu's
  CHANGE and CHAIN entries (their names, CHAIN's routine and icon), the operands of the menu title's index and format
  and of the arranger rows' chain line (pointed at the module's own text; stock's strings stay untouched), CUE + YES
  and CUE + LEFT/RIGHT in ARR > BOOKS, and CUE + YES on the main screen while a setlist is in use. No other module or base
  hook uses these sites (`npm run modules:compat`).
- **A change to a stock flow: LOAD PROJECT and arranger mode.** Stock's LOAD (PROJECT > CHANGE) opens a project in
  pattern mode, while RELOAD keeps the mode. With the module, a project that was left (switched, synced or saved) in
  arranger mode opens in arranger mode again, after its book and arrangement are restored; one left in pattern mode
  opens as on stock. Why: a project of songs is reopened to play them, and the developer asked for it. Instead
  considered: leaving it to the musician (FUNC + PATTERN after every load). The module turns arranger mode on with
  stock's own routine (FUNC + PATTERN's) and never off. Only while the module is installed. Checked beside it: RELOAD,
  and a project left on book 1.
- **Stopped only.** A switch writes and reads the card through stock's own card job, which the module posts only
  stopped.
- **A project comes back where it was left.** A power cycle keeps the book in use (the Octatrack keeps its
  arrangements in battery memory). LOAD PROJECT returns to the book and arrangement of the last switch, SYNC TO CARD
  or SAVE PROJECT, and RELOAD PROJECT to those of the last SAVE PROJECT, as stock does for its own files: the module
  keeps them in `arrbook.work` (and `arrbook.strd`). Stock first loads book 1; once stock's load has finished, one card
  job of the module's reads where the project was left and switches as LEFT/RIGHT do (and starts its setlist). Loading
  another project, stock names the new project only once its load is over, so that job comes after the whole load. Without the module a project opens on
  book 1.
- **Switch back to book 1 before removing the module.** Without the module, stock's next save writes whatever book is
  in its 8 slots into arr01 to arr08. Leaving book 1 always keeps a backup of it (`arr01.bak` to `arr08.bak`, stock
  files too), and so does that first save as ARR > BOOKS opens. Arriving at book 1 loads that backup and writes it back into arr01 to arr08.
  If a save without the module put another book over book 1, Songbook shows BOOK 1 LOST: OPEN IT once it is back:
  open book 1 and it returns from its backup. It can tell only if that other book has at least 3 named arrangements.
- **Saved with the project.** SAVE PROJECT copies arr09 to arr128 to their `.strd` copies as stock does for arr01 to
  arr08, and RELOAD PROJECT copies them back. SAVE TO NEW copies every book, the setlists and where the project was left into
  the new project.
- **Battery RAM:** 20 bytes at 0x100f8f10 (sdk/machines/octatrack/battery-ram.json) remember which book the slots
  hold, whether it was read in full, and whether slots 7 and 8 hold a setlist's songs (and which song plays).
- **Memory:** about 98 KB, most of it the setlist's songs (16 arrangements).

## Tests and measurements

See [TESTING.md](TESTING.md). The OS 1.40C addresses and how they were found are in [RESEARCH.md](RESEARCH.md).

## Authorship and licences

Original module by Andrey Sidorkin, MIT (LICENSE). No firmware, stock code or stock data is included.

## Screens and audio

![ARR > BOOKS on book 1](media/ot-books-list.png)

![CUE + YES in ARR > BOOKS adds the arrangement to the open setlist](media/ot-books-added.png)

![The SETLSTS page](media/ot-setlists-page.png)

![The main screen while a setlist plays: its name in the Part box, its place on the pattern line, the next song on the chain line](media/ot-setlist-main.png)

![CUE + YES on the main screen: the setlist, the playing song and the next one](media/ot-setlist-window.png)

Emulator captures (ot_emu), not the unit. No audio: the module makes no sound.

## Develop

- Hear it: `npm run module:dev -- songbook` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- songbook`, and `python3 -B sdk/octatrack/modules/songbook/verify.py` for the host gate.
- Before you write ColdFire code: the traps in sdk/octabam/AGENTS.md, and docs/OCTATRACK_API.md for the hooks a module can use.
