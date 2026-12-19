import { apiUrl } from '../hosting'
import { BASE_GUIDE_STEPS, DT2_BASE_GUIDE_STEPS, type Dt2BaseGuideStep, BASE_INSTALL_COUNTS, BASE_INSTALL_FAILURES, SYNC_FAILURE_REASONS, type BaseGuideStep, type SyncFailureReason, DIAGNOSTIC_INVITATION_PLACEMENTS, INVITATION_COUNTS, type BaseInstallStage, type DiagnosticInvitationOutcome, type DiagnosticInvitationPlacement, type OctatrackCount, type OctatrackStepCount } from './octatrack-diagnostics-contract'
import type { AnnouncementCountEvent, BookmarkPromptCount, SignInPromptOutcome, SiteCount, SupportPromptCount, UsageDevice, UsageEvent } from './usage-contract'
import { visitSource } from './visit-source'
import { usagePage } from './usage-pages'
import { USAGE_CONSENT_VERSION } from '../legal/policy'
import { canTrackModuleDownload } from './module-downloads'
import { publishedBinding as baseBinding } from '../engine/elekloader/octatrack-publication.ts'
const preferenceKey = 'octamod.usage.consent', visitorKey = 'octamod.usage.daily-visitor', configurationsKey = 'octamod.usage.started-configurations'
let withdrawnForThisPage=false
/** Saved only when a visitor objects to identifier-free counts; nothing is stored while they are allowed. */
const anonymousOffKey = 'modwerk.usage.anonymous-off'
const anonymousConfigurations = new Set<string>()
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
export function browserRequestsPrivacy() { return typeof navigator !== 'undefined' && (navigator.doNotTrack === '1' || (navigator as Navigator & {globalPrivacyControl?: boolean}).globalPrivacyControl === true) }
export function usageAllowed() {
  try {
    if(withdrawnForThisPage || typeof window === 'undefined' || browserRequestsPrivacy())return false
    const saved:unknown=JSON.parse(localStorage.getItem(preferenceKey)??'null')
    if(!saved||typeof saved!=='object')return false
    const consent=saved as {version?:unknown;acceptedAt?:unknown}
    return consent.version===USAGE_CONSENT_VERSION && typeof consent.acceptedAt==='string' && Number.isFinite(Date.parse(consent.acceptedAt)) && Date.now()>=Date.parse(consent.acceptedAt) && Date.now()-Date.parse(consent.acceptedAt)<180*86400000
  } catch { return false }
}
export function setUsageAllowed(enabled: boolean) {
  if(!enabled)withdrawnForThisPage=true
  try {
    if(enabled&&!browserRequestsPrivacy())localStorage.setItem(preferenceKey,JSON.stringify({version:USAGE_CONSENT_VERSION,acceptedAt:new Date().toISOString()}))
    else {localStorage.removeItem(preferenceKey);localStorage.removeItem(visitorKey);localStorage.removeItem(configurationsKey)}
    localStorage.removeItem('octamod.usage.opt-out')
    if(enabled&&!browserRequestsPrivacy())withdrawnForThisPage=false
    lastPage = ''
    return true
  } catch {return false}
}
/** Identifier-free counts need no device storage or identifiers; Do Not Track, Global Privacy Control and a saved objection stop them. */
export function anonymousCountsAllowed() {
  if(typeof window === 'undefined' || browserRequestsPrivacy())return false
  try { return localStorage.getItem(anonymousOffKey)!=='1' } catch { return true }
}
export function setAnonymousCountsAllowed(enabled: boolean) {
  try { if(enabled)localStorage.removeItem(anonymousOffKey); else localStorage.setItem(anonymousOffKey,'1'); return true } catch { return false }
}
function countAnonymously(body: {event: UsageEvent; device?: UsageDevice; page?: string} | {event: OctatrackCount} | {event: OctatrackStepCount; detail?: string} | {event: 'module_download'; moduleId: string} | {event: AnnouncementCountEvent; announcementId: string} | {event: SiteCount; detail: string}) {
  try {void fetch(apiUrl('/usage/count'),{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).catch(()=>{})} catch { /* Counts never block device work. */ }
}
/** A fixed action counter, independent of optional technical diagnostics. Never pass device data here. A failed sync
 * also counts its one fixed reason (`usb_sync_failed_reason`, syncFailureReason), anything outside the list as `other`. */
export function countOctatrackAction(event: OctatrackCount, reason?: SyncFailureReason) {
  if (!anonymousCountsAllowed()) return
  countAnonymously({event})
  if (event === 'usb_sync_failed' && reason) countAnonymously({event: 'usb_sync_failed_reason', detail: (SYNC_FAILURE_REASONS as readonly string[]).includes(reason) ? reason : 'other'})
}
/** How far a run of the install guide got (BASE_GUIDE_STEPS), through the same identifier-free path: the step's fixed
 * name only. */
export function countBaseGuideStep(step: BaseGuideStep) {
  if (anonymousCountsAllowed() && (BASE_GUIDE_STEPS as readonly string[]).includes(step)) countAnonymously({event: 'base_guide_step', detail: step})
}
/** How far a run of the Digitakt II's install guide got (DT2_BASE_GUIDE_STEPS), the same way: the step's fixed name only. */
export function countDt2BaseGuideStep(step: Dt2BaseGuideStep) {
  if (anonymousCountsAllowed() && (DT2_BASE_GUIDE_STEPS as readonly string[]).includes(step)) countAnonymously({event: 'dt2_base_guide_step', detail: step})
}
/** The base install guide's steps, through the same identifier-free path: only the step's fixed name and, for
 * `failed`, one fixed reason (anything else is sent as `other`). Never pass device, module or error text here. */
export function countBaseInstall(stage: BaseInstallStage, detail?: string) {
  const event = BASE_INSTALL_COUNTS[stage]
  if (!event || !anonymousCountsAllowed()) return
  countAnonymously(stage === 'failed' ? {event, detail: (BASE_INSTALL_FAILURES as readonly string[]).includes(detail ?? '') ? detail : 'other'} : {event})
}
const GUIDE_COUNTED = 'modwerk.octatrack.base-guide-counted'
let guideCountedHere = ''
/** The guide's steps as App reports them. The guide opens by itself (`automatic`) on each visit until this browser reads
 * a unit with a base, or the unit's base is older: such an opening counts once per browser and published base, one the
 * member opened always. The counts are openings, not people. */
export function countBaseGuide(stage: BaseInstallStage, detail: string | undefined, automatic: boolean, base = baseBinding.identity) {
  if (stage === 'opened' && automatic) {
    let counted = guideCountedHere
    try { counted = localStorage.getItem(GUIDE_COUNTED) ?? counted; localStorage.setItem(GUIDE_COUNTED, base) } catch { /* once per visit */ }
    guideCountedHere = base
    if (counted === base) return
  }
  countBaseInstall(stage, detail)
}
/** The diagnostics invitation's answers by where it was shown, so the share rate can be read without knowing who. */
export function countDiagnosticsInvitation(outcome: DiagnosticInvitationOutcome, placement: DiagnosticInvitationPlacement) {
  if (anonymousCountsAllowed() && DIAGNOSTIC_INVITATION_PLACEMENTS.includes(placement)) countAnonymously({event: INVITATION_COUNTS[outcome], detail: placement})
}
function visitor() {
  const day = new Date().toISOString().slice(0,10)
  try {
    let record: {day?:string;value?:string} = {}
    try {record=JSON.parse(localStorage.getItem(visitorKey)??'{}') as typeof record} catch { /* Replace an invalid local identifier. */ }
    if(record?.day === day && typeof record.value === 'string' && uuid.test(record.value))return record.value
    const value=crypto.randomUUID();localStorage.setItem(visitorKey,JSON.stringify({day,value}));return value
  } catch {return null}
}
let sourceCounted = false
/** Once per page load, where it came from as one fixed category (visit-source.ts): never the address, and nothing for a
 * reload, back or forward, or a page reached from this site. Nothing is stored on the device. */
export function countVisitSource(referrer = document.referrer, search = location.search, origin = location.origin) {
  if (sourceCounted) return
  sourceCounted = true
  const source = visitSource(referrer, search, origin)
  forgetCampaignTags()
  if (!anonymousCountsAllowed()) return
  let navigation: string | undefined
  try { navigation = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type } catch { /* counted as a new load */ }
  if (navigation === 'reload' || navigation === 'back_forward') return
  if (source) countAnonymously({event: 'visit_source', detail: source})
}
/** Drops `utm_…` from the address once read, so a copied, bookmarked or shared link does not credit the campaign again. */
function forgetCampaignTags() {
  try {
    const url = new URL(location.href), tags = [...url.searchParams.keys()].filter(key => key.startsWith('utm_'))
    if (!tags.length) return
    for (const key of tags) url.searchParams.delete(key)
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  } catch { /* the address keeps its tags */ }
}
/** How the sign-in prompt was answered, by whether it guarded a firmware build. */
export function countSignInPrompt(outcome: SignInPromptOutcome) {
  if (anonymousCountsAllowed()) countAnonymously({event: 'sign_in_prompt', detail: outcome})
}
/** Bookmarks for visitors (BOOKMARK_PROMPT_COUNTS): one fixed category. */
export function countBookmarkPrompt(outcome: BookmarkPromptCount) {
  if (anonymousCountsAllowed()) countAnonymously({event: 'bookmark_prompt', detail: outcome})
}
/** How the support thank-you was answered, and Ko-fi clicks from the line on install screens: one fixed category. */
export function countSupportPrompt(outcome: SupportPromptCount) {
  if (anonymousCountsAllowed()) countAnonymously({event: 'support_prompt', detail: outcome})
}
/** After consent, the only outbound fields are a closed event name, two random identifiers and, for builds and downloads,
 * which supported building machine it was. Page views may name a fixed page key. Never pass build/configuration data. */
export function trackUsage(event: UsageEvent, device?: UsageDevice) { sendUsage(event, device ? {device} : {}) }
function sendUsage(event: UsageEvent, dimensions: {device?: UsageDevice; page?: string}) {
  if(!usageAllowed()){if(anonymousCountsAllowed())countAnonymously({event,...dimensions});return}
  const dailyVisitor=visitor();if(!dailyVisitor)return
  try {void fetch(apiUrl('/usage/events'),{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',keepalive:true,headers:{'Content-Type':'application/json','X-Octamod-Usage-Consent':USAGE_CONSENT_VERSION},body:JSON.stringify({event,...dimensions,eventId:crypto.randomUUID(),visitor:dailyVisitor})}).catch(()=>{})} catch { /* Counts never block device work. */ }
}
/** Public announcement cards count every viewer, signed in or not, through the identifier-free path: only the action and
 * the public announcement ID are sent. Opting in to usage statistics does not stop it; DNT, GPC or an objection does. */
export function trackAnnouncement(event: AnnouncementCountEvent, announcementId: string) {
  if(!/^announcement-[a-f0-9]{32}$/.test(announcementId)||(!usageAllowed()&&!anonymousCountsAllowed()))return
  countAnonymously({event,announcementId})
}
let lastPage = ''
export function trackPageView(route: string, missing = false) {
  if(!usageAllowed()&&!anonymousCountsAllowed())return
  // Queries change filters, pagination or dialogs, not the page. Keep paths in memory only to suppress repeat effects.
  const path = route.split('?')[0]
  if(lastPage===path)return
  lastPage=path
  const page = usagePage(path, missing)
  if(page)sendUsage('page_view', {page})
}
export function trackConfigurationStarted(id: string) {
  if(!uuid.test(id))return
  if(!usageAllowed()){
    // Deduplicated in memory for this page only; configuration IDs never leave the device.
    if(anonymousCountsAllowed()&&!anonymousConfigurations.has(id)){anonymousConfigurations.add(id);countAnonymously({event:'configuration_started'})}
    return
  }
  try {
    let ids: string[]=[]
    try {const saved:unknown=JSON.parse(localStorage.getItem(configurationsKey)??'[]');if(Array.isArray(saved))ids=saved.filter((value):value is string=>typeof value==='string'&&uuid.test(value))} catch { /* Keep tracking best-effort. */ }
    if(ids.includes(id))return
    localStorage.setItem(configurationsKey,JSON.stringify([...ids.slice(-999),id]))
    trackUsage('configuration_started') // Local configuration IDs and contents never leave the device.
  } catch { /* Storage-disabled browsers are excluded. */ }
}

/** Call only after an enabled download of a completed build, using that build's reported module IDs. */
export function trackFirmwareDownload(moduleIds: readonly string[], device: UsageDevice) {
  trackUsage('firmware_download_requested', device)
  trackModuleDownloads(moduleIds)
}
/** One download for each of these modules in the public module totals. On the Octatrack a module reaches the unit by a
 * kept USB sync or in the module file for the card (no firmware file is built since 12 November 2026), so those count:
 * the modules a sync added or updated, and the modules a card file holds. */
export function trackModuleDownloads(moduleIds: readonly string[]) {
  if(!usageAllowed()){
    if(anonymousCountsAllowed())for(const moduleId of new Set(moduleIds))if(canTrackModuleDownload(moduleId))countAnonymously({event:'module_download',moduleId})
    return
  }
  const dailyVisitor=visitor();if(!dailyVisitor)return
  for(const moduleId of new Set(moduleIds)) {
    if(!canTrackModuleDownload(moduleId))continue
    try {void fetch(apiUrl('/usage/module-downloads'),{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',keepalive:true,headers:{'Content-Type':'application/json','X-Octamod-Usage-Consent':USAGE_CONSENT_VERSION},body:JSON.stringify({moduleId,eventId:crypto.randomUUID(),visitor:dailyVisitor})}).catch(()=>{})} catch { /* Counts never block a firmware download. */ }
  }
}
