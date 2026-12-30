# Independent LEVEL CC

On a MIDI track, double-tap SRC. The left pane displays LEVEL CC, its current OFF/CC assignment, and PUSH. Press/release LEVEL without turning it. Turn LEVEL or use UP/DOWN to select OFF or CC0–127. YES confirms; NO cancels. Changing page, track or project closes the selector without confirming it. Pressing and turning LEVEL does not open it.

On ordinary MIDI parameter pages, a bare LEVEL turn sends its assigned CC on the active track's current channel. Live value movement uses the incoming panel delta directly, matching stock audio-track LEVEL. Only the CC-number selector divides quarter-detents for precise assignment. It is live control only: no new parameter-lock or LFO lane. OFF is the default. Audio tracks, menus, editors, native confirmation/notification windows, held trigs, FUNC+LEVEL and CUE+LEVEL keep their stock handling. The normal MIDI-page LEVEL field uses the same centered number, tick marks and narrow filled bar as an audio track. It stays visible while idle and follows the selected track; no CC/value popup is opened. OFF retains the native MIDI placeholder. A disabled MIDI channel sends nothing. Values clamp at 0–127; repeated movement against a limit sends nothing more.

Each project keeps eight independent assignments and last LEVEL values, shared across its banks and Parts. A bank/Part change uses that bank/Part's native channel; it never reapplies defaults. Files are saved by the stopped profile service, never by the encoder callback. Changes during playback wait for the existing stopped autosave. Value-only autosaves stay quiet so that a native saved notification does not interrupt a sweep. Assignment/name saves keep their normal confirmation. Save to New carries the current cached assignments and values with the names, including unsaved edits from a protected template.

The optional LCC1 extension occupies bytes 2600–2619 of the existing CRC-checked MIDI4 profile. A profile that has never used LEVEL retains zero padding there and serializes exactly as before, so an old pending journal's profile CRC still matches. The reader validates encoded assignments and values. No native bank bytes or reserved native parameters are used. This feature does not require INIT.

The selector draws over the stock frame through the existing draw callback and consumes its own panel events. It creates no stock window, callback or pointer into module storage; removal simply removes the overlay and handlers. It takes a clean LEVEL press only in MIDI SRC SETUP. The base's ordinary encoder callback supplies turns. No new stock patch is added. The LEVEL build has a separate reviewed authored-copy list because the compiler's generic copy helper changed with the new 8-byte fields; unchanged copy guards, stock ownership checks and the strict stock-free scan still apply.

Older module versions can read the name profile but do not understand or preserve the optional LEVEL extension when they rewrite it. Do not run INIT in a temporary trial, or downgrade with an unfinished transaction. Keep backups of complete projects; Undo restores code, not completed project edits or transmitted MIDI.

The current level value is this controller's last saved value, not feedback from an external instrument or another CC control. Selecting an assignment, loading a project and changing track transmit no CC. The first turn sends the new value; another source controlling the same CC may have changed the receiver's value meanwhile.

## Checks and receiver mapping

`python3 -B sdk/drafts/midi-cc-slots/test_level.py` exercises the real controller and profile engine with files: OFF, independent tracks, channel 16 and disabled channels, CC0, upper/lower values, modifier/menu pass-through, confirm/cancel and press-turn, changing context, stopped autosave, reload, banks, protected-template copy, project isolation and an unchanged legacy recovery CRC. These are host checks, not rendered UI or physical MIDI evidence. Native emulator checks and the exact candidate identity are recorded in FOLLOWUP_0.0.26.md and the versioned evidence. On 10 December 2026, the developer reported successful 0.0.26 LEVEL control, Keep, power-cycle restoration, pattern selection and step entry; see evidence/hardware-functional-0.0.26-2026-12-10.json.

Build the opt-in candidate with `build_runtime.py --profile --project-template --current-base --shared-bank-events --canonical-names --level-cc --output <private-package> --receipt <private-receipt>`. The historical flags without `--level-cc` still reproduce the tested 0.0.21 package.

