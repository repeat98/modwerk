# LFO Sidechain testing

Everything here ran in the emulator (`ot_emu`, MKII, OS 1.40C) from 30 December 2026, except two runs on an Octatrack reported by another developer (next section). **The author has not run it on a unit.** Version 0.1.0-experimental, package 264 bytes of code and data, module `2b06a392`.

## On an Octatrack, reported by @jonathanwardle1992-beep

Their MKII, OS 1.40C, 1 January 2027, this module at `b418e330c` with Trig Mute, Slow LFO and RLEN PLEN, on development base `a77086df` with the power-up fix of #3309 and #3319. Reported in [#3319](https://github.com/repeat98/modwerk/pull/3319#issuecomment-8290674995); not repeated by the author.

| Case | Result |
|---|---|
| Install | installed; TR1 to TR8 show on LFO SETUP |
| TR1 to TR8 saved on T1, spread over A01, B01 and P01, then one restart by RAM boot with A01 open | all kept, read from memory; the base put the module back by itself |

It was not a power cycle, which returns to the flashed base.

**Played on 2 January 2027,** reported in [#3319](https://github.com/repeat98/modwerk/pull/3319#issuecomment-8294396565): this module at `89a5065e7`, loaded as a test on the same base by RAM boot, 124 BPM. Kick on T1 at steps 1, 5, 9 and 13, a steady tone on T4, T4's LFO 1 on AMP VOL, MULT 16X, SPD 64, DEP 100. T1's AMP VOL was at its lowest.

| T4 LFO 1 TRIG | T1 | LFO starts at steps, two bars each |
|---|---|---|
| ONE, for comparison | on | 1 |
| TR1 | on | 1, 5, 9, 13 |
| TR1 | muted | 1, 5, 9, 13 |

They heard the tone's volume move once on every kick, and a recording of T4 showed one swell a bar with ONE and four with TR1, muted or not.

| Processor cost, playing | Frame interrupt |
|---|---|
| `device:price`, three 8-second readings, LFO on ONE | +0 points; CPU -0.1 |
| Module loaded, LFO on ONE | 28.0 % |
| Module loaded, one LFO on TR1, read separately in the same way | 28.4 % |

No frames were skipped.

## The LFO, on the stock OS with this module's code in place (no DSP cores)

Trig flags and LFO positions were read every 6 ms or less.

| Case | Result |
|---|---|
| T2's LFO on TR1; trigs on T1 and T2 | starts on T1's trig only, one cycle, then stops |
| T2's LFO on TR2, beside one on stock ONE | the two behave the same |
| TR1 to TR8, each on another track's LFO | each follows its own source |
| A hit in mid-cycle | restarts |
| T1 muted with FUNC + T1; T1 silenced by a solo on T2 | keeps firing |
| STATIC source with an empty slot | fires |
| Conditions 2:2, FILL (off) and 1ST | fires only on passes where the trig plays |
| Trig count 4; micro timing +12 and -12 | 4 starts about 31 ms apart; at the shifted times |
| Trigless trig after a sample trig, and with none since PLAY | fires; does not fire |
| Trigless lock | does not fire |
| T1 played by hand (TRIG 9), stopped and playing | fires |
| Stock's eight modes on 24 LFOs, 1.26 s from PLAY, with and without the module | identical at every reading |
| Bank A (T2's LFO on ONE) to bank B (TR1) while playing | TR1 counts from T2's first trig in bank B. Stock FREE in its place waited the same way |
| Pattern A01 (Part 1, ONE) to A02 (Part 2, TR1) while playing | the same; with T2 also on step 1, the very first hit counts |
| Part 1 to 2 (TR1) and back by hand while playing | TR1 counts at once |
| A scene that locks SPD1 of T2's LFO on TR1 from 64 to 127, crossfader B, A, B | the cycle is 258, 136 and 258 ms; one cycle a hit throughout |
| The in-use check | finds a TR value in the current bank at once and in any other bank within 128 calls; answers 0 after a whole pass without one |

`verify.py` repeats the core of this with trigs played by hand: 14 checks, all pass. A copy with a wrong source address fails 8 of them.

## On a development base with the DSP cores running (`9c07f49a84d45532`)

Installed over USB, TR1 set with knob D, then 1.2 s of PLAY with T1 trigs on 1, 5, 9 and 13.

| Case | Result |
|---|---|
| LFO Sidechain alone | T2's LFO runs one cycle on T1's hits at 500 and 1000 ms |
| Beside Mute Modes 0.2.5, Trig Mute 0.1.0, Slow LFO 0.1.0 and LFO View 0.1.1 | the set installs with no crash or stall logged; the same result |

LFO View ran at its defaults only. With LFO Sidechain, Mute Modes, Trig Mute and Slow LFO installed, their own features in use:

| Case | Result |
|---|---|
| T1 muted, with MUTE MODE at 0 to 3 (the setting's word written directly, not in PERSONALIZE) | T2's LFO starts on each of T1's trigs in all four |
| T1's step 5 muted with Trig Mute | no start on step 5; starts on step 9 |
| T2's LFO at MULT 1/2X | starts on T1's trigs, 32 times slower than at 16X |

Sound, with LFO Sidechain alone: a kick sample on T1 (steps 1, 5, 9 and 13) and a steady tone on T2 (step 1), T2's LFO 1 on AMP VOL, MULT 16X, DEP 100. The audio was read from the emulator as numbers; nobody listened.

| Case | Result |
|---|---|
| TR1, 4 s of PLAY | T2's level rises to about four times its resting level, falls to almost nothing and settles, on each of T1's hits |
| Stock ONE in its place | the same movement on T2's own trig only; T2 is level on T1's other hits |
| T1 muted with FUNC + T1 | T1 is silent; T2 still moves on each of its trigs |
| RTRG at 49 on T1 | T1 repeats; T2's LFO starts once a trig, not once a repeat |

The runs on the stock OS place the module's code at `0x47f80000` by hand. With FLEX samples playing, stock clears that memory after about 1.3 s, also with the module's detours taken out, and the emulator then halts. So every sound result above comes from the installed package, which the base keeps in its own memory and which did not halt.

## The package, on a development base (`9c07f49a84d45532`, no DSP cores)

| Case | Result |
|---|---|
| Install over USB | accepted, no crash or stall logged |
| Knob D | stops at TR8, and turns back; the label reads TR8 |
| No TR value in the project | the LFO code is stock's |
| A TR value set, then cleared, three times | the hook is in after 8 ms, and out after about 1.75 s |
| Removed with TR7 in use | stock's code, label and range are back; the next turn gives SYNC HALF |
| Installed again | accepted |
| Power cycle, with a test package that only widens TRIG to 88 values | values 8 and up became SYNC HALF in banks A and B; a SAVE then wrote that to the card |

## Many TR values at power-up (no DSP cores)

TR1 to TR8 values were written into the battery copy of the current bank's working and saved Parts, then the emulator was power-cycled (`--cs1-in`). Every track had a FLEX machine.

| Case | Result |
|---|---|
| Today's base, 1, 63 and 64 values | the bank comes back; each value is now SYNC HALF |
| Today's base, 65 and 192 values | the base refuses the bank: every Part reads STATIC, its settings gone |
| The same 65 with the module in the saved set | the same: the bank is refused before modules are back |
| The official OS without a base, 1 value | the bank is refused in the same way |
| After a refused start, power-cycled again at once | the bank is back, with SYNC HALF: the first start had fixed the values |
| After a refused start, a step edited and the bank changed, then power-cycled | the bank is still empty |
| After a refused start, PROJECT > RELOAD | the saved project is back, with this module's values only if the card holds them |

With a private test base that lets TRIG 8 to 15 through while this module is in the saved set (not proposed or released yet):

| Case | Result |
|---|---|
| Widened only while the current bank is restored, as for Trig Mute and RLEN PLEN | 192 values survive in the current bank; bank B, read from the card a little later, still becomes SYNC HALF |
| Widened until just before the modules are reinstalled | 192 values survive in the current bank, and TR1 to TR8 in bank B |
| The module removed first | as today: 1 value becomes SYNC HALF, 65 make the base refuse the bank |

## Stored values on the stock OS without the module (no DSP cores)

One second of PLAY with eight neighbouring values on the eight tracks' LFO 3, compared with the same run on FREE: the other LFOs' states and the 256 bytes after the LFO area.

| Values | Result |
|---|---|
| 8 to 15 (TR1 to TR8) and 16 to 47 (reserved) | nothing else changed, no halt |
| 71 to 78 (never used) | three bytes after the LFO area differ |

## Not tested

On an Octatrack:

- TR2 to TR8 as the source, and LFO 2 and 3.
- Cost with many LFOs on TR at once, up to 24.
- Trig conditions, micro timing, trig counts and trigs played by hand on the source.
- Pattern, Part and bank changes while playing.
- A real power cycle, which needs a flashed base with #3309 or #3319. Only a RAM-boot restart has been done.
- An MKI.

Anywhere: a STATIC sample's sound, a pattern or bank change on the base itself, LFO View's display in use, Deja Vu and other modules beside it, and long use.
