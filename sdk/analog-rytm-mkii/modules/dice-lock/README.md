# Dice Lock

Random movement that rides on your knob. An Analog Rytm MKII mod by @chevyone, version 0.1.0-experimental, for OS 1.74.

## Overview

Hold any knob on a sound page and turn LEVEL. Turn right for steps that jump, left for steps that glide. The further you turn, the wider it swings around the knob.

While you hold, it keeps rolling, a new bar every time. Let go when you hear one you like and it stays. Then play the knob as usual: the movement follows it.

On TUN the notes keep to the pattern's PAD SCALE. It's all normal p-locks in your pattern.

![The DICE LOCK window on FLTR's frequency: four squares to the right, STEPPED.](media/window-stepped.png)

## Controls

| Do this | And |
| --- | --- |
| Hold a knob + turn LEVEL | Right: STEPPED. Left: SMOOTH. Centre: off. |
| Let go of the knob | Keeps the bar you hear. |
| NO while holding | Undo this hold. |
| YES + press the knob | Roll again at the same depth. |
| NO + press the knob | Take DICE LOCK off: the locks you had before come back. |
| TRACK menu > PAD SCALE | On TUN, every value keeps to the pattern's scale and key. |

Works on the SRC, SMPL, FLTR, AMP and LFO pages. Up to eight parameters keep their own dice at once, each following its own knob. LEVEL moves two clicks a square, and the centre takes four to leave, so it's easy to find again.

## Usage

Hunt for a bar while it rolls, keep it, then ride it with the knob. Five minutes on one track:

### Quick tutorial

1. Play a pattern with a synth sound and open FLTR.
2. Hold the cutoff knob and turn LEVEL a few clicks right: the DICE LOCK window shows STEPPED and the cutoff jumps on every step.
3. Keep holding until a bar grabs you, then let go: it stays. Turn the cutoff knob: the whole movement moves with it.
4. Set TRACK menu > PAD SCALE, then on SRC hold TUN and turn LEVEL left: a gliding melody in the scale.
5. Back on FLTR, hold YES and press the cutoff knob for new dice; hold NO and press it to take DICE LOCK off.

![DICE LOCK on TUN.](media/window-tun.png)

## Compatibility and limitations

Built for OS 1.74 on the Modwerk base. It patches no stock site: it listens to the base's key, encoder, tick and draw events and to the sound pages' info. It takes knob held + LEVEL on the sound pages, NO while its window shows, and YES or NO held + a knob press.

- On TUN the notes are counted from the knob's middle with the trig playing its own note, so a trig with a note of its own can land outside the scale. CHROMATIC uses every semitone.
- Locks keep the scale they were rolled in. After you change PAD SCALE or the key, YES + knob (or a new hold) rolls them in the new one.
- SMOOTH on TUN glides between the notes, so the slide passes through notes outside the scale; each step lands on one in it.
- SRC's TUN and SMPL's TUN each keep to the scale on their own; with both rolled, their sum can leave it.
- SMOOTH uses the step's parameter slide, so every locked parameter on that track glides on those steps.
- DICE LOCK fills every step with a lock, adding lock trigs on empty steps. If the pattern's lock memory runs out, the window says LOCK MEM FULL!
- After a power cycle or a pattern change the locks stay, but they no longer follow the knob, and YES and NO + knob no longer reach them. A ninth parameter takes the slot of the oldest, whose locks stay but stop following.
- Tried on 16- and 64-step patterns and on a track at its own speed (2X); other speeds are not tried yet.
- The window shows on the sound pages a module adds (sample-layer's SMPL, lfo-rnd's LFO) but not on sample-layer's ENGINE list or lfo-rnd's LFO RND page, which aren't parameters. On a knob that can't be p-locked (sample-layer's TRANSIENT knobs) the window stays shut and LEVEL does what it always does.

## Tests and measurements

Runs on the author's MKII from RAM over the development link, the last one with this pull request's package: the window, rolls, YES and NO + knob on two parameters, TUN in the pad scale and the locks put back byte for byte, beside sample-layer, lfo-rnd, quick-velocity-aftertouch-assign and ctrl-all too; the locks survived a project save and power cycle byte for byte. CPU on the unit's own timer: about 0.04 % with eight parameters following, about 3.5 % while a knob is held. [TESTING.md](TESTING.md) has every result and what is not tested yet.

## Authorship and licences

Original work by @chevyone, with Claude Code: no code, samples or tables from any instrument; the scale intervals are music theory. GPL-3.0-or-later ([LICENSE](LICENSE)). The thumbnail is original art; the screenshots are the author's captures of the Rytm's screen ([media/LICENSE.md](media/LICENSE.md)).

## Screens and audio

- [The window on FLTR's frequency](media/window-stepped.png), STEPPED.
- [The window on SRC's TUN](media/window-tun.png).

No audio recordings yet.
