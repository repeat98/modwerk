// SPDX-License-Identifier: GPL-3.0-or-later
// Read-only by default; uses the frontend MCP service's actual catalogue and USB tools.
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

export const DSP_MODULES = ['everb', 'miniverb', 'tapehead', 'airwindows-chorus']
export const STAGED_MODULES = [...DSP_MODULES, 'previewvol', 'repitch']
const TOOLS = new Set(['site_catalogue', 'site_selection', 'device_status', 'device_review', 'device_verify'])
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const sortedIds = values => {
  assert.ok(Array.isArray(values) && values.every(value => typeof value === 'string') && new Set(values).size === values.length, 'Invalid device module inventory.')
  return [...values].sort()
}
const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item)
const inventory = value => ({ ...value, moduleIds: sortedIds(value.moduleIds), removedStockFx: sortedIds(value.removedStockFx ?? []) })
function ready(value) {
  assert.equal(value.state?.status, 'ready', 'The Octatrack connection must be ready before verification.')
  assert.equal(value.state.identity?.canSubmit, true, 'The connected unit cannot accept modules.')
  assert.ok(digest(value.state.identity.base) && digest(value.state.active), 'The connected base and active identity must be known.')
  inventory(value.inventory)
  return value
}
function restored(value, baseline) {
  ready(value)
  assert.equal(value.state.identity.base, baseline.state.identity.base, 'The base changed; stop and inspect the unit.')
  assert.equal(value.state.active, baseline.state.active, 'The loader check did not restore the starting active identity.')
  assert.equal(canonical(inventory(value.inventory)), canonical(inventory(baseline.inventory)), 'The loader check did not restore the starting inventory.')
  if (baseline.diagnostics?.savedCount !== undefined) assert.equal(value.diagnostics?.savedCount, baseline.diagnostics.savedCount, 'The saved module count changed during a loader check.')
}
export const verifierTools = service => (name, args) => {
  assert.ok(TOOLS.has(name), 'This verifier cannot install modules or call unrelated tools.')
  return service.call(name, args)
}

/** Legacy inventory cannot identify installed package bytes, so all targets retain the starting set. */
export async function verifyModuleSets(call, { allStaged = false, verify = false, wholeSet = false, expectBase } = {}) {
  if (verify) assert.ok(digest(expectBase), '--verify requires the exact 64-character --expect-base identity.')
  if (expectBase !== undefined) assert.ok(digest(expectBase), 'Invalid --expect-base identity.')
  const listed = await call('site_catalogue', { machine: 'octatrack', beta: true }), requested = allStaged ? STAGED_MODULES : DSP_MODULES
  for (const id of requested) assert.ok(listed.modules?.some(module => module.id === id && module.usb), `${id} is not a staged USB package in the selected frontend root.`)
  const baseline = ready(await call('device_status', {}))
  if (expectBase) assert.equal(baseline.state.identity.base, expectBase, 'The connected base does not match --expect-base; nothing was sent.')
  const baselineIds = sortedIds(baseline.inventory.moduleIds), union = ids => [...new Set([...baselineIds, ...ids])].sort()
  const targets = requested.filter(id => !baselineIds.includes(id)).map(id => ({ id, moduleIds: union([id]) }))
  const selection = moduleIds => call('site_selection', { usb: true, beta: true, moduleIds, current: baseline.inventory, capabilities: baseline.capabilities })
  const fullSet = await selection(union(requested))
  if (wholeSet) assert.ok(baseline.capabilities?.features & 512, 'Whole-set verification needs a base with module-set transactions; nothing was sent.')
  // Check every package with actual connected capabilities before the first possible write.
  for (const target of targets) {
    const prepared = await selection(target.moduleIds)
    assert.equal(prepared.changes?.length, 1, 'Hardware verification requires exactly one package change.')
    assert.ok(digest(prepared.changes[0].sha256), 'An intact package must be available.')
    target.packageSha256 = prepared.changes[0].sha256
  }
  const receipt = {
    mode: verify ? wholeSet ? 'whole-set-check' : 'single-package-checks' : 'read-only-preflight', base: baseline.state.identity.base,
    startingActive: baseline.state.active, startingModules: baselineIds, capabilities: baseline.capabilities ?? null,
    fullSet: { moduleIds: union(requested), preparedChanges: fullSet.changes?.length, checked: false },
    packages: targets.map(target => ({ id: target.id, sha256: target.packageSha256, verified: false })),
    installed: false, audioVerified: false, rebootVerified: false,
  }
  if (!verify) return receipt
  if (wholeSet) {
    assert.ok(targets.length, 'The requested modules are already installed; no whole-set change to verify.')
    restored(await call('device_status', {}), baseline)
    const review = await call('device_review', { moduleIds: union(requested) })
    assert.equal(review.base, baseline.state.identity.base, 'The base changed after preflight; nothing was sent.')
    assert.equal(review.active, baseline.state.active, 'The installed set changed after preflight; nothing was sent.')
    assert.deepEqual(review.changes?.map(change => change.sha256), fullSet.changes?.map(change => change.sha256), 'The reviewed packages changed after preflight; nothing was sent.')
    const result = await call('device_verify', { review: review.review })
    assert.equal(result.verified, true, 'The loader check was not confirmed.')
    restored(result, baseline)
    receipt.fullSet.checked = true
    restored(await call('device_status', {}), baseline)
    receipt.packages.forEach(item => { item.verified = true })
    return receipt
  }
  for (const [index, target] of targets.entries()) {
    restored(await call('device_status', {}), baseline)
    const review = await call('device_review', { moduleIds: target.moduleIds })
    assert.equal(review.base, baseline.state.identity.base, 'The base changed after preflight; nothing was sent.')
    assert.equal(review.active, baseline.state.active, 'The installed set changed after preflight; nothing was sent.')
    assert.equal(review.changes?.length, 1, 'Single-package verification received several changes; nothing was sent.')
    assert.equal(review.changes[0].sha256, target.packageSha256, 'The package changed after preflight; nothing was sent.')
    const result = await call('device_verify', { review: review.review })
    assert.equal(result.verified, true, 'The loader check was not confirmed.')
    restored(result, baseline)
    restored(await call('device_status', {}), baseline)
    receipt.packages[index].verified = true
  }
  return receipt
}

