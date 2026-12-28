// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import octatrackReleaseDays from '../../sdk/machines/octatrack/base-releases.json' with { type: 'json' }

/** The base firmware releases the Base firmware page's changelog and the News page show, newest first per machine. */
export type BaseChange = { area: string; detail: string; note?: string }
export type BaseRelease = {
  version?: string
  title: string
  /** The release's note in changelog/, named after the day it was written. */
  note: string
  noteLabel?: string
  changes: BaseChange[]
}
export type BaseMachineId = 'octatrack' | 'rytm' | 'zoom' | 'digitakt-ii'
export const BASE_MACHINE_NAMES: Record<BaseMachineId, string> = { 'digitakt-ii': 'Digitakt II', octatrack: 'Octatrack', rytm: 'Analog Rytm', zoom: 'MS-70CDR' }

const releaseDays: Record<string, string> = octatrackReleaseDays.releases
/** Each release's UTC day, in the changelog's order (newest first): the Octatrack's recorded release day
 * (sdk/machines/octatrack/base-releases.json) when it has one, else the day its release note was written. A note can be
 * written before an older release ships, so no release is dated before the one listed after it. */
export function baseReleaseDays(machine: BaseMachineId, releases: readonly BaseRelease[] = BASE_HISTORY[machine]) {
  const days = releases.map(release => (machine === 'octatrack' && release.version && releaseDays[release.version]) || release.note.slice(0, 10))
  for (let index = days.length - 2; index >= 0; index--) if (days[index] < days[index + 1]) days[index] = days[index + 1]
  return days
}

