/** A picture of the unit's display in the Digitakt II install guide's Done view (Dt2BaseDialog): a capture read off a real
 * Digitakt II (module media's `captureType: 'hardware'`), never a mock-up. `file` is its name in public/base/; `alt` says
 * what the screen shows. The caption under it is the part's one line in Dt2FxGuide. */
export type Dt2Screen = { file: string | null; captureType: 'hardware'; alt: string }
/** The screens of "Effects": the track's FX Setup list with FLANGER picked, and the Delay send page with FLANGER loaded.
 * While `file` is null the part shows without its picture. Adding a unit capture to public/base/ and naming it here is
 * one line only if the capture shows this same screen: if its title, knobs or highlighted row differ, rewrite `alt` to
 * match it. */
export const DT2_FX_SCREENS: Record<'insert' | 'send', Dt2Screen> = {
  insert: { file: null, captureType: 'hardware', alt: 'Digitakt II FX Setup list: BR OD SRR, FUZZBOX, MACKITY, PHASER, FLANGER and TRANSIENT, with FLANGER highlighted and its setup knobs SYNC and POL beside the list.' },
  send: { file: null, captureType: 'hardware', alt: 'Digitakt II Delay send page titled FLANGER (1/3), the box on the left listing FLNG, REV and CHO with FLNG highlighted.' },
}
