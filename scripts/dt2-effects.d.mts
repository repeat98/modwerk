import type { Dt2EffectRecord } from '../src/devices/dt2-base-effects'

type EffectDocument = Omit<Dt2EffectRecord, 'id' | 'listName' | 'summary' | 'screens' | 'section'> & {
  name: string; credits: string | null; reference: string | null
  sound: { sources: string[]; api: 'set' | 'params'; stateBytes: number; entry?: string; init?: string } | null
}
export function readEffects(base?: string): { folder: string; symbol: string; path: string; doc: EffectDocument }[]
export function readListings(base?: string): Dt2EffectRecord[]
export function capturesOwed(effect: Pick<Dt2EffectRecord, 'sendOnly' | 'setup' | 'screens'>): ('insert' | 'setup' | 'send')[]
export const LISTING_SHOWS: readonly ['insert', 'setup', 'send']