export const BASE_HISTORY: Record<BaseMachineId, [BaseRelease, ...BaseRelease[]]> = {
  'digitakt-ii': [
    { version: '0.2.1', title: 'See how hard the sound chip is working', note: '2026-12-10-digitakt-ii-load',
      changes: [{ area: 'Status', detail: 'See average DSP load and the busiest audio block alongside the CPU meter.' }] },
    { version: '0.2.0', title: 'Try modules over USB', note: '2026-12-09-digitakt-ii-usb-stack',
      changes: [{ area: 'Modules', detail: 'Sync modules over USB MIDI and save them to the +Drive.' },
        { area: 'Startup', detail: 'Hold SETTINGS while switching on to start once without the kept modules.' }] },
  ],
  octatrack: [
    {
      version: '0.8.13', title: 'No sync notice after a base update', note: '2026-12-26-octatrack-no-sync-notice',
      changes: [
        { area: 'Startup', detail: 'The Octatrack says MODULES LOADED after a base update, no longer SYNC FOR ALL MODULES. Sync once all the same: Sidechain Compressor, Analog BD, Output Matrix, CC Map, Recorder Loop and USB Audio stay off until you do.' },
        { area: 'Effects', detail: 'With Sidechain Compressor installed, the new BBD Delay, Cassettebox, E-Verb, Grainbox, Loopbox, Tuned Comb and Verberation need this base to fit on as many tracks as without it.' },
      ],
    },
    {
      version: '0.8.12', title: 'Room for four delays and reverbs on FX2 of T1 to T4, and of T5 to T8', note: '2026-12-25-octatrack-fx2-delay-memory',
      changes: [
        { area: 'Effects', detail: 'Module delays and reverbs find delay memory on all four FX2 slots of T1 to T4, and of T5 to T8. Until now it stopped at three. A dear one can still run out of DSP time first.' },
        { area: 'Effects', detail: 'With Sidechain Compressor installed, that holds for every delay and reverb module but Air Chorus. Several fell to two there.' },
        { area: 'Effects', detail: 'Module effects that a Part change, pattern change or project load brings in together start one after the other within 3 ms, no longer all in the same instant.', note: '2026-12-25-octatrack-effect-starts' },
      ],
    },
    {
      version: '0.8.11', title: 'Part changes no longer stop the sound, and heavy sets lose fewer notes', note: '2026-12-24-octatrack-effect-start-check',
      changes: [
        { area: 'Sound', detail: 'Changing the Part, bank or pattern while playing could start a delay or reverb in memory that was still in use, and the sound stopped for good. That no longer happens.' },
        { area: 'Effects', detail: 'When a project or a Part has one module effect too many, only one stays dry and a box names it.' },
        { area: 'Effects', detail: 'An effect you pick that finds no room now says what is full, and on which track.' },
        { area: 'Sound', detail: 'Notes stay whole after an audio frame that came too late. Before, such a frame could stop the sound for good. It can still click.', note: '2026-12-24-octatrack-skipped-frame' },
        { area: 'CPU FULL', detail: 'FM Synth, SYNTIZ, Cx Osc, Grain, Amiga or Ungemach goes in as the first synth even beside samples on the other seven tracks. You no longer have to let the pattern play first.', note: '2026-12-25-octatrack-pick-without-playing' },
        { area: 'CPU', detail: 'A note start the CPU guard has to drop now plays slightly late instead of being lost. CPU IS BUSY names the tracks that keep losing sound. MACHINES OFF says the module machines stay silent until you stop.', note: '2026-12-24-octatrack-cpu-guard' },
        { area: 'CPU', detail: 'Parameter locks, scene locks and 16-bit stereo samples take less of the CPU.', note: '2026-12-24-octatrack-lighter-loops' },
        { area: 'CPU', detail: 'Analog BD takes less of the CPU, and so does Output Matrix while OUT CFG is on MATRIX.', note: '2026-12-24-octatrack-write-lease' },
        { area: 'CPU', detail: 'After a heavy project has run late for a while, the wait that protects the sound starts on time again.', note: '2026-12-24-octatrack-late-frames' },
        { area: 'Sync', detail: 'Updating several effects that your tracks use no longer ends in “busy” on every try. The screen says what the Octatrack waits for before it saves the set.', note: '2026-12-24-octatrack-large-syncs' },
        { area: 'Sync', detail: 'You can sync again while the last set still waits to be saved to the card.', note: '2026-12-24-octatrack-sync-while-saving' },
        { area: 'Sync', detail: 'A module can no longer be refused as “busy” on every try, even after a restart, because of a chance value in memory.', note: '2026-12-22-octatrack-loader-false-busy' },
        { area: 'USB Disk', detail: 'Leaving USB DISK MODE no longer freezes the Octatrack while the computer still has the card open. Eject the card on the computer first all the same.', note: '2026-12-23-octatrack-usb-disk-freeze' },
        { area: 'MIDI clock', detail: 'A busy Octatrack no longer stops playing while the MIDI clock it follows is still running.', note: '2026-12-24-octatrack-late-midi-clock' },
        { area: 'MIDI clock', detail: 'The tempo stays steady when a computer sends MIDI clock over USB to a heavy project.', note: '2026-12-24-octatrack-usb-clock-tempo' },
        { area: 'Undo', detail: 'Pressing the key again after you paste or clear a track, a Part or an SRC page always brings back what was there.', note: '2026-12-24-octatrack-undo-lfo-scenes' },
        { area: 'Startup', detail: 'If you press PLAY right after switching on, the pattern no longer plays without its modules. When MODULES LOADED shows, press PLAY again.', note: '2026-12-22-octatrack-play-before-modules' },
        { area: 'Modules', detail: 'Analog BD, Sidechain Compressor and Output Matrix can be removed or replaced at once, even after a long session.', note: '2026-12-22-octatrack-module-removal' },
        { area: 'Arranger', detail: 'Adding a row to a full arrangement no longer overwrites the next one.', note: '2026-12-22-octatrack-parts' },
        { area: 'Parts', detail: 'Pasting a track, a Part or an SRC page first checks that its machines and effects fit. If they don’t, your Part stays as it was.', note: '2026-12-22-octatrack-parts' },
        { area: 'Kits', detail: 'Kits keeps its memory after switching on with a project that fills most of the sample memory. Restart once after updating the base.', note: '2026-12-22-kits-memory-at-power-up' },
        { area: 'Mini Verb', detail: 'Mini Verb 0.3.0 and 0.3.1 fit on as many tracks beside Sidechain Compressor as 0.2.3 did.', note: '2026-12-22-miniverb-beside-sidechain' },
        { area: 'CPU FULL', detail: 'If a machine or effect would fit without the USB Audio stream, the message now tells you how to make room.', note: '2026-12-21-octatrack-cpu-full' },
        { area: 'Base updates', detail: 'The base takes less of the space an update may use, which leaves room for later fixes. Nothing changes in how you play.', note: '2026-12-24-octatrack-base-room' },
      ],
    },
    {
      version: '0.8.10', title: 'USB Audio reconnects and saved modules at startup', note: '2026-12-20-octatrack-usb-audio-order',
      changes: [
        { area: 'USB Audio', detail: 'When Windows asks for its USB descriptors, the next sync presents MIDI before Audio again to help the browser reconnect.' },
        { area: 'Startup', detail: 'If the card is busy or playback starts early, the Octatrack keeps checking for your saved modules. Effects and menus can return without a USB connection.', note: '2026-12-20-octatrack-restore-idle' },
        { area: 'Flex', detail: 'Machines that use the Flex sample list keep the slot you pick. AED opens the editor for that slot.', note: '2026-12-18-machine-flex-pool-aed' },
      ],
    },
    {
      version: '0.8.9', title: 'Missing modules never names one your project did not use', note: '2026-12-19-octatrack-missing-unknown-fx',
      changes: [
        { area: 'Missing modules', detail: 'An effect slot whose module your project never recorded reads UNKNOWN FX and its number, not a module you never installed. The site offers nothing to add for it.' },
        { area: 'Startup', detail: 'CX OSC, Amiga and Grain tracks keep their settings at power-up. With Trig Mute or RLEN PLEN installed, muted trigs stay muted and PLEN stays PLEN.', note: '2026-12-19-octatrack-base-data-safety' },
        { area: 'USB Disk', detail: 'Leaving USB DISK MODE no longer empties the data modules keep per project, so the next save keeps it.', note: '2026-12-19-octatrack-base-data-safety' },
      ],
    },
    {
      version: '0.8.8', title: 'Send longer MIDI bursts and try effects again after Undo', note: '2026-12-18-octatrack-usb-midi',
      changes: [
        { area: 'USB MIDI', detail: 'Longer bursts can queue while the previous send finishes. Incoming notes arriving at the same time stay in order.' },
        { area: 'USB Disk', detail: 'The Octatrack clears old disk replies when the computer selects the same USB configuration again.', note: '2026-12-18-octatrack-usb-reconfiguration' },
        { area: 'USB Audio', detail: 'Older Linux hosts can find the audio channels when USB MIDI is enabled. MIDI keeps its interface numbers.', note: '2026-12-18-octatrack-usb-audio' },
        { area: 'Effects', detail: 'After Undo, trying an effect again brings it back to empty slots that still name it in the active Part.', note: '2026-12-18-octatrack-effect-retrial' },
      ],
    },
    {
      version: '0.8.7', title: 'Update effects on your tracks and sync effects together', note: '2026-12-16-octatrack-effect-handles',
      changes: [
        { area: 'Module sets', detail: 'Each set can hold up to 48 modules, up from 24. USB Audio counts as one. Sync checks that the current and new modules fit in memory during the change.', note: '2026-12-16-octatrack-set-limit-48' },
        { area: 'Audio', detail: 'Syncing a large set or letting unused modules go idle leaves more time for audio processing.', note: '2026-12-16-octatrack-large-set-timing' },
        { area: 'Sync', detail: 'Two effects that prefer the same number can now load together when another number is free. Effects already used by your Parts keep their numbers.' },
        { area: 'Tracks', detail: 'Leave an effect on its track when you update it. The track goes dry briefly, then the effect returns with its settings. To remove an effect, take it off the track first.', note: '2026-12-11-octatrack-update-effects-in-use' },
        { area: 'Compressor', detail: 'With Sidechain Compressor installed, a COMPRESSOR saved on the original OS could open with MON on and silence the track. It now clears that stale setting.', note: '2026-12-13-octatrack-sidechain-precheck' },
        { area: 'Card', detail: 'If a write fails halfway through saving your modules, the set file keeps its length. The log shows where the save stopped.', note: '2026-12-09-octatrack-save-failure-record' },
        { area: 'Sample editor', detail: 'Slice actions can scan a whole loop for peaks and keep their page open when the tempo changes.', note: '2026-11-21-octatrack-sample-peak-read' },
        { area: 'Controls', detail: 'Modules can draw their own parameter icons and respond to knob turns on audio tracks and in LFO SETUP.', note: '2026-12-12-octatrack-knob-turned-lfo-setup-store' },
      ],
    },
    {
      version: '0.8.6', title: 'A pattern you played keeps its CPU answer, and cleaner Part changes', note: '2026-11-30-octatrack-pattern-stock-cache',
      changes: [
        { area: 'CPU', detail: 'A pattern you have played keeps what the base measured on it for ten minutes. Back on it, stopped or right after a pattern change, a module pick gets the answer it got while the pattern played, not the cautious estimate from its trigs. Other trigs, another Part, a project load or a set change start it afresh.' },
        { area: 'Effects', detail: 'A reverb or delay that comes back with a Part or bank change gets its own buffer. Before, it could share one with another track’s effect, and both smeared or rang until one changed effect.', note: '2026-12-01-octatrack-part-change-shared-buffer' },
        { area: 'Audio', detail: 'Fewer clicks at a pattern change to another Part with notes on the first step, when the Part holds module machines such as FM Synth or Amiga.', note: '2026-12-03-octatrack-part-change-click' },
        { area: 'LFO', detail: 'The LFO SETUP dial reaches every destination your installed modules add, even one high up the list, and a module can add up to four. A number no installed module uses shows -- and does nothing. Before, a Part saved with such a number could make the LFO write into the next track’s settings. By jonathanwardle1992-beep.', note: '2026-12-06-octatrack-lfo-destination-reach' },
        { area: 'Effects', detail: 'A removed effect’s FX page reads MISSING. Before, a track still showing it could draw the old page, and turning a knob there could call code that was no longer installed.', note: '2026-12-04-octatrack-removed-effect-page' },
        { area: 'CPU', detail: 'Module machines that write to their engine each frame (Analog BD among them) cost less of every frame: the base no longer repeats the same safety check at the end of each write. By Zac-Kyoti.', note: '2026-12-05-octatrack-lease-end-recheck' },
        { area: 'CPU', detail: 'A module that takes over parts of the FM machines’ engine, such as CX OSC, costs nothing while no FM machine is in use.', note: '2026-12-04-fm-take-events-rest' },
        { area: 'Effects', detail: 'Effects whose DSP code uses more than the base’s first four features can now load and play. By Zac-Kyoti.', note: '2026-12-05-octatrack-ledger-feature-masks' },
        { area: 'Modules', detail: 'Mute Modes 0.2.5 can be installed beside this base; sets with 0.2.2 to 0.2.4 keep working.', note: '2026-12-03-octatrack-base-admits-mute-modes-0-2-5' },
        { area: 'Boot screen', detail: 'The Octatrack shows MODWERK at boot and while it installs a base. Before, it showed the version of the last base installed from the card, so a base updated over USB could name an older one. PROJECT > MODWERK > STATUS shows the version.', note: '2026-12-08-octatrack-boot-name-modwerk' },
        { area: 'Reports', detail: 'A module knob with a very long range can no longer freeze the screen, and when the screen does freeze, a shared diagnostics record says where it got stuck.', note: '2026-12-02-octatrack-knob-step-freeze' },
      ],
    },
    {
      version: '0.8.5', title: 'The same CPU answer right after a pattern change', note: '2026-11-29-octatrack-pick-after-pattern-switch',
      changes: [
        { area: 'CPU', detail: 'Right after you change patterns, a module pick is judged by the new pattern, not by the last few seconds of the one before. A pick no longer says CPU FULL and then goes through a minute later.' },
        { area: 'CPU', detail: 'While PATTERN IS BUSY has a module machine paused, the base no longer misreads how busy the pattern is, so the pause no longer lifts and comes back every few seconds. It pauses the machine whose pause frees the most first.' },
        { area: 'Reports', detail: 'Diagnostics say what a refused pick was judged by (the load, the room and the line), and which tracks a PATTERN IS BUSY pause silenced and why.' },
        { area: 'Effects', detail: 'A Part or Kit change while playing gives every track its new effects at once. Before, a track with no trig in the new pattern kept the old effect, played with the new Part’s knobs and scenes, so a reverb setting could come out as bitcrush.', note: '2026-11-29-octatrack-part-switch-effects' },
      ],
    },
    {
      version: '0.8.4', title: 'Twice the room for modules, and clearer answers from MODULES', note: '2026-11-27-octatrack-module-pool-2-mib',
      changes: [
        { area: 'Modules', detail: 'Modules share 2 MiB instead of 768 KiB, so a large set installs whole, and one module may hold up to 256 KiB of code and data. The room comes from sample memory: Flex machines and recorders have 1.5 MB less, about 9 seconds of stereo audio.' },
        { area: 'Effects', detail: 'An effect can change its DSP code with a program knob while it plays, switching between two audio frames, for effects like the Quadraverb reverbs.' },
        { area: 'Effects', detail: 'An effect can keep delay lines longer than the DSP’s own memory in the Octatrack’s main memory, moved in and out every audio frame, as the Quadraverb’s do. One such effect plays at a time, beside USB audio input; a second is refused with STREAM FULL.', note: '2026-11-27-octatrack-stream-channel-release' },
        { area: 'Saved modules', detail: 'Your modules stay after a base update: the base loads the ones the last base saved. A few are built for one exact base (Analog BD, Sidechain Compressor, Output Matrix, CC Map, Recorder Loop, USB Audio); the Octatrack says SYNC FOR ALL MODULES and a sync puts those back.', note: '2026-11-28-octatrack-modules-survive-base-update' },
        { area: 'Saved modules', detail: 'A start that can’t load your modules says why: a card read that fails once is tried again, MODULES NOT LOADED shows when they still can’t load, and PRESS STOP TO LOAD MODULES when a pause or MIDI STOP holds them back.', note: '2026-11-28-octatrack-start-without-modules-says-why' },
        { area: 'CPU', detail: 'Tracks that VECTOR writes keep playing when the CPU runs short: they play the Octatrack’s own sample playback, which the base no longer cuts as if it were a module’s sound.', note: '2026-11-28-octatrack-vector-tracks-not-shed' },
        { area: 'MODULES', detail: 'Switching modules while the sequencer is paused or held by MIDI STOP now says STOP PLAYBACK FIRST instead of BUSY: TRY AGAIN, and a busy card says CARD BUSY: TRY AGAIN.' },
        { area: 'CPU', detail: 'A module machine pasted onto a track, or brought back by a Part reload, is checked against the CPU line the same way as picking it, so it can no longer push a full pattern over.' },
        { area: 'Update screen', detail: 'The Octatrack shows MW 0.8.4 while it installs this base, and MODWERK while it installs a module set.' },
        { area: 'Base', detail: 'The base starts and runs modules on Modwerk’s own core: its start, hook bus and drawing gate are written for Modwerk, not taken from another project.' },
        { area: 'Reports', detail: 'Diagnostics say which check refused a module pick and what kind each late audio frame was, and the start no longer reports a late frame of its own.' },
        { area: 'Settings', detail: 'Modules can offer commands that act when you press YES and keep the selected row in view. Installing or undoing a module does not repeat those commands. By offtheheezystudio.' },
        { area: 'CPU', detail: 'A Part’s CPU budget charges each machine what one playing track of it was measured to take, so a project or Part with too many heavy machines starts the extras silent with CPU FULL instead of crackling.' },
        { area: 'LFO', detail: 'Modules can add their own destinations to an audio LFO’s PMTR list, after the stock ones. By jonathanwardle1992-beep.' },
      ],
    },
    {
      version: '0.8.3', title: 'A point of CPU back in every frame', note: '2026-11-25-octatrack-part-read-sram',
      changes: [
        { area: 'CPU', detail: 'Every audio frame costs about one point of CPU less: the frame interrupt reads the playing Part from fast on-chip memory. On an MKII it fell from 37.0 to 36.0 % on a busy pattern and from 29.8 to 28.8 % stopped. Found and measured by Laslo.' },
        { area: 'Saved modules', detail: 'A save after a start that could not read the card is no longer lost to an older saved set.', note: '2026-11-24-octatrack-saved-set-unreadable' },
        { area: 'Knob names', detail: 'Knob names that change with a select, like Euclid’s TYPE, follow the track on screen instead of the track drawn last.', note: '2026-11-26-base-mode-names-per-track' },
      ],
    },
    {
      version: '0.8.2', title: 'Recording costs less CPU', note: '2026-11-23-octatrack-recorder-cs1-skip',
      changes: [
        { area: 'Recording', detail: 'Tracks that record cost less CPU: the recorder leaves out two memory writes that would store what is already there.' },
        { area: 'Sync', detail: 'When a track runs a module that a sync changes, the site names that track and its FX slot.', note: '2026-11-24-octatrack-in-use-track' },
      ],
    },
    {
      version: '0.8.1', title: 'Lower overhead for module sets', note: '2026-11-23-octatrack-idle-module-cost', noteLabel: 'CPU release note',
      changes: [
        { area: 'CPU', detail: 'The base now caches the module-cost table. With playback stopped and 16 installed but unused modules on an Octatrack MKII, the CPU meter fell from about 46% to 41%. The base’s own work per UI tick fell from 1,412 to 247 µs.' },
        { area: 'DSP', detail: 'The loader packet check and load meter update take about 24 fewer cycles per audio frame on each DSP core. The module code area gains 8 to 10 words per core.', note: '2026-11-23-octatrack-receiver-one-word-forms' },
        { area: 'RINGMOD SC', detail: 'The key bus now counts for 43 DSP cycles per sample on each core, down from 51. A Part using RINGMOD SC has about 8 more cycles per sample before DSP FULL.', note: '2026-11-23-octatrack-keybus-charge' },
      ],
    },
    {
      version: '0.8', title: 'Clearer CPU warnings and better project recall', note: '2026-11-21-octatrack-base-0-8',
      changes: [
        { area: 'CPU FULL', detail: 'The warning shows how much the selected machine or effect would add. When you press PLAY, the base remembers the last playing load while the meter catches up.' },
        { area: 'Project load', detail: 'Sidechain can give its DSP memory back when a stopped project needs it for saved effects. It resumes when there is room.' },
        { area: 'Beat Slicer', detail: 'Slice boundaries can snap to zero crossings. FUNC + AED cycles through installed slice-grid actions.' },
        { area: 'Part Edit', detail: 'Modules can hide their inactive menu rows. Existing Mute Modes installations can upgrade, and shared reports describe interrupted USB uploads in more detail.' },
      ],
    },
    {
      version: '0.7.13', title: 'Machine swaps count their actual CPU cost', note: '2026-11-21-octatrack-cpu-guard-meter-cost',
      changes: [{ area: 'CPU FULL', detail: 'A busy unit uses a machine’s measured meter cost when available. Swapping a machine out and back while stopped no longer triggers CPU FULL, WAS BUSY PLAYING.' }],
    },
    {
      version: '0.7.12', title: 'One USB Audio module for every layout', note: '2026-11-20-octatrack-usb-audio-package',
      changes: [
        { area: 'Setup', detail: 'Choose the destination and layout in PROJ › MODWERK › SETTINGS › USB AUDIO. Existing sets restore their saved destination, layout and routing.' },
        { area: 'Track stems', detail: 'The 16- and 20-channel layouts offer PRE LEVEL and POST LEVEL for all eight stems. Main and Cue keep separate stereo pairs.' },
        { area: 'Outbox 8', detail: 'Choose a source or silence for each of four stereo USB pairs. Map physical outputs in Elektron’s app.' },
      ],
    },
    {
      version: '0.7.11', title: 'Audio continues when a project opens', note: '2026-11-20-octatrack-base-0-7-11',
      changes: [{ area: 'Project load', detail: 'The base waits until the project finishes loading to change the effects held by the DSP, preventing that transition from stopping audio.' }],
    },
    {
      version: '0.7.10', title: 'Faster controls and better sync recovery', note: '2026-11-19-octatrack-base-0-7-10',
      changes: [
        { area: 'Controls', detail: 'Large sets spend less time processing screen updates, key presses and encoder turns. Machine and effect picks reserve enough CPU for all eight stock delays.' },
        { area: 'Recovery', detail: 'Recovery restores Analog BD’s sound after an interrupted sync. A delay-buffer conflict now points to the affected FX2 slot. Close TRACK TRIG EDIT after trying Micro Timing to let Undo finish.' },
      ],
    },
    {
      version: '0.7.9', title: 'Module effects stay assigned across a restart', note: '2026-11-18-octatrack-effect-lost-after-project-load',
      changes: [{ area: 'Project recall', detail: 'Saving a loaded project now records the installed effects still assigned to its tracks. The base can also restore older saves where a module effect’s assignment was missing.' }],
    },
    {
      version: '0.7.8', title: 'Multiple DSP machines can share a set', note: '2026-11-03-octatrack-dsp-hook-chains',
      changes: [{ area: 'Machines', detail: 'Each installed DSP machine can claim its own tracks. A second DSP machine can install over USB alongside Analog BD.' }],
    },
    {
      version: '0.7.7', title: 'Silent delays use less CPU', note: '2026-11-16-octatrack-delay-idle-skip',
      changes: [{ area: 'Delay', detail: 'The base skips delay processing on tracks with no delay or a faded tail and a closed send. On an MKII with default DELAY on all eight tracks, CPU fell from 41% to 34%.' }],
    },
    {
      version: '0.7.5', title: 'Open module windows stay loaded', note: '2026-11-12-module-ui-roots',
      changes: [{ area: 'USB sync', detail: 'Close a module’s window or key layer before removing or replacing it. Modules with their own windows, such as Tuner, can now load over USB.' }],
    },
    {
      version: '0.7.4', title: 'More memory per module', note: '2026-11-16-module-memory-cap',
      changes: [
        { area: 'Shared memory', detail: 'One module can use up to 288 KiB of the existing 768 KiB pool. MIDI Scenes can keep locks for all 64 Parts.' },
        { area: 'Sample memory', detail: 'Modules such as Kits can borrow sample memory while installed. Removing the module returns that memory.' },
      ],
    },
    {
      version: '0.7.3', title: 'Projects remember their module machines', note: '2026-11-16-machines-in-project-map',
      changes: [{ area: 'MISSING', detail: 'The MISSING page names unavailable machines and where the project uses them. Press YES to switch a disabled machine back on. The track and the site both indicate what is missing.' }],
    },
    {
      version: '0.7.2', title: 'Find and re-enable switched-off modules', note: '2026-11-16-module-off-edges',
      changes: [
        { area: 'MISSING', detail: 'Disabled modules appear with an OFF label. YES switches the listed modules back on. When switching off a module used in another Part, the unit says where.' },
        { area: 'After an update', detail: 'The instrument prompts you to sync on the site first. The site names previously disabled modules when it puts your set back.' },
      ],
    },
    {
      version: '0.7.1', title: 'Separate CPU, DSP and memory meters', note: '2026-11-16-load-page-rows',
      changes: [{ area: 'Status', detail: 'The five bars show CPU, DSP for tracks 1–4 and 5–8, and DSP memory for each group. Open the display with CUE + PROJ.' }],
    },
    {
      version: '0.7', title: 'Switch modules on or off on the Octatrack', note: '2026-11-16-modules-on-off',
      changes: [{ area: 'Module controls', detail: 'With playback stopped, press YES on a module in PROJECT › MODWERK › MODULES. The setting survives a restart or sync. A module in use on a track stays on.' }],
    },
  ],
  rytm: [
    {
      title: 'More room for digital voice modules', note: '2026-11-17-rytm-voices-no-lock-words',
      changes: [
        { area: 'Memory', detail: 'The voices variant gives modules 1,752 more bytes of RAM in sets with a digital voice machine and no send effect.' },
        { area: 'Send FX locks', detail: 'Send-FX locks do not play on the voices variant. Saving a pattern on this variant removes those locks, so clear or re-create the affected locks if you return to the send-bus variant.' },
      ],
    },
    {
      title: 'Machines can render digital voices', note: '2026-11-11-rytm-base-digital-voices',
      changes: [{ area: 'Voice machines', detail: 'A module can generate a track’s audio and tie a sound type to the SYNTH page. The base supplies hit detection, level and quiet-voice handling.' }],
    },
    {
      title: 'Modwerk base with an optional send bus', note: '2026-10-30-rytm-site-modwerk-base',
      changes: [
        { area: 'Builds', detail: 'Sets with a send effect use the send-bus variant. Other sets keep the memory and kit storage that bus would use.' },
        { area: 'Saved sets', detail: 'Saved configurations and their module storage carry over from builds using core-ar2 0.7.' },
      ],
    },
  ],
  zoom: [
    {
      version: 'MIDISTOMP 2.0.1', title: 'Looper, mixer and more DSP headroom', note: '2026-11-06-midistomp-pin',
      changes: [
        { area: 'Playing', detail: 'MIDISTOMP adds a looper, mixer and effect categories. The DSP limit rises to 300.' },
        { area: 'Diagnostics', detail: 'A new diagnostics page and identity tag identify the installed base. The browser build matches MIDISTOMP’s own tool byte for byte.' },
      ],
    },
    {
      title: 'Build MIDISTOMP in your browser', note: '2026-10-27-zoom-midistomp-base',
      changes: [{ area: 'Setup', detail: 'Modwerk builds the same base as MIDISTOMP’s builder from your own MS-70CDR 2.10 updater. The updater stays on your computer.' }],
    },
  ],
}