`verify_level_native.py --emulator <ot_emu> --main <private-standard-MAIN> --binding <private-exact-base-binding> --work <private-fixture-folder> --output <new-private-output>` drives actual panel keys/turns and reads the resulting UART/framebuffers. The disposable work folder must contain package.mwrm, receipt.json and candidate-card.private.img, seeded with that package through MWST and a native TEST/TRIAL project. The emulator must expose the read-only `midi-tx` command returning UART0 TX hex. No call, code patch, parameter write or profile injection is used during this check. The adapter's stock RTOS gates must pass separately. Raw captures and card/firmware inputs stay private.

The native page layer can retain its last SETUP object after the window closes, and it stays unchanged under stock prompts. The adapter checks the five native window descriptors as well as the layer. Captures read the actual composed frame pointer at 0x400b9710; the emulator’s default LCD dump precedes runtime draw overlays. These two observations are covered by the context regression and native capture driver.

TRIG1 is valid key code zero. A zero pending-release sentinel must be tested before comparing a key, or every TRIG1 event is swallowed. The host regression exercises all unrelated keys before/after the selector; native checks select pattern 2 then pattern 1 and toggle step 1 through panel input.

The native verifier requires the exact binding for its MAIN fixture and checks it against the module target. A newer SDK checkout can target a different base/pool address; using that pool to search an older fixture can miss a correctly restored module.


## Local 0.0.26: visible SRC SETUP assignment

The unused left pane shows **LEVEL CC**, the track's **OFF / CC000–CC127** assignment and **PUSH**. Press LEVEL to choose its controller in the existing selector; YES confirms and NO cancels. It is an informational field, not another edit mode or a replacement for native CHAN/BANK/PROG/INIT/NAME cells. Stock windows keep their input handling. No extra MIDI output or storage-format change is introduced.

The 37,524-byte candidate is `8b74edc3e0b243626a08eee08e863b394daff8ffd8343198fa4945a0d8ca9b17`, with a 32,532-byte image, ABI 8, 23 sites/copies and 42 hook words. Nine real-controller/profile/adapter host cases cover OFF, assigned values, CC0/127, cancel, track changes and the prior trig/rate behavior. Three name and eight bank-load regressions pass. Twenty local-site tests, TypeScript, focused lint, stock-free/guard/ownership and host loader lifecycle checks pass.

Native captures show OFF/PUSH and then CC074/PUSH on base 0.8.3 after the normal save notice clears. Actual panel input also passes the earlier pattern-1/MIDI-step-1, response, UART and illustration checks. DSP/frame interrupts are disabled. This 7 December emulator record predates the developer’s 10 December functional hardware confirmation; chip timing and independent runtime-identity readings were not captured; this is not a port to SDK base 0.8.5. The previous 0.0.25 pin is retained as level-trig-repair-build.json. Evidence: evidence/level-setup-0.0.26.json and media/capture-level-setup.json.

## Ableton and MIDI mixer levels

Assign LEVEL to the CC that your receiver uses for level, or map a free CC to a track/instrument volume fader in Ableton Live. In Live, enable Remote for the receiving MIDI input and use MIDI Map to assign the volume fader while turning LEVEL. [Ableton documents mapping a volume fader this way](https://help.ableton.com/hc/en-us/articles/360000038859-Making-custom-MIDI-Mappings).

This is a general-purpose CC assignment: the same control can target a hardware MIDI mixer's level, pan or send, an instrument parameter, or another CC destination. CC7 is a useful choice when the receiver implements MIDI channel volume; use the receiver's actual mapping rather than assuming every device uses it. The value is 0–127 on the active Octatrack MIDI track's channel. The display is the last controller value, not an audio meter or receiver feedback.

## Verified base 0.8.6 pairing

On 11 December 2026, read-only USB IDENTIFY/inventory plus a matching 15-package MWS1 digest verified the exact 0.0.26 package running on base 0.8.6. The current local admission pin now names that identity; package bytes and hash are unchanged. The developer reported the functional checks on an MKII using 0.8.6. Earlier native emulator captures remain correctly labelled 0.8.3. See the dated pairing evidence for full hashes, attribution and limits.
