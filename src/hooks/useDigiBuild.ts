// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react'
import { requireBuildAccount } from '../community/member-access'
import { captureSiteDiagnosticContext, emitSiteDiagnosticEvent, isExpectedDiagnosticCancellation } from '../community/site-diagnostic-events'
import { elekloaderBuildKind } from '../community/octatrack-diagnostics-contract'
import { trackUsage } from '../community/usage'
import { createBuilder, type Builder } from '../engine/elektron/builder-client'
import * as installSteps from '../engine/elektron/builder-steps'
import { DT2_INSTALL as publishedInstall, DT2_INSTALL_PATH as publishedPath } from '../engine/elektron/dt2-base-catalog'
import { localInstall } from '../engine/elektron/dt2-local-install'
import { finishDt2Report } from '../engine/elekloader/dt2-build-report'
import { loadCatalogFile, PREFLIGHT_MACHINES, PreflightError, preflightBuiltFile, type PreflightFacts } from '../engine/elekloader/digi-preflight'
import type { StorageLock } from '../config/workspace'
import type { BuilderCheck, BuilderDevice, BuilderMachine, BuilderResult } from '../engine/elekloader/protocol'
import type { BuildProgress } from '../engine/protocol'

export type DigiBuildState =
  | { phase: 'idle'; key: string }
  | { phase: 'loading' | 'checking'; key: string }
  | { phase: 'ready'; key: string; enabled: string[]; check: BuilderCheck; device: BuilderDevice }
  | { phase: 'blocked'; key: string; error: string; check?: BuilderCheck }
  | { phase: 'building'; key: string; enabled: string[]; device: BuilderDevice; log: string; step: BuildProgress }
  | { phase: 'built'; key: string; enabled: string[]; device: BuilderDevice; moduleIds: readonly string[]; result: Extract<BuilderResult, { ok: true }>; preflight?: PreflightFacts }
  | { phase: 'failed'; key: string; enabled: string[]; device: BuilderDevice; error: string; result?: Extract<BuilderResult, { ok: false }>; problems?: string[] }

const message = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

/** A configuration's mod-storage lockfile and where a build's new one is saved. */
export type BuildStorage = { lock?: StorageLock; save: (lock: StorageLock) => void }

/** Local Digitakt/Digitone builds and the DTII and Rytm previews. The engine loads only when asked; changed inputs discard checks and results.
 * storage: each build starts from the configuration's lockfile and saves the one it returns, so a rebuild keeps every mod's
 * stored data where projects on the unit expect it. It is not part of the inputs: saving a lockfile keeps the result. */
