// SPDX-License-Identifier: GPL-3.0-or-later
import type { CatalogMod } from '../engine/elektron/builder-catalog'
import { kitCapacityProblem, type kitBudget } from '../engine/elekloader/kit-budget'
import { storageProblem, type StorageBudget } from '../engine/elekloader/mod-storage-budget'
import { Icon } from './Icon'

export function DigiCompatibilityPanel({ incompatible, hasSelection, mobile, kit, storage, builderDevice = '' }: {
  incompatible: boolean; hasSelection: boolean; mobile: boolean; kit?: ReturnType<typeof kitBudget<CatalogMod>>
  storage?: StorageBudget; builderDevice?: string
}) {
  const kitProblem = (kit && kitCapacityProblem(kit)) || storageProblem(storage, builderDevice)
  const conflict = incompatible || !!kitProblem
  return <section className={'compatibility-panel compatibility-' + (conflict ? 'conflict' : 'clear')} aria-live="polite" aria-labelledby="digi-compatibility-title">
    <div className="compatibility-heading">
      <span className="compatibility-icon"><Icon name={conflict ? 'sliders' : 'shield'} size={20}/></span>
      <div>
        <h2 id="digi-compatibility-title">{conflict ? 'Your selection needs a change' : hasSelection ? 'No declared conflicts' : 'Choose your modules'}</h2>
        <p>{kitProblem ?? (incompatible ? 'Review the resources below and choose a compatible set.' : hasSelection
          ? mobile ? 'Module claims were checked. Placement checks happen on a computer with your base firmware.' : 'Choose your base firmware for placement checks.'
          : 'Add a module from the library, or build the core alone. Compatibility updates as you make changes.')}</p>
      </div>
    </div>
    {kit && <div className="build-report">
      <p><strong>Kit data</strong> · {kit.used} / {kit.limit} bytes{kit.unknown && ' confirmed'}</p>
      {!kitProblem && kit.unknown && <p>Kit size unknown</p>}
      {kit.packages.length > 0 && <ul className="build-problems">{kit.packages.map(mod => {
        const requiredBy = kit.packages.filter(parent => parent.requires.includes(mod.id)).map(parent => parent.title)
        return <li key={mod.file}>
          <strong>{mod.title}</strong> {mod.version} · {mod.kitDataBytes == null ? 'Unknown size' : mod.kitDataBytes + ' bytes'}
          {requiredBy.length > 0 && <> · Required by {requiredBy.join(', ')}</>}
        </li>
      })}</ul>}
    </div>}
    {storage && (storage.scopes.length > 0 || storage.unknown.length > 0) && <div className="build-report">
      {storage.scopes.map(({ scope, used, room, users }) => <p key={scope}><strong>{scope[0].toUpperCase() + scope.slice(1)} storage</strong> · {used} / {room} bits · {users.map(user => user.title + ' ' + user.bits).join(', ')}</p>)}
      {storage.unknown.length > 0 && <p>Storage unknown for {storage.unknown.join(', ')}: the build checks it.</p>}
    </div>}
  </section>
}
