import { useEffect, useState, type RefObject } from 'react'
import { moduleAvailabilityError } from '../catalog/availability'
import { atLimit, limitedCount, LIMIT_REACHED, overLimitMessage, SET_MODULE_LIMIT } from '../catalog/set-limit'
import { STOCK_EFFECT_NAMES } from '../catalog/stock-effects'
import { configurationDevice, type Configuration } from '../config/workspace'
import { estimateCombination, isDigiDevice } from '../devices/digi-mods'
import { DEVICES_BY_ID } from '../devices/registry'
import { machineSetHref } from '../devices/set-href'
import { isZoomSetDevice } from '../devices/zoom-effects'
import { Icon } from './Icon'
import layers from './layers.svg'

function selectionDetails(set: Configuration, betaAccess: boolean) {
  const device = configurationDevice(set)
  if (device === 'octatrack') {
    const limitIssue = overLimitMessage(set.moduleIds, 'sync') || (atLimit(set.moduleIds) ? LIMIT_REACHED : '')
    const removed = (set.removedStockFx ?? []).map(key => STOCK_EFFECT_NAMES[key] ?? key)
    return {
      value: `${limitedCount(set.moduleIds)}/${SET_MODULE_LIMIT}`, unit: 'modules', fraction: limitedCount(set.moduleIds) / SET_MODULE_LIMIT,
      resources: `${limitedCount(set.moduleIds)} of ${SET_MODULE_LIMIT} modules toward the set limit`,
      effects: removed.length ? `${removed.join(', ')} ${removed.length === 1 ? 'is' : 'are'} marked off in the stock FX menus.` : 'All stock FX kept.',
      issues: [
        moduleAvailabilityError(set.moduleIds, betaAccess),
        limitIssue,
        removed.length ? 'USB sync requires all stock FX.' : '',
      ].filter(Boolean),
    }
  }
  if (isDigiDevice(device)) {
    const estimate = estimateCombination(device, set.moduleIds)
    const kib = (bytes: number) => (bytes / 1024).toFixed(1)
    return {
      value: `${Math.round(100 * estimate.usedBytes / estimate.areaBytes)}%`, unit: 'memory', fraction: estimate.usedBytes / estimate.areaBytes,
      resources: device === 'digitakt-ii'
        ? `Estimated USB module memory is ${kib(estimate.usedBytes)} of ${kib(estimate.areaBytes)} KiB. The base uses separate memory.`
        : `Estimated memory use is ${kib(estimate.usedBytes)} of ${kib(estimate.areaBytes)} KiB`,
      issues: [
        ...(!estimate.fits ? ['Over the shared memory limit. Remove a module.'] : []),
        ...estimate.clashes.map(clash => `${clash.mods.join(' and ')} cannot be used together (${clash.claim}).`),
      ],
    }
  }
  if (isZoomSetDevice(device)) {
    // Free space depends on the files already on the pedal.
    const count = set.moduleIds.length, unit = count === 1 ? 'effect' : 'effects'
    return { value: String(count), unit, resources: `${count} ${unit} selected`, issues: [] }
  }
}

// Mixed libraries can change under a stationary viewport, e.g. after searching or removing a bookmark.
function useVisibleMachine(follow?: RefObject<HTMLElement | null>) {
  const [machine, setMachine] = useState<string>()
  useEffect(() => {
    const main = follow?.current
    if (!main) return
    let sections: HTMLElement[] = []
    const measure = () => {
      const viewport = main.getBoundingClientRect()
      let largest = 0, visible: string | undefined
      for (const section of sections) {
        const bounds = section.getBoundingClientRect()
        const height = Math.min(viewport.bottom, bounds.bottom) - Math.max(viewport.top, bounds.top)
        if (height > largest) {
          largest = height
          visible = section.dataset.machine
        }
      }
      setMachine(visible)
    }
    const resize = typeof ResizeObserver !== 'undefined' && new ResizeObserver(measure)
    const refresh = () => {
      sections = [...main.querySelectorAll<HTMLElement>('.machine-section[data-machine]')]
      if (resize) {
        resize.disconnect()
        resize.observe(main)
        for (const section of sections) resize.observe(section)
      }
      measure()
    }
    const changes = new MutationObserver(refresh)
    changes.observe(main, { childList: true, subtree: true })
    main.addEventListener('scroll', measure, { passive: true })
    refresh()
    return () => {
      changes.disconnect()
      if (resize) resize.disconnect()
      main.removeEventListener('scroll', measure)
    }
  }, [follow])
  return machine
}

export function LibrarySelection({ sets, betaAccess, collapsible = false, follow }: {
  sets: readonly Configuration[]; betaAccess: boolean; collapsible?: boolean; follow?: RefObject<HTMLElement | null>
}) {
  const machine = useVisibleMachine(follow)
  const entries = sets.flatMap(set => {
    if (follow && configurationDevice(set) !== machine) return []
    if (!set.moduleIds.length && !set.removedStockFx?.length) return []
    const details = selectionDetails(set, betaAccess)
    return details ? [{ set, device: configurationDevice(set), ...details }] : []
  })
  const issueCount = entries.reduce((count, entry) => count + entry.issues.length, 0)
  const content = entries.map(({ set, device, resources, effects, issues }) => <div key={device} className="library-selection-device">
    <a href={machineSetHref(device)} aria-label={`Review ${DEVICES_BY_ID[device].name} configuration ${set.name}`}>
      <span><strong>{DEVICES_BY_ID[device].name}</strong><small>{set.name}</small></span><Icon name="arrow" size={14} />
    </a>
    <p>{resources}</p>
    {effects && <p>{effects}</p>}
    {issues.length > 0 && <ul>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
  </div>)

  return <>
    {!follow && <p className="sr-only" role="status">{entries.length ? entries.map(entry => [`${DEVICES_BY_ID[entry.device].name}, ${entry.resources}.`, entry.effects, ...entry.issues].filter(Boolean).join(' ')).join(' ') : 'No selections to check.'}</p>}
    {entries.length > 0 && (collapsible ? <details className="library-selection">
      <summary>Selection details{issueCount > 0 && <> <span>{issueCount} {issueCount === 1 ? 'issue' : 'issues'}</span></>}</summary>
      <div className="library-selection-list">{content}</div>
    </details> : <div className="set-widget">
      {entries.map(({ device, set, value, unit, fraction, resources, effects, issues }) => {
        const name = DEVICES_BY_ID[device].name
        const detail = [set.name, resources, effects, ...issues].filter(Boolean).join('\n')
        return <a key={device} className={'selection-widget' + (issues.length ? ' is-near' : '')}
          href={machineSetHref(device)} aria-label={`Open ${name} set, ${detail}`} title={detail}>
          {issues.length ? <Icon name="warn" size={14} /> : <img src={layers} width="14" height="14" alt="" />}
          <span className="set-machine">{name}</span>
          {import.meta.env.DEV && <span hidden className="set-name">{set.name}</span>}
          <span className="set-usage"><strong>{value}</strong> <span>{unit}</span></span>
          {import.meta.env.DEV && fraction !== undefined && <span hidden className="set-meter" aria-hidden="true">
            <span style={{ width: Math.min(fraction * 100, 100) + '%' }} />
          </span>}
        </a>
      })}
    </div>)}
  </>
}
