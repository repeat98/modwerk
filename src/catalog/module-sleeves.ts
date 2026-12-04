// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import type { ModuleCategory } from './library-classification.ts'

// Paper and the two inks every sleeve cover prints with (docs/MODULE_SLEEVES.md); the spot ink is its category's.
export const SLEEVE_PAPER = '#e9e3d6', SLEEVE_INK = '#1e1c1a'
export const CATEGORY_INKS: Readonly<Record<ModuleCategory, string>> = {
  effects: '#e0543a', playback: '#e3a428', standalone: '#7d8f2c', sequencing: '#138a7a', 'midi-usb': '#2f8fcf',
  machines: '#3a52c4', modulation: '#7d58b0', performance: '#dc5a8a', system: '#8b8780',
}
// Modules whose cover is redrawn as a sleeve: public/module-sleeves/<id>.svg. The rest keep their earlier drawing.
export const MODULE_SLEEVES: ReadonlySet<string> = new Set(['bounce', 'fuzzbox', 'quick-fill-trig-condition', 'seq', 'usb-audio-out-tracks-main-cue', 'void'])
