import type { ReactNode } from 'react'
import type { DeviceProfile } from '../devices/registry'
import { DeviceImage } from '../devices/DeviceImage'

export function UnitStatusHero({ device, title = device.name, led, line, action, children }: {
  device: DeviceProfile; title?: string; led: string; line: ReactNode; action?: ReactNode; children?: ReactNode
}) {
  return <header className="hub-hero">
    <DeviceImage device={device} eager />
    <div>
      <h2 className="hub-view-title">{title}</h2>
      <p role="status"><span className={'unit-led is-' + led} aria-hidden="true" />{line}</p>
      {children}
    </div>
    {action}
  </header>
}
