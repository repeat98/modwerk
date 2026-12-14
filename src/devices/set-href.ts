import { DT2_SET_ROUTE, deviceHref } from './registry'
import { isZoomSetDevice } from './zoom-effects'
import { zoomHubHref } from './zoom-hub-route'

/** Where a machine's module set opens: the Octatrack's and the Digitakt II's on their own page (#octatrack/set,
 * #digitakt-ii/set, which shows the beta gate to people without beta access), a Zoom pedal's on its pedal page, and
 * every other machine's on its configuration page. */
export function machineSetHref(device: string) {
  if (isZoomSetDevice(device)) return zoomHubHref(device, 'set')
  return device === 'digitakt-ii' ? '#' + DT2_SET_ROUTE : deviceHref(device, 'configuration')
}
