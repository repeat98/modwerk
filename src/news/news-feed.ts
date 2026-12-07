import { BASE_RELEASES, BASE_MACHINE_NAMES, baseReleaseDays, type BaseMachineId, type BaseRelease } from '../components/base-releases'
import { modulePageHref } from '../community/modules'

/** What /api/news returns (server/news-mail.ts publicNewsMails, server/announcements.ts publicAnnouncementItems). */
export type NewsMail = { id: string; subject: string; body: string; sent_at: string }
export type NewsAnnouncement = { id: string; title: string; excerpt: string; url: string | null; module_id: string | null; created_at: string }
export type NewsResponse = { mails: NewsMail[]; announcements: NewsAnnouncement[] }

export const NEWS_DESCRIPTION = 'What is new on Modwerk: every news mail, each base firmware release for the Octatrack, Analog Rytm and MS-70CDR, and announcements, newest first.'

export type NewsKind = 'mail' | 'base' | 'announcement'
export const NEWS_KINDS: { id: NewsKind | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mail', label: 'News mail' },
  { id: 'base', label: 'Base firmware' },
  { id: 'announcement', label: 'Announcements' },
]

/** One entry on the News page. `day` is its UTC day, `at` the instant it sorts by. */
export type NewsItem = { id: string; day: string; at: number } & (
  | { kind: 'mail'; title: string; body: string }
  | { kind: 'base'; machine: BaseMachineId; machineName: string; release: BaseRelease }
  | { kind: 'announcement'; title: string; body: string; href: string | null }
)

/** A D1 timestamp ("2026-11-30 10:15:00", UTC) or an ISO one, as milliseconds; NaN when it is neither. */
const instant = (value: string) => Date.parse(/^\d{4}-\d{2}-\d{2} \d/.test(value) ? value.replace(' ', 'T') + 'Z' : value)
/** An announcement opens its own link, else its module's page. */
const announcementHref = (item: NewsAnnouncement) => item.url ?? (item.module_id ? modulePageHref(item.module_id) : null)

/** News mails, announcements and every machine's base releases in one list, newest first. A base release counts from the
 * end of its release day, so it sorts above a mail sent the same day, which is usually about it. */
export function newsFeed(news: NewsResponse | null, releases: Record<BaseMachineId, BaseRelease[]> = BASE_RELEASES): NewsItem[] {
  const items: NewsItem[] = []
  for (const mail of news?.mails ?? []) {
    const at = instant(mail.sent_at)
    if (!Number.isNaN(at)) items.push({ kind: 'mail', id: 'mail-' + mail.id, day: new Date(at).toISOString().slice(0, 10), at, title: mail.subject, body: mail.body })
  }
  for (const item of news?.announcements ?? []) {
    const at = instant(item.created_at)
    if (!Number.isNaN(at)) items.push({ kind: 'announcement', id: item.id, day: new Date(at).toISOString().slice(0, 10), at, title: item.title, body: item.excerpt, href: announcementHref(item) })
  }
  for (const machine of Object.keys(releases) as BaseMachineId[]) {
    const days = baseReleaseDays(machine, releases[machine])
    releases[machine].forEach((release, index) => {
      const day = days[index], at = Date.parse(day + 'T23:59:59Z')
      // Within one machine the changelog's order wins: a release listed earlier is newer, even on the same day.
      if (!Number.isNaN(at)) items.push({ kind: 'base', id: 'base-' + machine + '-' + (release.version ?? release.note), day, at: at - index, machine, machineName: BASE_MACHINE_NAMES[machine], release })
    })
  }
  return items.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
}

/** The feed in months, newest first, each with its heading ("December 2026"). */
export function newsMonths(items: NewsItem[]) {
  const months: { month: string; label: string; items: NewsItem[] }[] = []
  for (const item of items) {
    const month = item.day.slice(0, 7)
    if (months.at(-1)?.month !== month) months.push({ month, label: new Date(month + '-01T00:00:00Z').toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }), items: [] })
    months.at(-1)!.items.push(item)
  }
  return months
}