export async function main(args, openService) {
  const { values } = parseArgs({ args, options: {
    socket: { type: 'string' }, 'data-dir': { type: 'string' }, 'mcp-server': { type: 'string' },
    'frontend-root': { type: 'string' }, 'all-staged': { type: 'boolean' }, verify: { type: 'boolean' }, 'whole-set': { type: 'boolean' },
    'expect-base': { type: 'string' }, help: { type: 'boolean' },
  } })
  if (values.help) {
    console.log('Usage: node scripts/verify-octatrack-module-sets.mjs --socket SOCKET --data-dir PRIVATE_DIR [--mcp-server FILE] [--frontend-root CHECKOUT] [--all-staged] [--whole-set] [--verify --expect-base SHA256]\nDefault: read-only package/capability preflight. Checks restore the baseline automatically. --whole-set tests all additions together on a capable base. Never installs, flashes, reboots or edits Parts. Audio and reboot persistence need separate qualification.')
    return
  }
  assert.ok(values.socket && values['data-dir'], '--socket and an isolated --data-dir are required.')
  if (values.verify) assert.ok(digest(values['expect-base']), '--verify requires the exact --expect-base identity before starting the service.')
  const root = resolve(values['frontend-root'] ?? fileURLToPath(new URL('../', import.meta.url)))
  const server = resolve(values['mcp-server'] ?? fileURLToPath(new URL('./frontend-mcp.mjs', import.meta.url)))
  const create = openService ?? (await import(pathToFileURL(server).href)).createFrontendTools
  const service = await create({ root, dataDir: resolve(values['data-dir']), deviceSocket: values.socket, allowDeviceWrites: !!values.verify })
  let receipt
  try { receipt = await verifyModuleSets(verifierTools(service), { allStaged: values['all-staged'], wholeSet: values['whole-set'], verify: values.verify, expectBase: values['expect-base'] }) }
  finally { await service.close() }
  console.log(JSON.stringify(receipt, null, 2))
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main(process.argv.slice(2)).catch(() => { console.error('Module-set verification failed; no successful hardware receipt was recorded. Inspect the connected unit before another check.'); process.exitCode = 1 })
