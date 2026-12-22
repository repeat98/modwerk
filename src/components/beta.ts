import { Dt2Link } from '../engine/elektron/dt2-unit-link'
// The Octatrack base path's views and the USB link (hasOctatrackBase), and the Zoom pedal pages (hasBetaUi). App
// imports this module on demand, so visitors without that access never download it.
import { OctatrackLink } from '../engine/elekloader/octatrack-link'
import { moduleSetKit } from '../engine/elekloader/module-set'
import { ZoomLink } from '../engine/zoom/zoom-link'
export { OctatrackHub } from './OctatrackHub'
export { ZoomHub, ZoomSidebarStatus } from './ZoomHub'
export { Dt2Unit, ModelCyclesUnit, RytmUnit, ElektronLoadWidget } from './ModelCyclesUnit'
export { ZoomLoadWidget } from './ZoomLoad'
export { ZoomBaseDialog } from './ZoomBaseDialog'
export { LoadDialog } from './LoadDialog'
export { InstrumentItem } from './InstrumentItem'
export { CardSetDownload } from './UnitPanel'
export { ModuleGrid, StateChip } from './ModuleGrid'
export { ModuleDialog } from './ModuleDialog'
export { OctatrackActivity, OctatrackLoadWidget, OctatrackStatus, OctatrackSidebarStatus } from './OctatrackStatus'
export { BaseInstallDialog } from './BaseInstallDialog'
export { BetaModuleSets } from './BetaModuleSets'
export { OctatrackDiagnosticsCollector, OctatrackDiagnosticsSettings } from './OctatrackDiagnostics'
export { PutBackModules } from './PutBackModules'

/** The site's one link to the unit: module set loads from the site's packages. */
export function createUsbKit() {
  const link = new OctatrackLink()
  return { link, ...moduleSetKit(link) }
}

/** The site's link to a Zoom MultiStomp over Web MIDI (read-only for now). */
export const createZoomLink = () => new ZoomLink()
export { Dt2Hub, Dt2SetGrid, Dt2SidebarItem, Dt2Sync, Dt2LoadWidget } from './Dt2Hub'
export { Dt2BetaGate } from './Dt2BetaGate'
export { Dt2BaseDialog } from './Dt2BaseDialog'
export { DT2_SYNC } from './sync-machine'
export const createDt2Link = () => new Dt2Link()
export { dt2Inventory, prepareDt2Set } from '../engine/elektron/dt2-module-set'
