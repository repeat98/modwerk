// SPDX-License-Identifier: GPL-3.0-or-later
export type SleeveRecipe = { readonly width: number; readonly height: number; readonly viewBox: string; readonly quality: number }
export type SleeveMode = 'fresh' | 'cache'
export type SleeveKeyInputs = { recipe: SleeveRecipe; code: string; versions: Record<string, string | undefined>; platform: string; arch: string }
export type SleevePrice = { capCpuMs: number; fail: boolean }
export type SleeveThumbnail = { image: Buffer; entry: string; rendered: boolean }
export type Sleeves = {
  readonly dir: string
  readonly folder: string
  readonly mode: SleeveMode
  key(svg: Uint8Array): string
  listed(svg: Uint8Array): boolean
  thumbnail(name: string, svg: Buffer, render: (svg: Buffer) => Promise<Buffer>, options?: { keep?: boolean }): Promise<SleeveThumbnail>
  keep(entries: readonly string[]): void
  close(): { renders: number; hits: number; pruned: number }
}
export const RECIPE: SleeveRecipe
export const USABLE: { readonly minBytes: number; readonly minDeviation: number }
export const UNUSED_MS: number
export function sha256(bytes: Uint8Array | string): string
export function codeHash(paths: readonly string[]): string
export function keyInputs(codePaths: readonly string[]): SleeveKeyInputs
export function keySpace(inputs: SleeveKeyInputs): string
export function sleeveKey(inputs: SleeveKeyInputs & { svg: Uint8Array }): string
export function sleeveMode(env?: Record<string, string | undefined>): SleeveMode
export function cacheDir(root: string, env?: Record<string, string | undefined>): string
export function sleevePrice(mode: SleeveMode, env?: Record<string, string | undefined>): SleevePrice | null
export function unusable(image: unknown, recipe?: SleeveRecipe): Promise<string | null>
export function openSleeves(options: { dir: string; mode?: SleeveMode; inputs: SleeveKeyInputs; validate?: (image: unknown, recipe: SleeveRecipe) => Promise<string | null> }): Sleeves
