import { useEffect, useState } from 'react'
import { api, CommunityApiError, type PublicMedia } from './api'
import { useCommunity } from './context'
import { MODULE_STATISTICS_CHANGED } from './module-statistics'
import { communityModule } from './modules'

// likes and liked are the bookmark count and the member's bookmark at the time of the read.
type Data = {
  likes: number; liked: boolean; downloads?: number; downloadsStarted?: string | null
  discussionCount?: number; sharedConfigurations?: number; worksReports?: number; media: PublicMedia[]
}
type Result = { id: string; member?: string; data?: Data; error?: string; syncing?: boolean }

/** The guide, counts and feedback controls share one read. Pages can publish a new module before the community API does. */
export function useModuleCommunity(id: string) {
  const { session, loading } = useCommunity()
  const member = session.user?.id
  const [result, setResult] = useState<Result>()
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!session.available) return
    let active = true, latest = 0
    function load() {
      const request = ++latest
      void api<Data>('/modules/' + id).then(data => {
        if (active && request === latest) setResult({ id, member, data })
      }).catch(error => {
        if (!active || request !== latest) return
        // Never reinterpret a missing set, a removed contribution or a network failure as a new release.
        const syncing = error instanceof CommunityApiError && error.status === 404 && !!communityModule(id)
        setResult(syncing ? { id, member, syncing } : { id, member, error: error instanceof Error ? error.message : 'Community figures unavailable.' })
      })
    }
    load()
    window.addEventListener(MODULE_STATISTICS_CHANGED, load)
    window.addEventListener('focus', load)
    return () => {
      active = false
      window.removeEventListener(MODULE_STATISTICS_CHANGED, load)
      window.removeEventListener('focus', load)
    }
  }, [id, member, session.available, revision])
  const current = session.available && result?.id === id && result.member === member ? result : undefined
  const count = current?.data?.worksReports
  return {
    data: current?.data, error: current?.error, syncing: !!current?.syncing,
    checking: session.available ? !current : !!loading,
    workingCount: count !== undefined && Number.isSafeInteger(count) && count >= 0 ? count : null,
    retry: () => setRevision(value => value + 1),
  }
}
