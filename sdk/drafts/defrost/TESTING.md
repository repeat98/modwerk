# Defrost testing

Everything below was run on one Octatrack MKI, OS 1.40C, over USB, by the author (Andrey-Sidorkin) listening and an agent reading the unit's RAM. Each package ran as a 120 s trial in RAM, never kept. "Heard" means the author's ears; "read" means a RAM read over the developer link.

## Host gate

`python3 -B verify.py`: 29 checks pass (STOP, the 0.3 s ramp, PLAY, the 20 s and 4 s holds, Part and bank changes, a taken FB, garbage state, the generated unit).

## On the unit

Builds: development twin of base 0.8.2 (`46c30886`, booted to RAM) and the flashed base 0.8.2 (`24e480c4`).

- **Where the values live (read, twin).** With T1's DELAY at FB 20, VOL 30, BASE 40, WDTH 50, LOCK on, the frame record showed those values at +26/+28/+30/+32 and LOCK at +52; the live lane and the scene output held the same.
- **STOP, STOP, STOP without Defrost (heard, twin):** cuts a frozen echo at once. Defrost leaves it to stock.
- **Writing only the frame record (heard, twin):** no audible change; stock rebuilds it every frame. Hence the lane and the scene output are written too.
- **Turning LOCK off at the end of a fade (heard, twin):** the last repeat came closer. Defrost leaves LOCK alone.
- **FB falling gradually over 3 s, 6 s, or on a cubic (heard, twin):** sounded the same as a single drop; most of the loop goes in the first repeats.
- **A single drop at STOP (heard, twin):** 115, 105, 95 and 85 each too long, 60 kept (build `ea0fd6984`, flashed base) (an earlier "90 ends in two repeats" was the Part change); a 0.1 s ramp still clicked at times, 0.3 s chosen. PLAY froze the echo again as before.
- **Part change in an arrangement, T1 DELAY → LOFI in the new Part, no trig on T1 there (heard and read, twin):** stock keeps DELAY running (record FX2 id 8) but applies the new Part's values at once. The echo broke off after about two repeats; with Defrost holding every DELAY value on both pages (read in the lane and records) it still broke off the same way, and with T1's VOL the same in both Parts. Not fixable from the module; that code was dropped.
- **Build `cd2ea3903` on the flashed base (heard):** STOP fades the frozen echo smoothly; PLAY freezes it again.
- **Build `db753d9da` on the flashed base (heard):** the same Part change now ends after one repeat (FB 0 on the running DELAY); STOP still fades smoothly.
- **Part change to a Part with DELAY on T1 too (heard and read, twin, build `e0d67bb50`):** the same values in both Parts, yet the echo still ended after about two beats: stock breaks it off on any Part change. Hence one rule for every Part change: FB 0 for 4 s.
- **A value left behind (read, twin):** a trial rolled back during a 20 s Part hold left FB 122 in T1's lane across Part changes, while the Part itself still held 127 (seen on the screen); it was gone later. Hence the short holds.

## Stock flows

- **Pattern contents (seen, flashed base, project copy):** T1 in pattern 1 (step 1 trig, step 2 trigless) and pattern 2 (empty) unchanged after an arrangement run with STOP, PLAY and two Part changes, first without Defrost, then with it (7 fades).
- **An unexplained change (reported, flashed base):** after an earlier trial on the developer's own project the author found trigless locks and a new trig on T1 in two patterns, and a tempo change entering the arrangement. Defrost writes only FX2 values in RAM, never pattern memory or the tempo; the A/B run above did not reproduce it. Cause unknown.
- Saving and loading projects, Parts and patterns, scenes, recording, MIDI: not tested.

## Performance

`npm run device:price -- --write` on the development twin `46c30886`, the author's own project playing a pattern in pattern mode, 8 s per reading: at rest frame interrupt -0.3 points and CPU meter -0.4 (noise), re-measured on the final build `ac38a4f68`; price 0 % of a frame (`evidence/cpu-price.json`). Each UI tick reads the transport, the Part and eight FX2 ids and writes only when a fade starts or ends.
