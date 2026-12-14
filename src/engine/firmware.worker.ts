/// <reference lib="webworker" />
import { SITE_HIATUS, PAUSE_MESSAGE } from '../config/hiatus'
import { createEngineSession } from './session'
import type { EngineRequest } from './protocol'
const scope = self as DedicatedWorkerGlobalScope
const handle = createEngineSession((response, transfer = []) => scope.postMessage(response, transfer))
scope.onmessage = (event: MessageEvent<EngineRequest>) => {
  if (SITE_HIATUS && event.data.type === 'base') {
    scope.postMessage({ id: event.data.id, type: 'error', message: PAUSE_MESSAGE })
    return
  }
  void handle(event.data)
}
