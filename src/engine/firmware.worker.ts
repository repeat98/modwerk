/// <reference lib="webworker" />
import { FIRMWARE_PAUSED, PAUSE_MESSAGE } from '../config/hiatus'
import { createEngineSession } from './session'
import type { EngineRequest } from './protocol'
const scope = self as DedicatedWorkerGlobalScope
const handle = createEngineSession((response, transfer = []) => scope.postMessage(response, transfer))
scope.onmessage = (event: MessageEvent<EngineRequest>) => {
  if (FIRMWARE_PAUSED && event.data.type === 'base') {
    scope.postMessage({ id: event.data.id, type: 'error', message: PAUSE_MESSAGE })
    return
  }
  void handle(event.data)
}
