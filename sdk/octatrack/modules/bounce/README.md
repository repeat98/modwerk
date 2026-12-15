# Bounce In Place

Version 0.5.0 · by @seniorspiz · experimental: 0.5.0 passed the test procedure on one MKII in RAM, and its developer's own trials on the same unit, as reported; not yet run on an MKI ([TESTING.md](TESTING.md)).

## Overview

Bounce In Place records a track in place, the way bounce or freeze works in a DAW, without setting up the recorder's buffer, length and trigs by hand. It records the active track, and any other tracks you merge in, for exactly one pattern length (in per-track mode, the track's own length; merged tracks of different lengths, until their lengths meet), with their effects. When the take ends, the active track becomes a Flex or Static machine playing the take (BOUNCE TO, below): its FX are off, its AMP is stock's (HOLD and REL full, VOL and BAL centred), its LFOs no longer move it, its old trigs and locks are replaced by one trig on step 1, and the take is saved as a WAV (`B-T<track>-<bank><pattern>-<n>`, such as `B-T1-A01-1`) in the project's own `BOUNCES` folder and loaded into a Flex or Static slot that the track then plays, so the recorder buffer is free for the next bounce and the take reloads with the project once you save it. Each track reuses its own bounce slot of each kind while nothing else uses it, so rebouncing a track does not fill the slot lists. CLEAN BOUNCES deletes the bounces the project no longer uses. The other merged tracks are muted with stock's own mute. A Grain or synth track is bounced as it sounds, so its CPU is free once it plays the take as Flex. RESET TRACK turns any track back into a plain STATIC track. UNDO brings back what the last bounce or reset changed, until the next power cycle or project change.

Category: **system**. It rewrites a track's Part and pattern when the musician asks, and uses no effect slot, DSP code or knob.

## Controls

