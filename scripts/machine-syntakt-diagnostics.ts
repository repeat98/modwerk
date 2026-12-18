// SPDX-License-Identifier: GPL-3.0-or-later
import { readSyntaktDiag, readSyntaktIdentity, readSyntaktLoad, readSyntaktLog } from '../src/engine/elektron/syntakt-link.ts'
import { nodeMidiAccess } from './zoom-device.ts'

const commands = { ident: readSyntaktIdentity, diag: readSyntaktDiag, load: readSyntaktLoad, log: readSyntaktLog } as const
const command = process.argv[2]
if (!Object.hasOwn(commands, command) || process.argv.length !== 3) {
  console.error('Usage: node scripts/machine-syntakt-diagnostics.ts ident|diag|load|log')
  process.exitCode = 1
} else {
  try {
    const access = await nodeMidiAccess()
    try { console.log(JSON.stringify(await commands[command as keyof typeof commands](access), null, 2)) }
    finally { access.close() }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
