// SPDX-License-Identifier: GPL-3.0-or-later
import type { DigiMachine } from '../devices/digi-mods'

export type RecoveryMachine = 'octatrack' | DigiMachine

/** The FAQ answer that says how to bring each machine back to stock, linked as #faq/<id>. */
export const RECOVERY_FAQ: Record<RecoveryMachine, string> = {
  octatrack: 'recover',
  digitakt: 'digi-recovery',
  'digitakt-ii': 'digi-recovery',
  digitone: 'digi-recovery',
  'analog-rytm-mkii': 'digi-recovery',
  'analog-four-mkii': 'digi-recovery',
  'model-cycles': 'cycles-recovery',
}
export const RELEASE_NOTES = 'https://www.elektron.se/wp-content/uploads/2025/03/OCTATRACK_OS1.40C_readme.pdf'
export const TRANSFER_GUIDE = 'https://support.elektron.se/support/solutions/articles/43000662890-how-to-update-your-device'
export const SYSEX_GUIDE = 'https://support.elektron.se/support/solutions/articles/43000662701-how-to-update-your-device-via-sysex-transfer'