export function useDigiBuild(machine: BuilderMachine, file: File | undefined, release: string | undefined, moduleIds: readonly string[], storage?: BuildStorage, betaUi = false) {
  const [engaged, setEngaged] = useState(false), [attempt, setAttempt] = useState(0), [loaded, setLoaded] = useState(false)
  const installing = machine === 'digitakt-ii' && moduleIds.length === 0
  const installCatalog = localInstall?.catalog ?? publishedInstall
  const installPath = localInstall ? 'digitakt-ii-base/' + installCatalog.cores[0].sha256 + '/' : publishedPath
  const inputs = JSON.stringify([machine, release ?? '', file ? [file.name, file.size, file.lastModified] : null, [...moduleIds].sort(), betaUi])
  const key = inputs + '#' + attempt
  const [view, setView] = useState<DigiBuildState>({ phase: 'idle', key: '' })
  const client = useRef<Builder | null>(null), operation = useRef(0), storageRef = useRef(storage)
  useEffect(() => { storageRef.current = storage })
  useEffect(() => () => { client.current?.dispose(); client.current = null }, [installing])
  useEffect(() => {
    if (!engaged || !file || !release) return
    const request = ++operation.current, controller = operation, context = captureSiteDiagnosticContext()
    let started = false
    void requireBuildAccount().then(async () => {
      if (operation.current !== request) return
      started = true
      if (installing) {
        // This installer uses one pinned core. Sound packages arrive after installation.
        if (installCatalog.cores.length !== 1 || installCatalog.mods.length)
          throw new Error('Expected only the Digitakt II base in the installer.')
        client.current ??= createBuilder({
          base: new URL(installPath, document.baseURI).href,
          worker: () => new Worker(new URL('../engine/elektron/builder-worker.ts', import.meta.url), { type: 'module' }),
        })
        return installSteps.prepare(client.current, { catalog: installCatalog, device: 'digitakt-mk2', os: release, stock: file, ids: [], exactPackages: true })
      }
      const { createMachineBuilder, prepareBuild } = await import('../engine/elekloader/machine-build')
      if (operation.current !== request) return
      client.current ??= createMachineBuilder()
      return prepareBuild(client.current, { machine, release, stock: file, moduleIds, betaUi })
    }).then(prepared => {
      if (operation.current !== request || !prepared) return
      setLoaded(true)
      if (!prepared.ok) emitSiteDiagnosticEvent({ event: 'build_failed', phase: 'preparing', buildKind: elekloaderBuildKind(machine), error: 'selection' }, context)
      setView(prepared.ok ? { phase: 'ready', key, enabled: prepared.enabled, check: prepared.check, device: prepared.device } : { phase: 'blocked', key, error: prepared.error, check: prepared.check })
    }).catch(error => {
      if (operation.current !== request) return
      if (started && !isExpectedDiagnosticCancellation(error)) emitSiteDiagnosticEvent({ event: 'build_failed', phase: 'preparing', buildKind: elekloaderBuildKind(machine), error: 'build' }, context)
      setView({ phase: 'blocked', key, error: message(error, 'The builder could not check this selection.') })
    })
    return () => { ++controller.current }
  // `key` captures the machine, release, file identity, selection and retries.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, engaged])
  const state: DigiBuildState = view.key === key ? view : { phase: engaged && file && release ? loaded ? 'checking' : 'loading' : 'idle', key }
  function check() { setEngaged(true); setAttempt(value => value + 1) }
  async function build(version: string) {
    if (state.phase !== 'ready' && state.phase !== 'built' && state.phase !== 'failed') return
    const { enabled, device } = state, request = ++operation.current, builder = client.current!, context = captureSiteDiagnosticContext()
    // the configuration this build is for, even if another is opened while it runs
    const storage = storageRef.current
    let step: BuildProgress = 'composing'
    setView({ phase: 'building', key, enabled, device, log: 'Starting the build…', step })
    let started = false
    try {
      await requireBuildAccount()
      if (operation.current !== request) return
      const { buildStep, buildWithLock, builtLock } = installing ? installSteps : await import('../engine/elekloader/machine-build')
      if (operation.current !== request) return
      started = true
      const named = await builder.version(version, enabled)
      if (operation.current !== request) return
      if (!named.ok) { emitSiteDiagnosticEvent({ event: 'build_failed', phase: 'preparing', buildKind: elekloaderBuildKind(machine), error: 'input' }, context); setView({ phase: 'failed', key, enabled, device, error: named.error ?? 'Check the OS version.' }); return }
      const result = await buildWithLock(builder, enabled, version, named.name, storage?.lock ?? null, line => {
        step = buildStep(line, step)
        if (operation.current === request) setView({ phase: 'building', key, enabled, device, log: line, step })
      })
      if (operation.current !== request) return
      if (!result.ok) emitSiteDiagnosticEvent({ event: 'build_failed', phase: step, buildKind: elekloaderBuildKind(machine), error: 'build' }, context)
      // A second, independent check before the page offers the file (digi-preflight.ts): a refusal is a failed build.
      let preflight: PreflightFacts | undefined
      if (result.ok && file && (PREFLIGHT_MACHINES as readonly string[]).includes(machine)) {
        setView({ phase: 'building', key, enabled, device, log: 'Checking the build against the stock file…', step: 'verifying' })
        try {
          const load = installing ? (name: string) => loadCatalogFile(name, installCatalog, new URL(installPath, document.baseURI).href) : undefined
          preflight = load ? await preflightBuiltFile(machine, file, enabled, result.files, load)
            : await preflightBuiltFile(machine, file, enabled, result.files)
          if (preflight.composed) finishDt2Report(result, preflight.composed)
        } catch (error) {
          if (operation.current !== request) return
          emitSiteDiagnosticEvent({ event: 'build_failed', phase: 'verifying', buildKind: elekloaderBuildKind(machine), error: 'build' }, context)
          setView({ phase: 'failed', key, enabled, device, error: 'The build did not pass the preflight check, so it is not offered.', problems: error instanceof PreflightError ? error.problems : [message(error, 'The preflight could not run.')] })
          if (machine !== 'analog-four-mkii') trackUsage('build_failed', machine)
          return
        }
        if (operation.current !== request) return
      }
      const lock = builtLock(result)
      if (lock && storage && JSON.stringify(lock) !== JSON.stringify(storage.lock)) storage.save(lock)
      setView(result.ok ? { phase: 'built', key, enabled, device, moduleIds: [...moduleIds], result, preflight } : { phase: 'failed', key, enabled, device, error: result.error, result })
      if (machine !== 'analog-four-mkii') trackUsage(result.ok ? 'build_succeeded' : 'build_failed', machine)
    } catch (error) {
      if (operation.current !== request) return
      setView({ phase: 'failed', key, enabled, device, error: message(error, 'The build failed.') })
      // A refused sign-in is not a failed build; a rejected OS version name returns above without counting.
      if (started && !isExpectedDiagnosticCancellation(error)) emitSiteDiagnosticEvent({ event: 'build_failed', phase: step, buildKind: elekloaderBuildKind(machine), error: 'build' }, context)
      if (started && machine !== 'analog-four-mkii') trackUsage('build_failed', machine)
    }
  }
  function cancel() {
    ++operation.current
    client.current?.dispose(); client.current = null
    setEngaged(false); setLoaded(false); setAttempt(value => value + 1)
    setView({ phase: 'idle', key: '' })
  }
  return { state, check, build, cancel }
}
