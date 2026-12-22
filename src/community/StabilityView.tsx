// SPDX-License-Identifier: GPL-3.0-or-later OR Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { useState } from 'react'
import { useStability } from './useStability'
import { StabilityMachines } from './StabilityAdmin'
import { hasStability } from './stability-contract'
import './stability-admin.css'

const LIVE = 'octatrack'
const NOTICE = 'Independent and unofficial; not affiliated with or endorsed by any instrument maker.'

/** #stability-view/<secret>: the Stability view a private link opens, read-only and without an account
 * (GET /api/stability/shared, docs/STATISTICS.md "Share links"). The admin view's machine tabs and report, read every
 * 30 s while visible, with no admin workspace, share controls or links into it. `token` is null for a route that cannot
 * hold a secret. The secret goes only into the X-Stability-Share header: never the title, a log or a URL. */
export function StabilityView({ token }: { token: string | null }) {
  const [machine, setMachine] = useState<string | null>(null)
  const stability = useStability(token !== null && hasStability(machine ?? LIVE), token ?? '', machine ?? LIVE)
  if (token === null || stability.gone) return <div className="stability-admin stability-view">
    <section className="configuration-section stability-gone" aria-labelledby="stability-gone-title">
      <h1 id="stability-gone-title">This link has expired or was withdrawn</h1>
      <p>Private Stability links open for a limited time, and Modwerk can withdraw one at any time. If you still need the figures, ask the person who sent you the link for a new one.</p>
      <a className="button button-quiet" href="#overview">Open Modwerk</a>
    </section>
    <p className="stability-view-notice">{NOTICE}</p>
  </div>
  return <div className="stability-admin stability-view">
    <header className="stability-view-head">
      <h1>Stability · shared by Modwerk</h1>
      <p>A private preview of anonymous figures from the people who share diagnostics with Modwerk, updated hourly.</p>
    </header>
    <StabilityMachines selected={machine} stability={stability} onSelect={setMachine} />
    <p className="stability-view-notice">{NOTICE}</p>
  </div>
}