// The installer and Setup read the same version pin. Keep the Worker independent
// of the browser installer, including its local development builds.
export const DT2_BASE_VERSION: string = '0.4.0'
BASE_HISTORY['digitakt-ii'].unshift({
  version: DT2_BASE_VERSION, title: 'Add audio machines over USB', note: '2026-12-18-digitakt-ii-usb-machines',
  changes: [
    { area: 'SRC', detail: 'Sync audio machines from Modwerk. Hold FUNC and press SRC to find them after GRID.' },
    { area: 'USB', detail: 'Shorter status transfers help keep the link responsive during USB recording.' },
  ],
}, {
  version: '0.3.1', title: 'Choose your startup animation', note: '2026-12-16-digitakt-ii-boot-animation',
  changes: [
    { area: 'Startup', detail: 'The original Elektron animation plays by default. To see the Modwerk spiral, stop playback and choose MODWERK in SETTINGS › MODWERK › SETTINGS › BOOT ANIMATION. Choose ORIGINAL to switch back. The change takes effect on the next start.' },
    { area: 'SRC', detail: 'Added audio machines appear after GRID and above the MIDI divider in both selectors.' },
  ],
}, {
  version: '0.3.0', title: 'Choose your insert and send effects', note: '2026-12-12-digitakt-ii-beta-candidate',
  changes: [
    { area: 'Sync', detail: 'Follow the whole set on one progress bar on your Digitakt II.' },
    { area: 'Effects', detail: 'Sync any of 14 optional effects. Double-tap FX on a track or use FUNC + FX for a send.' },
    { area: 'Updates', detail: 'Update an assigned effect over USB. Your kit keeps its settings.' },
  ],
})

// Setup and Base firmware show beta builds too. News and forum threads describe general releases only.
export const BASE_RELEASES: Omit<typeof BASE_HISTORY, 'digitakt-ii'> & Partial<Pick<typeof BASE_HISTORY, 'digitakt-ii'>> = {
  octatrack: BASE_HISTORY.octatrack, rytm: BASE_HISTORY.rytm, zoom: BASE_HISTORY.zoom,
}
