import { FirmwareReaderError } from '../engine/firmware-errors'
import { createDigiFirmwareClient, type DigiFirmwareClient } from '../engine/elektron/firmware-client'
import { createFirmwareClient, type FirmwareClient } from '../engine/client'
import { observeSiteDiagnosticOperation } from '../community/site-diagnostic-events'
import { elekloaderBuildKind, type DiagnosticBuildKind, type DiagnosticBuildPhase, type DiagnosticBuildError } from '../community/octatrack-diagnostics-contract'
/**
 * The firmware worker is a 1.6 MB chunk that only the configuration pages need. This wrapper
 * has the engine client's interface but creates it, and with it the worker, on the first
 * request, so forum and library visits never download or start it.
 */
export function createLazyFirmwareClient(create: () => FirmwareClient = createFirmwareClient): FirmwareClient {
  let client: FirmwareClient | null = null, disposed = false, cancellation = 0
  const engine = () => {
    if (disposed) throw new Error('The local firmware worker was closed.')
    return client ??= create()
  }
  const observe = <T>(operation: () => Promise<T>, buildKind: DiagnosticBuildKind, phase: () => DiagnosticBuildPhase, error: DiagnosticBuildError) => {
    const started = cancellation
    return observeSiteDiagnosticOperation(operation, () => ({ event: 'build_failed', buildKind, phase: phase(), error }), () => !disposed && cancellation === started)
  }
  return {
    inspect: file => observe(() => engine().inspect(file), 'octatrack-firmware', () => 'preparing', 'input'),
    buildBase: (layout, step) => observe(() => engine().buildBase(layout, step), 'octatrack-base', () => 'building', 'build'),
    clear: () => { ++cancellation; return client?.clear() ?? Promise.resolve() },
    dispose: () => { disposed = true; ++cancellation; client?.dispose(); client = null },
  }
}

/** Start the Digi reader eagerly. A later inspection can replace one that failed to start or stopped. */
export function createObservedDigiFirmwareClient(create: () => DigiFirmwareClient = createDigiFirmwareClient): DigiFirmwareClient {
  let client: DigiFirmwareClient | undefined, disposed = false
  function open() {
    try { return create() }
    catch (cause) { throw new FirmwareReaderError('The local firmware reader could not start.', { cause }) }
  }
  try { client = open() } catch { /* Retry startup on the first inspection. */ }
  async function inspect(...args: Parameters<DigiFirmwareClient['inspect']>) {
    if (disposed) throw new FirmwareReaderError('The local firmware reader was closed.')
    const reader = client ??= open()
    try { return await reader.inspect(...args) }
    catch (error) {
      if (error instanceof FirmwareReaderError && reader === client) { reader.dispose(); client = undefined }
      throw error
    }
  }
  return {
    inspect: (machine, file) => observeSiteDiagnosticOperation(() => inspect(machine, file), () => ({ event: 'build_failed', buildKind: elekloaderBuildKind(machine), phase: 'preparing', error: 'input' }), () => !disposed),
    dispose: () => { disposed = true; client?.dispose() },
  }
}