| Control | What it does |
| --- | --- |
| DOWN held, then REC | Opens BOUNCE for the active track. REC alone stays stock. |
| FUNC+PART > BOUNCE > BOUNCE T*n* | Opens BOUNCE for the active track, from the Part Edit window. |
| Trig keys 1-8, while BOUNCE is open | Add or remove T1-T8 from the merge. The active track always stays in. Stock TRACK keys keep working as stock, so BOUNCE sits beside Track Solo. |
| YES, while BOUNCE is open | Arms the take: it starts with the next pattern start. Refused, with the reason, when the pass is over 64 steps, T8 is merged or chosen while MASTER TRACK is on, a merged track's cue level is 0, or the recorder is busy. |
| LEFT or RIGHT, while BOUNCE is open | Switches this bounce between FLEX and STATIC (the window's third line, TRIG:MERGE <>:FLEX). |
| NO, while BOUNCE is open | Closes BOUNCE and changes nothing; cancels an armed or running take. |
| PROJ > MODWERK > SETTINGS > BOUNCE | Three rows. BOUNCE TO: FLEX (the default) or STATIC, what BOUNCE opens with. CLIP ATTACK: ON (the default) gives the bounced track AMP ATK 1, OFF leaves ATK at 0. FADE OUT: the recorder's FOUT for the take, 0.063 steps (the default), 0.125 or OFF. Every take records with FIN 0 and this FOUT, whatever the track's REC SETUP 2 says (that comes back after the take). Together they keep the loop point from clicking while step 1 keeps its attack. The base keeps the choices through a power cycle. |
| FUNC+PART > BOUNCE > RESET TRACK | Asks first, then makes the active track a STATIC track with a fresh project's settings (FX1 FILTER, FX2 DELAY, stock AMP, LFO, playback and recorder setup, its own slots), no trigs and no locks. Its length and scale stay. A Grain or synth track: pick STATIC in the machine chooser first. |
| After bouncing a Grain or synth track | The take is in, and a small popup reads TAKE RECORDED, CHANGE T*n* TO FLEX. Any key closes it; FUNC and SRC go straight on to the chooser. The bottom line then reads BOUNCED: T*n* PICK FLEX until you do. Pick FLEX for that track in the machine chooser: Bounce then makes it play the take. Until then the machine plays on unchanged. |
| FUNC+PART > BOUNCE > UNDO | Restores the last bounce's or reset's track: machine, FX, every page, slots, trigs, locks, and the merged tracks' mutes. A slot the bounce reused gets its old file back; a slot it took fresh is emptied again, so a machine track (Grain, FM Synth, Ungemach) plays only its own sound. |
| FUNC+PART > BOUNCE > CLEAN BOUNCES | Counts Bounce's own files (`B-T…` and `B…` WAVs and their `.ot` files) in the project's `BOUNCES` folder that no Flex or Static slot holds, that the saved project does not name and that UNDO does not need, and asks DELETE *n* FILES, YES: DELETE NO: KEEP. Nothing else on the card is touched. Save the project first: an unsaved project has no folder of its own. Other projects are not checked: a take that another project of the set loaded from this folder counts as unused and is deleted. |
| FUNC+PART > BOUNCE > SECURE BOUNCES | For projects bounced with 0.4.0, whose tracks play a recorder buffer (R*n* in the slot list) that every bank shares: counts the buffers holding a Bounce WAV that a Part of the current bank (working or saved) plays, asks, then loads each WAV into a Flex slot (one that already holds it, else the first free) and points those Parts at it. Run it in each bank, then save the project. |

BOUNCE shows the merge as inverted track names and on trig keys 1-8 (the active track red, merged tracks green, every other track you can tap yellow; T8 dark while MASTER TRACK is on, keys 9-16 dark, at full brightness in CHROMATIC too) until the take ends, then PRESS PLAY, WAIT or RECORDING ONE PASS, and at the end BOUNCED, SAVED AS with the file's name, or the reason it refused. While stock writes the WAV, its own screens show.

## Usage

1. Select the track to bounce into, then hold DOWN and press REC (or FUNC+PART > BOUNCE > BOUNCE T*n*).
2. Press trig keys 1-8 to merge other tracks in, then YES to arm; the take starts on the next pattern start.
3. When BOUNCE reads BOUNCED, SAVED AS, the track plays the take from a Flex or Static slot. Save the project to keep it; FUNC+PART > BOUNCE > UNDO goes back.
4. Bounce again as often as you like: the track's slot is reused. When the set is done, save the project, then FUNC+PART > BOUNCE > CLEAN BOUNCES removes the takes nothing uses.

### Quick tutorial

1. Select the track to bounce into with its TRACK key, here T1.
2. Hold DOWN and press REC: BOUNCE opens with T1 inverted and its trig key red.
3. Press trig key 2 to merge T2 into the take, then YES to arm it; press PLAY if the sequencer is stopped.
4. After one pattern pass BOUNCE reads BOUNCED, SAVED AS with the WAV's name: T1 plays the take as a Flex machine (or Static, after LEFT or RIGHT) and T2 is muted. Save the project to keep the link.
5. To go back, FUNC+PART > BOUNCE > UNDO.

## How it works

Every piece of work runs on a key press, once a step while a take is armed, or as a card job, never every frame or sample ([Keep the ColdFire cheap](../../../../docs/module-guides/README.md#keep-the-coldfire-cheap)).

| Step | Where it runs |
| --- | --- |
| Check: audio tracks only, the pass fits RLEN (64 master steps), MASTER TRACK and T8, the merged tracks' cue levels, the active track's recorder is free | key press |
| Keep the active track's 12 recorder bytes, to put them back after the take | key press |
| One track: set its recorder's source to itself. Several: send the merged tracks to CUE for the take and record CUE | key press |
| Set the length to the pattern's (or the track's) and arm for the next step 1 | key press |
| Record, on the instrument's own tempo, scale and length | stock's recorder |
| See that the take ended | the UI tick, a few compares, only while armed |
| Light trig keys 1-8 with the merge: the panel shows stock's steady LED bytes XOR its timed bytes, so Bounce writes the timed bytes for keys 1-8 as its colours XOR stock's steady bytes, with their countdowns at 0, and puts stock's back when the window closes | the UI tick, only while BOUNCE is open or armed |
| Snapshot the active track's Part bytes, its whole pattern record (trigs, locks, conditions, 2,330 bytes) and the mutes, for UNDO (module memory, not stock's shared undo buffer); a cancelled take leaves the last UNDO as it was | one bounded edit, at the take's end |
| Make the active track a Flex machine playing the take, FX1 and FX2 off, one trig on step 1 at full length; mute the merged tracks; restore the CUE routing (only the cue bits it set: mutes changed during the take stay) | one bounded edit |
| Save the take as a WAV in `<project>/BOUNCES/` (made with stock's folder call the first time): stock's SAVE THIS RECORDING past its naming keyboard, a name that is free, and stock's done callbacks. SAVE SAMPLES TO is set to PROJ DIR for the calls that build a path, and put back straight after each | stock's card job after the take |
| Pick the slot (the track's own bounce slot of that kind when nothing else uses it: every bank's working and saved Parts and every pattern's sample locks are checked; else the first free one) and load the WAV there with stock's assign, then point the track at it | a key-press-sized scan, then stock's load job |
| SECURE BOUNCES: per buffer, stock's assign loads the WAV into a Flex slot; then the current bank's Parts are written through stock's Part paste (working) and with their battery-backed copy (saved) | key press, then one load at a time, a tick each |
| CLEAN BOUNCES: list the project's `BOUNCES` folder, drop the files a slot holds or `project.strd` names, ask, then delete one file per UI tick | key press, then one card call a tick |

It has no code in the frame interrupt (no detour, no `rests` hook), so there is nothing for `ev_in_use` to rest. Its UI tick compares its phase and returns while BOUNCE is closed. It contributes its BOUNCE row to the base's `ot_part_menu` table.

## Compatibility and limitations

- Audio tracks only. MIDI tracks are refused.
- Merging several tracks uses CUE for the take, so the cue outputs carry the merged tracks while it records. The main outputs are untouched.
- `key:DOWN+REC` and `key:TRIG@BOUNCE` are declared in `compatibility.uiClaims`. Keys arrive through the base's shared `module_key` bus, so Bounce patches no stock key site. On stock, DOWN held + REC only toggles GRID RECORDING as REC alone does (emulator, TESTING.md); with Bounce, REC alone stays stock.
- With MASTER TRACK on, T8 carries the mix of T1-T7, so T8 cannot be a bounce destination then and is refused.
- Seen in the emulator (TESTING.md): CUE and SRC3 = the track both carry a track after its FX. The pattern's trig and lock layout is mapped. Still open: the same on a unit, Studio mode cue, MAIN TO CUE, and whether a take follows the track's LEVEL.
- Bounce deletes files only through CLEAN BOUNCES, after its YES, and only its own names in the current project's `BOUNCES` folder (never `<set>/AUDIO/BOUNCES/` or anything else). UNDO leaves the WAV on the card.
- When no slot of the chosen kind is free (or Flex memory is full), the take stays in the track's recorder buffer as in 0.4.0 and BOUNCE says why: the next bounce of that track then needs a free slot.
- SECURE BOUNCES changes only the current bank, because only its Parts have stock's paste and battery-backed copy: run it once in each bank. It secures the file each buffer is assigned to; when a buffer was recorded over after its bounce without being saved, the slot gets the saved WAV, not what the buffer plays (not tested).
- A track reuses its slot only while no other Part (working or saved, any bank) and no sample lock uses it; a slot also named in a saved Part gets a fresh slot instead.
- The trig key lamps are written in stock's timed LED bytes for keys 1-8 only while BOUNCE is open or armed, and patch no stock site. Another module that lights trig keys 1-8 at the same moment would be overdrawn until BOUNCE closes; none does today.
- 0.4.0 ran on one MKII (development twin, RAM only): bounce, merge and RESET TRACK, each undone; its developer saved, reloaded and power cycled a project with bounces. CPU: nothing measurable at rest; about 6 points of the frame interrupt while a take records (TESTING.md). Not yet run on an MKI.

### What 0.5.0 does and does not do yet

Its limits ([TESTING.md](TESTING.md)):

- **Static timestretch.** STATIC's SRC SETUP shows TSTR (AUTO after a bounce) as Flex does; that a Static take follows a tempo change has not been heard on a unit yet.
- **A full card.** When the WAV can't be written (stock shows its own error, or no answer comes within 30 s), BOUNCE reads NOT SAVED: TAKE IN BUFFER / SAVE IT IN AUDIO EDITOR until you press a key. The track still plays the take from its recorder buffer: free some space, then save it from the Audio Editor (AED) before a power cycle empties the buffer.
- **Where the WAV goes.** Always `<project>/BOUNCES/`, whatever SAVE SAMPLES TO says, so bounces stay with their project and out of the set's shared AUDIO pool. The project records it as `BOUNCES/<name>.wav`. A project that was never saved has no folder yet; its bounces go to `<set>/AUDIO/BOUNCES/`. PROJECT > SAVE TO NEW copies the `BOUNCES` folder into the new project, so the takes come along.
- **The WAV needs a project save.** The file is written at once, but the project names it only after you save the project, as with stock's SAVE THIS RECORDING. A power cycle before that leaves the WAV on the card and the buffer empty.
- **Passes over 64 master steps.** RLEN counts at most 64 master 16ths (4 bars at 1X), so a longer pass is refused with PASS OVER 64 STEPS.
- **Trig key lamps.** In TRACKS mode keys 1-8 show the merge: yellow to tap, the bounced track red, merged tracks green; stock's running light still blinks the key it passes for up to 1/60 s. In CHROMATIC the keys keep stock's keyboard layout and only the bounced track's key turns red (author's unit, 6 December 2026; the emulator showed the merge colours): tapping a key still merges its track, and the window's T1-T8 row shows which are merged.
- **Modwerk machines.** A Grain or synth track is bounced as it sounds; only the machine chooser switches a track off one (the base runs the machine's own leave), so you pick FLEX there yourself after the take, and STATIC before RESET TRACK.
- **Merged lengths.** The take runs until the merged tracks' passes meet (2 bars and 3 bars: 6 bars). Past 64 master steps it takes the longest pass instead, and the window reads PASS *n* (LONGEST). In PER TRACK mode the bounced track's length becomes the take's, at 1X.
- **Cue levels.** A merged track records at its cue level, so one at 0 is refused (T*n* CUE LEVEL IS 0). Other cue levels are taken as they are.
- **The loop point.** The take plays once per pass and starts again on step 1. A take recorded while the pattern plays starts in the middle of whatever rings across step 1: with CLIP ATTACK OFF that start clicks, and a rebounce records the click into the next take. The recorder's shortest fade-in (FIN 0.063) also removed it but softened the kick on step 1, so Bounce uses ATK 1 instead (author's unit, 6 December 2026).
- **Recording with the sequencer stopped.** YES shows PRESS PLAY; the take starts with the next pattern start once the sequencer plays. STOP during the take cancels the bounce.

## Tests and measurements

See [TESTING.md](TESTING.md).

## Authorship and licences

Design and code by @seniorspiz, MIT (LICENSE). Track Solo's LED level handling and Stem Rec's recorder window are the nearest patterns; no code is taken from them. The stock addresses and the recorder mailbox word come from octabam's FREE LOOP adapter and firmware notes; the stock text call and the per-step lock index are as Pattern Sample Locks (twwwy) uses them, written anew here. The recorder length, end-of-take and pattern length findings come from Sam Banks' RLEN PLEN notes in octabam and from octabam's firmware notes (Bryan T, Tim Hastie).

## Screens and audio

Captured in the emulator from package `548dd85d` (MKII panel, [media/capture.json](media/capture.json)); no audio is published.

| Screen | What it shows |
| --- | --- |
| [media/ot-select.png](media/ot-select.png) | BOUNCE for T1, with T2 merged, to FLEX |
| [media/ot-recording.png](media/ot-recording.png) | RECORDING ONE PASS |
| [media/ot-bounced.png](media/ot-bounced.png) | BOUNCED, SAVED AS with the WAV's name |
| [media/ot-undo.png](media/ot-undo.png) | FUNC+PART > BOUNCE: BOUNCE TRACK, RESET TRACK, UNDO, CLEAN BOUNCES, SECURE BOUNCES |
| [media/ot-clean.png](media/ot-clean.png) | CLEAN BOUNCES asking before it deletes |
| [media/ot-settings.png](media/ot-settings.png) | PROJ > MODWERK > SETTINGS > BOUNCE (captured before the CLIP ATTACK and FADE OUT rows; to recapture) |

## Develop

- Edit `bounce.c`, then `python3 sdk/octatrack/modules/bounce/generate.py` writes `unit.s` (`--check` fails when it is stale).
- Hear it: `npm run module:dev -- bounce` builds it and tries it on your unit over USB; `--watch` does that again on every save.
- Check it: `npm run module:doctor -- --draft bounce`.
- Measure the first build that runs: `npm run device:price -- <draft .mwrm>`.
