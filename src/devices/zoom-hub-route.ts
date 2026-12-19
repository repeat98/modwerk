import { DEVICES_BY_ID, isZd2Pedal, type DeviceProfile } from './registry'

/** The Zoom pedal page's views (ZoomHub.tsx): `#<machine>/pedal` is Status. */
export type ZoomHubView = 'status' | 'backups' | 'setup' | 'set' | 'editor'
const PATHS: Record<ZoomHubView, string> = { status: '', backups: '/backups', setup: '/setup', set: '/set', editor: '/editor' }
/** The pedals whose page has the patch Editor: the MS-70CDR, and the MS-50G (its edit buffer read on Zoom's 3.10). */
export const ZOOM_EDITOR_DEVICES: readonly string[] = ['zoom-ms-70cdr', 'zoom-ms-50g']
export const zoomHubHref = (deviceId: string, view: ZoomHubView = 'status') => '#' + deviceId + '/pedal' + PATHS[view]

/** `#zoom-ms-70cdr/pedal`, `…/pedal/backups`, `…/pedal/setup`, `…/pedal/editor`, `…/pedal/set` (the set you edit): a Zoom machine's pedal page, or undefined.
 * The ZD2 pedals have none: the page's link installs ZDL effects into the ZDL pedals' effect list. */
export function parseZoomHubRoute(route: string): { device: DeviceProfile; view: ZoomHubView } | undefined {
  const match = /^([a-z0-9-]+)\/pedal(?:\/(backups|setup|set|editor))?$/.exec(route)
  const device = match && DEVICES_BY_ID[match[1]]
  if (match?.[2] === 'editor' && !ZOOM_EDITOR_DEVICES.includes(device?.id ?? '')) return undefined
  return device && device.family === 'zoom' && !isZd2Pedal(device) ? { device, view: (match![2] as ZoomHubView | undefined) ?? 'status' } : undefined
}
