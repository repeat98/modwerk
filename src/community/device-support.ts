// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import MACHINES from '../devices/machines.generated.json'
import type { MachineProfile } from '../devices/machine-contract'

/** A device may name several maintainers (machine.json `deviceMaintainers`); a person may maintain several devices. */
export type DeviceMaintainer = { login: string; devices: { id: string; name: string }[] }

/** Each maintainer with the devices they maintain, in machine order; the first device decides their place. */
export function deviceMaintainers(): DeviceMaintainer[] {
  const people = new Map<string, DeviceMaintainer>()
  for (const machine of (MACHINES as MachineProfile[]).slice().sort((a, b) => a.order - b.order)) {
    for (const login of machine.deviceMaintainers ?? []) {
      const key = login.toLowerCase()
      const person = people.get(key) ?? { login, devices: [] }
      person.devices.push({ id: machine.id, name: machine.name })
      people.set(key, person)
    }
  }
  return [...people.values()]
}

export function maintainedDevices(login: string | null | undefined) {
  if (!login) return []
  return deviceMaintainers().find(person => person.login.toLowerCase() === login.toLowerCase())?.devices ?? []
}

/** Device names without repeats: the Analog Rytm MKI and MKII are both "Analog Rytm". */
export const deviceNames = (devices: DeviceMaintainer['devices']) => [...new Set(devices.map(device => device.name))]

/** Currencies a maintainer can set a goal in; Ko-fi reports each payment's own currency and only matching ones count. */
export const SUPPORT_CURRENCIES = ['EUR', 'USD', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'JPY'] as const
export type SupportCurrency = typeof SUPPORT_CURRENCIES[number]
export const MAX_SUPPORT_GOAL = 100000

/** A maintainer's card on the support page. `total` is this UTC month's counted tips, or null until the webhook is connected. */
export type MaintainerSupport = { login: string; devices: DeviceMaintainer['devices']; koFiUrl: string; goal: number | null; currency: SupportCurrency; month: string; total: number | null }
/** The signed-in maintainer's own settings in Creator settings. */
export type DeviceSupportSettings = { login: string; devices: DeviceMaintainer['devices']; koFiUrl: string; goal: number | null; currency: SupportCurrency; connected: boolean; owner: boolean }

export function supportGoal(value: unknown): number | null {
  if (value === null || value === '' || value === undefined) return null
  const number = typeof value === 'string' ? Number(value) : value
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > MAX_SUPPORT_GOAL) throw new Error('Enter a monthly goal from 1 to ' + MAX_SUPPORT_GOAL.toLocaleString('en') + ', in whole units.')
  return number
}

export function supportCurrency(value: unknown): SupportCurrency {
  if (!SUPPORT_CURRENCIES.includes(value as SupportCurrency)) throw new Error('Choose one of ' + SUPPORT_CURRENCIES.join(', ') + '.')
  return value as SupportCurrency
}

export function money(amount: number, currency: string) {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount) }
  catch { return Math.round(amount) + ' ' + currency }
}
