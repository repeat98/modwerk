type Screenshot = { path: string; caption: string; alt: string; additional?: boolean }
type ScreenshotGuide = { version: string; screenshots: readonly Screenshot[] }
type Media = { path: string; caption: string; alt: string }

// Website teaching copy, separate from immutable module releases and capture evidence.
// Check each instruction against the module README and the actual image. Bind it to
// the displayed version so a future UI change cannot inherit an outdated walkthrough.
export const MODULE_MEDIA_GUIDES: Readonly<Record<string, ScreenshotGuide>> = {
  miniverb: {
    version: '0.3.0-experimental',
    screenshots: [
      {
        path: 'media/ot-location.png',
        caption: 'Hold FUNC and press FX2. Choose Mini Verb with LEVEL and press YES.',
        alt: 'Mini Verb selected in FX2 SETUP with MIX on A.',
      },
      {
        path: 'media/ot-controls.png',
        caption: 'Press FX2 and turn E through all eight RATE positions.',
        alt: 'RATE at 2.69 Hz at the upper end of the dial with MIX on F.',
      },
      {
        path: 'media/ot-setup.png',
        caption: 'Press FUNC + FX2 and turn A to SEND.',
        alt: 'FX2 SETUP with SEND selected on A.',
      },
      {
        path: 'media/ot-send.png',
        caption: 'Press FX2. Raise F for one hit, then turn it down to let the tail fade.',
        alt: 'Mini Verb main page with SEND on F beside RATE.',
      },
    ],
  },
  tapehead: {
    version: '0.1.2-experimental',
    screenshots: [
      {
        path: 'media/ot-location.png',
        caption: 'Hold FUNC and press FX1 or FX2, turn LEVEL to TAPEHEAD and press YES.',
        alt: 'FX2 SETUP effect chooser with TAPEHEAD selected.',
      },
      {
        path: 'media/ot-controls.png',
        caption: 'Raise DRIVE to round the peaks and thicken the sound, and TRIM to bring the level back down.',
        alt: 'TapeHead main FX2 page with DRIVE, TRIM and COLOR at their default positions.',
      },
      {
        path: 'media/ot-color.png',
        caption: 'Turn COLOR to MED, shown here, or BRGT to let more top end through the saturation.',
        alt: 'TapeHead main page with the COLOR selector displaying MED.',
      },
    ],
  },
  previewvol: {
    version: '0.1.2-experimental',
    screenshots: [
      {
        path: 'media/ot-amp-volume.png',
        caption: 'Even with AMP VOL turned down, here to -64, samples preview at the default volume.',
        alt: 'Track AMP page with VOL set to -64.',
      },
      {
        path: 'media/ot-flex-slot.png',
        caption: 'Double-tap a Flex or Static track key, select a sample and press FUNC + YES to preview it; NO stops.',
        alt: 'Flex sample slot list with an original preview tone loaded in slot 1.',
      },
      {
        path: 'media/ot-file-browser.png',
        caption: 'In the file browser, FUNC + YES previews a file before you load it.',
        alt: 'LOAD FILE TO FLEX 1 browser with PREVIEW_440_120.wav selected.',
      },
      {
        path: 'media/ot-audio-editor.png',
        caption: 'The same FUNC + YES preview works in the audio editor.',
        alt: 'MKII Flex audio editor with TRIM, SLICE, EDIT, ATTR and FILE tabs; waveform area is blank.',
      },
      {
        path: 'media/ot-main-preview.png',
        caption: 'From the slot list, hold FUNC and press YES to preview through MAIN.',
        alt: 'Flex sample slot list captured during FUNC + YES main-output audition.',
        additional: true,
      },
      {
        path: 'media/ot-cue-preview.png',
        caption: 'Hold CUE and press YES to preview through CUE instead.',
        alt: 'Flex sample slot list captured during CUE + YES cue-output audition.',
        additional: true,
      },
      {
        path: 'media/ot-static-slot.png',
        caption: 'Static tracks work the same way: select a sample and press FUNC + YES or CUE + YES.',
        alt: 'Static sample slot list with a sample assigned to slot 1.',
        additional: true,
      },
    ],
  },
  'cc-map': {
    version: '0.1.2-experimental',
    screenshots: [
      {
        path: 'media/ot-midi-location.png',
        caption: 'Press PROJ, choose MIDI, press RIGHT, then select CONTROL and press YES.',
        alt: 'Project MIDI submenu with CONTROL selected.',
      },
      {
        path: 'media/ot-cc-enabled.png',
        caption: 'Turn LEVEL on AUDIO CC IN to tick it, so your controller’s CCs reach the audio tracks.',
        alt: 'MIDI CONTROL menu with AUDIO CC IN selected and enabled.',
      },
      {
        path: 'media/ot-channels.png',
        caption: 'In MIDI > CHANNELS, set your controller to the track’s TRIG CH, here channel 1 for T1.',
        alt: 'MIDI CHANNELS menu showing AUTO CH 11 and T1 TRIG CH 1.',
      },
      {
        path: 'media/ot-fx1-setup.png',
        caption: 'Hold FUNC and press FX1 for its SETUP page: CC 68 to 73 change its six controls in order.',
        alt: 'T1 FILTER FX1 SETUP with HP at 12 dB and LP, ENV, HOLD, Q and DIST visible.',
      },
      {
        path: 'media/ot-cc68-filter.png',
        caption: 'Send CC 68 value 1 and reopen SETUP: HP has changed to 24 dB.',
        alt: 'T1 FILTER FX1 SETUP after incoming CC 68 value 1, with HP changed to 24 dB.',
      },
      {
        path: 'media/ot-fx1-main.png',
        caption: 'The main FX1 page is not mapped; CC Map reaches only the SETUP page.',
        alt: 'T1 FILTER main FX1 page, outside the SETUP page controlled by CC 68–73.',
        additional: true,
      },
    ],
  },
  "recorder-loop-fix": {
    "version": "0.1.0-experimental",
    "screenshots": [
      {
        "path": "media/ot-flex-setup.png",
        "caption": "No setup needed: select FLEX in SRC SETUP and give the track its own recorder buffer.",
        "alt": "SRC SETUP with FLEX highlighted."
      },
      {
        "path": "media/ot-recorder-setup.png",
        "caption": "Set RLEN to 16, put recording and playback trigs on the bar start, and record a long tone across the loop.",
        "alt": "RECORDING 1 SETUP 1 showing recording length 16 and SRC3 T1."
      }
    ]
  },
  euclid: {
    version: '0.1.5-experimental',
    screenshots: [
      {
        path: "media/ot-controls-monochrome.png",
        caption: "Press FX2 and try STEPS 16 and PULSE 5 for five evenly spaced pulses per cycle.",
        alt: "Euclid main controls in its default filter/envelope mode: FREQ, RES, DEPTH, DEC, STEPS and PULSE.",
      },
      {
        path: "media/ot-setup-monochrome.png",
        caption: "Hold FUNC and press FX2, choose Euclid with LEVEL and press YES. MIX 0 is dry.",
        alt: "Euclid selected in FX2 SETUP: ROT, RATE, TYPE, ATK, ENV output mode and MIX.",
      },
      {
        path: "media/ot-swing-track.png",
        caption: "Euclid follows its track's swing: press REC, then FUNC + BANK, choose SWING and turn LEVEL.",
        alt: "Octatrack TRACK TRIG EDIT with SWING selected on track 1 and SWING TR1:62 displayed.",
      },
    ],
  },
  tapeecho: {
    version: '0.1.9-experimental',
    screenshots: [
      {
        path: "media/ot-controls-mono.png",
        caption: "Press FX2, set SYNC to BEAT and TIME to 80 for eighth-note repeats. MIX 0 is dry.",
        alt: "Tape Echo main controls on FX2: TIME, FDBK, WOW, AGE, SYNC and MIX.",
      },
      {
        path: "media/ot-setup-mono.png",
        caption: "To add it, hold FUNC and press FX2, choose Tape Echo with LEVEL and press YES.",
        alt: "Tape Echo selected in the FX2 SETUP chooser. Its six active controls are on the main FX2 page.",
      },
    ],
  },
  playmodes: {
    version: '0.2.1-experimental',
    screenshots: [
      {
        path: "media/ot-mode-all-reversed.png",
        caption: "Hold TRACK 1 and press DOWN on the main screen to change the play mode, here ALL REVERSED.",
        alt: "Main screen of pattern A01 with a popup reading ALL REVERSED.",
      },
      {
        path: "media/ot-mode-all-pingpong2.png",
        caption: "Still holding TRACK 1, two more DOWN presses: ALL PINGPONG 2, the bounce that plays the end steps twice.",
        alt: "Main screen of pattern A01 with a popup reading ALL PINGPONG 2.",
      },
      {
        path: "media/ot-mode-all-repeat.png",
        caption: "On ALL REPEAT, press PLAY and hold trig keys to loop those steps; let go and the pattern carries on.",
        alt: "Main screen of pattern A01 with a popup reading ALL REPEAT.",
      },
    ],
  },
  'mute-modes': {
    version: '0.2.4-experimental',
    screenshots: [
      {
        path: "media/ot-system.png",
        caption: "Press PROJ, choose SYSTEM and open PERSONALIZE, where MUTE MODE applies to every project.",
        alt: "The Octatrack PROJECT menu on SYSTEM: USB DISK MODE, OS UPGRADE, DATE/TIME, PERSONALIZE (selected), CARD TOOLS, STATUS.",
      },
      {
        path: "media/ot-mute-ot.png",
        caption: "Highlight MUTE MODE and press YES to step through the modes; OT, the default, cuts a muted track at once.",
        alt: "PERSONAL SETTINGS with the MUTE MODE row selected, set to OT.",
      },
      {
        path: "media/ot-mute-otfx.png",
        caption: "OTFX cuts the dry sound but lets delay and reverb tails ring out.",
        alt: "PERSONAL SETTINGS with the MUTE MODE row selected, set to OTFX.",
      },
      {
        path: "media/ot-mute-otfx-t.png",
        caption: "OTFX-T also keeps the tails, and a muted track plays no new trigs.",
        alt: "PERSONAL SETTINGS with the MUTE MODE row selected, set to OTFX-T.",
      },
      {
        path: "media/ot-mute-dt-t.png",
        caption: "DT-T lets a sounding note finish its amp envelope and drops new trigs.",
        alt: "PERSONAL SETTINGS with the MUTE MODE row selected, set to DT-T.",
      },
    ],
  },
}

export function moduleMediaGuide<T extends Media>(id: string, version: string, media: readonly T[]): { primary: T[]; additional: T[] } {
  const guide = MODULE_MEDIA_GUIDES[id]
  if (!guide || guide.version !== version) return { primary: [...media], additional: [] }

  const primary: T[] = [], additional: T[] = []
  const remaining = new Map(media.map(item => [item.path, item]))
  for (const screenshot of guide.screenshots) {
    const item = remaining.get(screenshot.path)
    if (!item) continue
    const described = { ...item, caption: screenshot.caption, alt: screenshot.alt }
    const target = screenshot.additional ? additional : primary
    target.push(described)
    remaining.delete(screenshot.path)
  }
  // New images and audio remain visible even before a walkthrough is authored.
  primary.push(...remaining.values())
  return { primary, additional }
}
