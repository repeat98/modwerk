// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// Stops npm ci and npm run prepare under a Node older than .nvmrc's, with the fix, before anything else fails less clearly
// (under Node 20, prepare's .ts step failed with an unknown file extension, and a new developer's agent read that as a broken
// checkout). Plain JavaScript that every Node version can parse. check and pr:ready run it too, with the feature check below:
// an early Node 24 (24.15 on 6 Dec 2026) passed the major check but lacked node:sqlite's serialize, so 527 community server
// tests failed with "db.serialize is not a function" and read as broken code.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The message for a Node older than `wanted`, or null when `running` is new enough. */
export function nodeVersionProblem(running, wanted) {
  const major = Number(String(running).replace(/^v/, '').split('.')[0])
  if (major >= wanted) return null
  return `Modwerk needs Node ${wanted} (.nvmrc), but this shell runs Node ${String(running).replace(/^v/, '')}.\n` +
    `  With nvm: nvm install ${wanted} && nvm use ${wanted}, then run this again.\n` +
    `  So every new shell starts with it: nvm alias default ${wanted}.`
}

/** The message for a Node whose node:sqlite lacks what the community test server uses (DatabaseSync#serialize), or null. */
export function sqliteProblem(running, DatabaseSync) {
  if (typeof DatabaseSync?.prototype?.serialize === 'function') return null
  return `This Node ${String(running).replace(/^v/, '')} is too old within its major version: node:sqlite has no DatabaseSync#serialize,\n` +
    '  which the community test server needs (its tests fail with "db.serialize is not a function").\n' +
    '  With nvm: nvm install 24 && nvm use 24 installs the newest Node 24; nvm alias default 24 keeps it for new shells.'
}

/** Both checks for the running Node, against .nvmrc: the message to print, or null. */
export async function nodeProblem() {
  const wanted = Number(readFileSync(new URL('../.nvmrc', import.meta.url), 'utf8').trim().replace(/^v/, '').split('.')[0])
  const version = nodeVersionProblem(process.version, wanted)
  if (version) return version
  const emitWarning = process.emitWarning
  process.emitWarning = () => {} // node:sqlite's experimental warning says nothing a developer can act on
  try { return sqliteProblem(process.version, (await import('node:sqlite')).DatabaseSync) } finally { process.emitWarning = emitWarning }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const problem = await nodeProblem()
  if (problem) { console.error(problem); process.exit(1) }
}
