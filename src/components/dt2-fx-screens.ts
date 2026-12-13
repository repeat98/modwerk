/** A picture of the unit's display in the Digitakt II install guide and Base firmware page: a capture read off a real
 * Digitakt II (module media's `captureType: 'hardware'`), never a mock-up. `file` is its name in public/base/; `alt` says
 * what the screen shows. The caption under it is the part's one line in Dt2FxGuide. */
export type Dt2Screen = { file: string | null; captureType: 'hardware'; alt: string }
/** The screens of "Effects", captured on the owner's Digitakt II (insert on 25911b99, send on 192bba75): a track's FX Setup
 * list with the cursor on FLANGER, and the Delay send page with AIR CHORUS loaded. While `file` is null the part shows
 * without its picture. A new capture must show the screen its `alt` describes: if its title, knobs or highlighted row
 * differ, rewrite `alt` to match it. */
export const DT2_FX_SCREENS = {
  insert: { file: 'dt2-insert-fx.png', captureType: 'hardware', alt: 'Digitakt II FX Setup list: Default, FUZZBOX, MACKITY, PHASER, FLANGER and TRANSIENT, with Default loaded and the cursor on FLANGER.' },
  send: { file: 'dt2-send-fx.png', captureType: 'hardware', alt: 'Digitakt II Delay send page titled AIR CHORUS (1/3), the box on the left listing AIRC, VIBR and PHAS with AIRC highlighted, and its SPD and RNG knobs.' },
} satisfies Record<'insert' | 'send', Dt2Screen>
