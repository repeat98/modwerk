import { HiatusNotice } from './components/Hiatus'
import { useHiatus } from './components/hiatus-context'
import { BetaInvitationPage } from './community/BetaInvitationPage'
import { BETA_JOIN_MACHINES, betaJoinButton, useBetaPlaces } from './community/beta-join'
import { isLiveModule } from './catalog/module-cautions'
import { BrandName } from './components/BrandName'
import { BrandMark } from './components/BrandMark'
import { AccountPage } from './community/AccountPage'
import { SignupWelcome } from './community/SignupWelcome'
import { HardwareFeedbackReminder } from './community/HardwareFeedbackReminder'
import { LiveUseNotice } from './components/LiveUseNotice'
import { HardwareFeedbackCheckIn, OctatrackModulesOverview } from './community/HardwareFeedbackCheckIn'
import { NotificationBell } from './community/NotificationBell'
import { useRemoteSessionSeen } from './community/remote-session-signal'
import { PublicAnnouncement } from './community/PublicAnnouncement'
import { useMembersOnline } from './community/useMembersOnline'
import { MembersOnlineChip } from './community/MembersOnline'
import { DeveloperPage } from './community/DeveloperPage'
import { useBuildGate } from './community/MemberGate'
import { ForumPage } from './community/ForumPage'
import { ForumShoutbox } from './community/ForumShoutbox'
import './community/forum.css'
import { countBaseGuide, countBaseGuideStep, countDt2BaseGuideStep, countVisitSource, trackPageView, trackUsage } from './community/usage'
import { useDiagnosticsStepNeeded } from './community/diagnostics-sharing'
import { DIAGNOSTICS_GUEST } from './community/octatrack-diagnostics-contract'
import { OCTATRACK_BASE_RELEASED } from './config/octatrack-base'
import { LegalPage } from './legal/LegalPage'
import { PrivacyPage } from './community/PrivacyPage'
import { octatrackMatchesQuery } from './catalog/module-search'
import { getRoute, isStabilityViewRoute, moduleHref, stabilityViewToken } from './routing'
import { setPageMetadata } from './page-metadata'
import { HOME_DESCRIPTION, HOME_TITLE, pageTitle } from './site-metadata'
import { ModuleSets } from './components/ModuleSets'
import { ModuleComparison } from './components/ModuleComparison'
import { api, onCommunityReconnect } from './community/api'
import { compareModules, DEFAULT_MODULE_SORT, MODULE_STATISTICS_CHANGED, type ModuleStatistics } from './community/module-statistics'
import { ModulePopularity } from './community/ModulePopularity'
import { addAllMessage, withSetLimit } from './catalog/set-limit'
import type { AddBlock } from './catalog/add-blocks'
import { useCommunity } from './community/context'
import { accountHref } from './community/member-access'
import { browserHasUsb, hasBetaAccess, hasBetaUi, hasOctatrackBase, hasUsbLinkAccess } from './community/beta-access'
import { BetaUi, setWords } from './community/beta-ui'
import { SubmissionPage } from './community/SubmissionPage'
import { AdminPage } from './community/AdminPage'
import { isAdminRoute } from './community/admin-navigation'
import { useModulePauses } from './community/module-pauses'
import { PublishedModulePage } from './community/PublishedModulePage'
import { Fragment, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { BASE_FIRMWARE } from './engine/base'
import type { ChangeEvent, ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { LIBRARY_CATEGORIES, LIBRARY_CATEGORY_LABELS, MODULES, type ModuleCategory } from './catalog/modules'
import { CATEGORY_INKS } from './catalog/module-sleeves'
import { bookmarksSeen, listedBookmarks, markBookmarksSeen, syncBookmarks, useBookmarks } from './community/bookmarks'
import { AVAILABLE_MODULES, availableModules, isModuleAvailable, isModuleListedPaused, isModulePaused, listedModules, moduleAvailabilityError, withPausedBlocks } from './catalog/availability'
import { readCatalogBrowse, saveCatalogBrowse, type CatalogBrowse } from './catalog/catalog-browse'
import { DSP_LOADER } from './engine/protocol'
import { issueRepository, setWorkspaceReportContext } from './community/report-context'
import { useMobileWorkspace } from './hooks/useMobileWorkspace'
import type { PrepareUpdate, ReadInventory } from './components/OctatrackUpdate'
import type { HubView, SetAction } from './components/OctatrackHub'
import type { OctatrackLink } from './engine/elekloader/octatrack-link'
import type { BaseLayout } from './engine/elekloader/base-variants'
import type { BaseGuideFailure, BaseGuideStage } from './components/BaseInstallDialog'
import { inventoryUsbAudio, matchesUsbAudio, missingFromProject, sameModules, UNIT_STATE, unitState, type LastSeen } from './config/inventory'
import { ShareModuleButton } from './community/ShareModuleButton'
import { useFirstBaseInstall } from './hooks/useBaseInstallPrompt'
import { OctatrackLinkContext, useInventory, useMissing, useUnitConnected } from './hooks/useOctatrackLink'
import { recordLoad } from './hooks/useOctatrackLoad'
import { baseGuideToReopen, forgetBaseGuideReopen } from './config/octatrack-progress'
import { coreBuildPreviewOpen, digiDownloadsEnabled, digiDownloadsOpen, isCoreBuildPreview } from './engine/elekloader/protocol'
import { comesWithBase, USB_AUDIO_PACKAGED, USB_AUDIO_LAYOUTS, USB_AUDIO_MODULE, usbAudioLayout, type UsbAudioConfiguration } from './config/usb-audio'
import { downloadSelection, parseSelection } from './config/selection'
import { Icon } from './components/Icon'
import { desktopShell, openAppMenu, useDesktopCommands } from './desktop-shell'
import { ModuleDetail } from './components/ModuleDetail'
import { useModuleUpdates } from './hooks/useModuleUpdates'
import { FaqPage } from './components/FaqPage'
import { CreditsPage } from './components/CreditsPage'
import { BasePage } from './components/BasePage'
import { ProjectsPage } from './projects/ProjectsPage'
import { PROJECT_DESCRIPTION, PROJECT_TITLE, PROJECT_PREVIEW_IMAGE, PROJECT_PREVIEW_ALT } from './projects/projects'
import { SUBMIT_DESCRIPTION, SUBMIT_PREVIEW_IMAGE, SUBMIT_PREVIEW_ALT } from './community/developer-guidance'
import { SUPPORT_DESCRIPTION, SUPPORT_PREVIEW_IMAGE, SUPPORT_PREVIEW_ALT } from './config/support'
import { MobileMenu } from './components/MobileMenu'
import { MachineSwitcher } from './devices/MachineSwitcher'
import { AccountMenu } from './community/AccountMenu'
import { MachineLibrary, DigiModCard } from './devices/MachineLibrary'
import { DigiModDetail } from './devices/DigiModDetail'
import { ModuleCard } from './components/ModuleCard'
import { OctatrackCategories } from './components/OctatrackCategories'
import { MaintainerPicksPage } from './components/MaintainerPicks'
import { ZoomEffectCard, ZoomEffectDetail } from './devices/ZoomEffectDetail'
import { ZOOM_EFFECTS, isZoomSetDevice } from './devices/zoom-effects'
import { LibraryDock } from './components/LibraryDock'
import { LibrarySelection } from './components/LibrarySelection'
import './components/machine-widgets.css'
import type { WidgetLayout } from './dev/WidgetLayouts'
import type { MidiAccessLike } from './engine/elektron/os-upgrade-midi'
import { ALL_MACHINES, DEVICES, DEVICES_BY_ID, DT2_SET_ROUTE, DT2_UNIT_ROUTE, MC_UNIT_ROUTE, RYTM_UNIT_ROUTE, OCTATRACK_CATEGORIES, deviceHref, lastMachine, parseDeviceRoute, rememberDevice, rememberedDevice, type DeviceProfile } from './devices/registry'
import { sidebarMachine } from './devices/sidebar-machine'
import { machineSetHref } from './devices/set-href'
import { parseZoomHubRoute, zoomHubHref } from './devices/zoom-hub-route'
import type { ZoomLink } from './engine/zoom/zoom-link'
import type { Dt2Link } from './engine/elektron/dt2-unit-link'
import { DIGI_DEVICES, DIGI_MODS, isDigiDevice, type DigiMod } from './devices/digi-mods'
import { configurationDevice, type Configuration } from './config/workspace'
import './devices/devices.css'
import { LiveSupportGoalChip, SupportMilestone, SupportMilestonePreview } from './components/SupportDialog'
import { SupportPage } from './components/SupportPage'
import { NewsPage } from './news/NewsPage'
import { NEWS_DESCRIPTION } from './news/news-feed'
import { useNewsUnread } from './news/news-unread'
import { markPicksSeen, usePicksBadge } from './community/picks-unread'
import { pickRowId, pickSetName } from './community/maintainer-picks'
import { OverviewPage } from './overview/OverviewPage'
import { DevelopCard } from './overview/DevelopCard'
import { developHighlight, machineOverview } from './overview/overview'

import { useWorkspace } from './hooks/useWorkspace'
import { useZoomLink } from './hooks/useZoomLink'
import { usePhoneToolbar } from './hooks/usePhoneToolbar'
import { ConfigurationBrowser } from './components/ConfigurationBrowser'
import { ConfigurationDialog } from './components/ConfigurationDialog'
import { ConfigurationReportDialog } from './community/ConfigurationReport'
import { PageError } from './components/PageError'
import { RenderBoundary } from './components/RenderBoundary'
import { UnreadableSetsNote } from './components/UnreadableSetsNote'
// The USB base installer and library do not need the firmware configuration catalogue.
const DigiConfiguration = lazy(() => import('./devices/MachinePages').then(module => ({ default: module.DigiConfiguration })))
// The beta interface's own views and the USB link load on demand (components/beta.ts), so other visitors never download them.
const beta = () => import('./components/beta')
const InstrumentItem = lazy(() => beta().then(module => ({ default: module.InstrumentItem })))
const ModuleGrid = lazy(() => beta().then(module => ({ default: module.ModuleGrid })))
const StateChip = lazy(() => beta().then(module => ({ default: module.StateChip })))
const ModuleDialog = lazy(() => beta().then(module => ({ default: module.ModuleDialog })))
const OctatrackHub = lazy(() => beta().then(module => ({ default: module.OctatrackHub })))
const ZoomHub = lazy(() => beta().then(module => ({ default: module.ZoomHub })))
const ModelCyclesUnit = lazy(() => beta().then(module => ({ default: module.ModelCyclesUnit })))
const Dt2Hub = lazy(() => beta().then(module => ({ default: module.Dt2Hub })))
const Dt2SidebarItem = lazy(() => beta().then(module => ({ default: module.Dt2SidebarItem })))
const Dt2SetGrid = lazy(() => beta().then(module => ({ default: module.Dt2SetGrid })))
const Dt2Sync = lazy(() => beta().then(module => ({ default: module.Dt2Sync })))
const loadDigitaktIIBase = () => import('./config/hosted-bases').then(module => module.hostedDigitaktIIBase())
const Dt2BaseDialog = lazy(() => beta().then(module => ({ default: module.Dt2BaseDialog })))
const RytmUnit = lazy(() => beta().then(module => ({ default: module.RytmUnit })))
const ZoomSidebarStatus = lazy(() => beta().then(module => ({ default: module.ZoomSidebarStatus })))
const ZoomBaseDialog = lazy(() => beta().then(module => ({ default: module.ZoomBaseDialog })))
const LoadDialog = lazy(() => beta().then(module => ({ default: module.LoadDialog })))
const CardSetDownload = lazy(() => beta().then(module => ({ default: module.CardSetDownload })))
const OctatrackStatus = lazy(() => beta().then(module => ({ default: module.OctatrackStatus })))
const OctatrackSidebarStatus = lazy(() => beta().then(module => ({ default: module.OctatrackSidebarStatus })))
const OctatrackActivity = lazy(() => beta().then(module => ({ default: module.OctatrackActivity })))
const OctatrackLoadWidget = lazy(() => beta().then(module => ({ default: module.OctatrackLoadWidget })))
const Dt2LoadWidget = lazy(() => beta().then(module => ({ default: module.Dt2LoadWidget })))
const ElektronLoadWidget = lazy(() => beta().then(module => ({ default: module.ElektronLoadWidget })))
const ZoomLoadWidget = lazy(() => beta().then(module => ({ default: module.ZoomLoadWidget })))
const BaseInstallDialog = lazy(() => beta().then(module => ({ default: module.BaseInstallDialog })))
const PutBackModules = lazy(() => beta().then(module => ({ default: module.PutBackModules })))
// A private Stability link's read-only view (#stability-view/<secret>), its own chunk like the admin view it shares.
const StabilityView = lazy(() => import('./community/StabilityView').then(module => ({ default: module.StabilityView })))
const OctatrackDiagnosticsCollector = lazy(() => import('./components/OctatrackDiagnostics').then(module => ({ default: module.OctatrackDiagnosticsCollector })))
const DiagnosticsInvitationGate = lazy(() => import('./components/DiagnosticsInvitation').then(module => ({ default: module.DiagnosticsInvitationGate })))
const DiagnosticsGuideStep = lazy(() => import('./components/DiagnosticsInvitation').then(module => ({ default: module.DiagnosticsGuideStep })))
const RemoteSessionGate = lazy(() => import('./components/RemoteSession').then(module => ({ default: module.RemoteSessionGate })))
const LapsedDiagnosticsGate = lazy(() => import('./components/LapsedDiagnostics').then(module => ({ default: module.LapsedDiagnosticsGate })))
const OctatrackWelcome = lazy(() => import('./components/OctatrackWelcome').then(module => ({ default: module.OctatrackWelcome })))
const BetaJoinPrompt = lazy(() => import('./components/BetaJoinPrompt').then(module => ({ default: module.BetaJoinPrompt })))
const Dt2BetaGate = lazy(() => beta().then(module => ({ default: module.Dt2BetaGate })))
const BetaModuleSets = lazy(() => beta().then(module => ({ default: module.BetaModuleSets })))
const FirmwareFeedbackPreview = import.meta.env.DEV ? lazy(() => import('./components/FirmwareFeedbackPreview')) : () => null
const firmwareFeedbackPreview = import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === 'firmware-feedback'
const supportThanksPreview = import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === 'support-thanks'
// Dev previews of the USB card and the base install prompt against a pretend unit.
const usbPreview = import.meta.env.DEV && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('preview') : null
const widgetPreview = usbPreview === 'widgets'
const compareWidgets = widgetPreview || usbPreview === 'widgets-live'
const WidgetLayouts = import.meta.env.DEV ? lazy(() => import('./dev/WidgetLayouts').then(m => ({ default: m.WidgetLayouts }))) : () => null
const ToolbarLoad = import.meta.env.DEV ? lazy(() => import('./dev/WidgetLayouts').then(m => ({ default: m.ToolbarLoad }))) : () => null
const usbLinkPreview = usbPreview === 'usb-link' || usbPreview === 'screen' || usbPreview === 'base-install' || widgetPreview
// Development only: the Digitakt II's sidebar offers its first base install whatever the unit runs, to try that flow.
const dt2FirstInstallPreview = usbPreview === 'dt2-first-install'
// Phones and tablets get no USB workflow (iOS has no WebUSB, and the card install needs a computer anyway).
const desktop = desktopShell() // the desktop app (desktop/): its menu opens from the toolbar
const touchOnly = typeof window !== 'undefined' && window.matchMedia('(hover: none) and (pointer: coarse)').matches
function subscribeRoute(callback: () => void) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}
const PHONE_LAYOUT = '(max-width: 600px)'
const NARROW_LAYOUT = '(max-width: 1024px)'
function subscribeLayout(callback: () => void) {
  const queries = [PHONE_LAYOUT, NARROW_LAYOUT].map(query => window.matchMedia(query))
  for (const media of queries) media.addEventListener('change', callback)
  return () => { for (const media of queries) media.removeEventListener('change', callback) }
}
function getLayout() {
  if (window.matchMedia(PHONE_LAYOUT).matches) return 'phone'
  return window.matchMedia(NARROW_LAYOUT).matches ? 'drawer' : 'desktop'
}
const BROWSE_CATEGORIES = LIBRARY_CATEGORIES.filter(category => category === 'standalone' || AVAILABLE_MODULES.some(module => module.category === category) || DIGI_MODS.some(mod => mod.libraryCategory === category) || ZOOM_EFFECTS.some(effect => effect.category === category))
// With no route in the URL, open the overview of every machine; each machine's library is one click away.
function getAppRoute() { return getRoute('overview') }
// The temporary Start developing highlight in the sidebar and phone menu.
const DEVELOP_HIGHLIGHT = developHighlight()

export default function App() {
  const paused = useHiatus()
  const locationRoute = useSyncExternalStore(subscribeRoute, getAppRoute, () => 'library')
  const guidelineTarget = /^modding-guidelines\/[a-z0-9-]+$/.test(locationRoute) ? locationRoute : undefined
  const route = guidelineTarget ? 'modding-guidelines' : locationRoute
  const moduleRoute = route.split('?')[0]
  // #faq/<question id> opens that answer and scrolls to it
  const faqEntry = /^faq\/([a-z0-9-]+)$/.exec(route)?.[1], faqRoute = route === 'faq' || !!faqEntry
  // #support/maintainers is the Support page scrolled to the devices looking for a maintainer (the Picks page links it).
  const supportSection = route === 'support/maintainers' ? 'maintainers' as const : undefined, supportRoute = route === 'support' || !!supportSection
  const layout = useSyncExternalStore(subscribeLayout, getLayout, () => 'desktop')
  const phoneLayout = layout === 'phone', drawerLayout = layout === 'drawer'
  const [widgets, setWidgets] = useState<WidgetLayout>('workspace')
  useEffect(() => {
    if (!import.meta.env.DEV || !compareWidgets) return
    let cancelled = false
    void import('./dev/WidgetLayouts').then(({ previewLayout }) => {
      if (!cancelled) setWidgets(previewLayout())
    })
    return () => { cancelled = true }
  }, [])
  const drawerRef = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (drawerRef.current?.open) drawerRef.current.close() }, [route, layout])
  const mobileWorkspace = useMobileWorkspace()
  const presence = useMembersOnline(), online = presence?.online ?? null
  const newsUnread = useNewsUnread()
  const picksMark = usePicksBadge()
  const { session, loading: sessionLoading, developer, catalog } = useCommunity()
  // Modules an administrator paused from the site: every check below reads them through src/catalog/availability.ts.
  const modulePauses = useModulePauses(true)
  const betaAccess = hasBetaAccess(session), accessibleModules = listedModules(betaAccess), betaUi = hasBetaUi(session)
  const detailModule = moduleRoute.startsWith('module/') ? accessibleModules.find((module) => module.id === moduleRoute.slice(7)) : undefined
  const pausedModule = MODULES.find(module => isModulePaused(module.id) && !isModuleAvailable(module.id, betaAccess) && !isModuleListedPaused(module.id, betaAccess) && (moduleRoute === 'module/' + module.id || moduleRoute === 'community-module/' + module.id))
  const configuration = route === 'octatrack/set'
  const communityModule = moduleRoute.startsWith('community-module/') ? catalog.find(item => item.module_id === moduleRoute.slice(17) && isModuleAvailable(item.module_id, betaAccess)) : undefined
  const adminRoute = isAdminRoute(route)
  // The route holds the link's secret: only stabilityViewToken reads it, and it is never put in a title or sent.
  const stabilityViewRoute = isStabilityViewRoute(route)
  const projectsRoute = moduleRoute === 'projects'
  const devicesRoute = route === 'devices'
  const overviewRoute = route === 'overview'
  const machineRoute = parseDeviceRoute(moduleRoute)
  const digiDevice = machineRoute && isDigiDevice(machineRoute.device.id) ? machineRoute.device as DeviceProfile & { id: DigiMod['device'] } : undefined
  const digiMod = digiDevice && machineRoute?.view === 'module' ? DIGI_MODS.find(mod => mod.device === digiDevice.id && mod.id === machineRoute.moduleId) : undefined
  const zoomEffect = machineRoute?.view === 'module' && machineRoute.device.family === 'zoom' ? ZOOM_EFFECTS.find(effect => effect.machine === machineRoute.device.id && effect.id === machineRoute.moduleId) : undefined
  const machineView = !machineRoute ? undefined : machineRoute.view === 'module' ? (digiMod || zoomEffect ? 'module' : undefined) : machineRoute.view === 'configuration' ? (digiDevice && (betaUi || !isCoreBuildPreview(digiDevice.id)) ? 'configuration' : undefined) : !machineRoute.category || LIBRARY_CATEGORIES.includes(machineRoute.category as ModuleCategory) ? 'library' : undefined
  const forumRoute = route === 'forum' || route.startsWith('forum/') || route.startsWith('forum?')
  const developerRoute = route === 'developer' || route.startsWith('developer/')
  const betaInvitationRoute = moduleRoute.startsWith('beta/join/')
  const accountRoute = route === 'account' || route.startsWith('account/') || betaInvitationRoute
  const newsEnabled = !accountRoute && !developerRoute && !configuration && machineView !== 'configuration' && !route.startsWith('submit') && !adminRoute && !stabilityViewRoute && !['privacy', 'impressum', 'community-rules', 'modding-guidelines', 'report-content'].includes(route)
  // One link to the unit for the whole site: it connects by itself whenever an allowed Octatrack is plugged in.
  // Loading a module set sends the site's packages (module-set.ts) and keeps them.
  // The Octatrack base path's interface (module sets, the hub, sync, base install; one switch releases it) and the rest
  // of the beta (the beta-only Zoom pedal pages): beta testers, verified administrators and dev builds; else main's.
  const octatrackUi = hasOctatrackBase(session), w = setWords(octatrackUi)
  const usbAllowed = !mobileWorkspace && hasUsbLinkAccess(session, touchOnly) && !usbLinkPreview && usbPreview !== 'diagnostics'
  // This member can sync over USB here: the base path is open to them and this browser reaches the unit (not Firefox,
  // Safari or a phone). Without it the module set goes onto the unit as the card file.
  const usbBrowser = browserHasUsb(touchOnly, mobileWorkspace)
  // The Zoom pedal link (beta chunk): made on the first visit to a pedal page, kept while the site is open.
  const [zoomLink, setZoomLink] = useState<ZoomLink | null>(null), [zoomInstall, setZoomInstall] = useState(false)
  // A connected Zoom pedal (its link exists once a pedal page was opened): the sidebar shows it, as it shows a connected Octatrack.
  const zoomState = useZoomLink(zoomLink)
  const zoomConnected = zoomState.identity && ['ready', 'reading', 'writing'].includes(zoomState.status) ? DEVICES.find(device => device.family === 'zoom' && device.name === zoomState.identity!.model) : undefined
  // The Digitakt II's link (beta chunk, dt2-unit-link.ts): active across the desktop workspace while beta access lasts.
  const dt2Pages = betaUi && !mobileWorkspace && !touchOnly && !widgetPreview
  const [cyclesAccess, setCyclesAccess] = useState<MidiAccessLike>()
  const [rytmAccess, setRytmAccess] = useState<MidiAccessLike>()
  const [dt2Kit, setDt2Link] = useState<Dt2Link | null>(null), [dt2Sync, setDt2Sync] = useState<{ setId?: string }>(), [dt2Install, setDt2Install] = useState<'install' | 'update'>()
  const dt2Link = dt2Pages ? dt2Kit : null
  useEffect(() => dt2Link?.start(), [dt2Link])
  const [unitKit, setUsbKit] = useState<{ link: OctatrackLink; prepareUpdate?: PrepareUpdate; readInventory?: ReadInventory } | null>(null)
  useEffect(() => { if (import.meta.env.DEV && usbLinkPreview) void import('./dev/octatrack-link-fake').then(fake => setUsbKit(fake.previewKit())) }, [])
  // A beta chunk that did not arrive already shows PageError through the sidebar's parts from it; this catch keeps it out of the diagnostics as an unhandled rejection.
  useEffect(() => { if (usbAllowed && !unitKit) void beta().then(module => setUsbKit(kit => kit ?? module.createUsbKit())).catch(console.error) }, [usbAllowed, unitKit])
  // The base path on a computer only (hasUsbLinkAccess): without it every USB view unmounts, and the link lets go of the unit.
  const usbKit = !mobileWorkspace && (usbLinkPreview || usbAllowed) ? unitKit : null
  const usbLink = usbKit?.link
  const inventory = useInventory(usbLink, usbKit?.readInventory), missingOnUnit = useMissing(usbLink)
  // A connected Octatrack or Digitakt II keeps the sidebar's card (sidebar-machine.ts); a link alone does not.
  const octatrackConnected = useUnitConnected(usbLink), dt2Connected = useUnitConnected(dt2Link)
  useEffect(() => usbLink ? recordLoad(usbLink) : undefined, [usbLink])
  const unitNeeds = useMemo(() => missingFromProject(missingOnUnit, MODULES.map(module => module.id)), [missingOnUnit])
  const [openModule, setOpenModule] = useState<string>()
  // Another USB Audio layout a module set asked the base installer for (base-variants.ts). Otherwise the installer
  // takes the layout of the set being synced or edited (loadingTarget ?? active), or USB Audio off.
  // The guide's own Reload page (a deploy since the page opened) opens it again here, as it was opened (baseGuideToReopen).
  const [reopenGuide] = useState(() => paused || usbPreview ? undefined : baseGuideToReopen())
  useEffect(() => { if (reopenGuide) forgetBaseGuideReopen() }, [reopenGuide])
  const [baseLayoutWanted, setBaseLayoutWanted] = useState<BaseLayout | undefined>(() => {
    const layout = reopenGuide?.layout
    return layout === 'off' || USB_AUDIO_LAYOUTS.some(item => item.id === layout) ? layout as BaseLayout : undefined
  })
  const [baseInstall, setBaseInstall] = useState<'welcome' | 'manual' | 'preview' | null>(() => paused || usbPreview === 'diagnostics' ? null : usbPreview === 'base-install' ? 'preview' : reopenGuide ? 'manual' : null)
  // The module set the guided load dialog is open for: the only way anything goes onto the unit.
  const [loadingSet, setLoadingSet] = useState<string | undefined>(() => reopenGuide?.returnSetId)
  const remoteSessionSeen = useRemoteSessionSeen()
  const firstInstall = useFirstBaseInstall(session.user?.verified ? session.user.id : null, !usbLinkPreview ? usbLink ?? null : null)
  const openBaseInstall = (layout?: BaseLayout) => {
    if (paused) return
    setBaseLayoutWanted(layout)
    setBaseInstall(OCTATRACK_BASE_RELEASED && firstInstall ? 'welcome' : 'manual')
  }
  // Integration points for the diagnostics stream, connected here and nowhere else: the base install guide's last step,
  // shown once the unit first connects on the new base (skipped while undefined; either answer or Close finishes it), and where
  // each run of the guide got to (BaseGuideStage, with a BaseGuideFailure for 'failed'), counted without any identifier.
  // The step is for a member who doesn't share diagnostics; once offered it stays until the guide closes, so the answer
  // stays in view above Continue, which waits for an answer (diagnostics.css). Its Not now also counts as the answer to the first-connection invitation.
  const guideOpen = !paused && !!usbLink && (baseInstall === 'manual' || baseInstall === 'preview'), diagnosticsStepNeeded = useDiagnosticsStepNeeded()
  const [guideOffersDiagnostics, setGuideOffersDiagnostics] = useState(false)
  const guideStepWanted = guideOpen && (guideOffersDiagnostics || diagnosticsStepNeeded)
  if (guideStepWanted !== guideOffersDiagnostics) setGuideOffersDiagnostics(guideStepWanted)
  const baseGuideDiagnosticsStep: ReactNode = guideOffersDiagnostics ? <Suspense fallback={null}><DiagnosticsGuideStep /></Suspense> : undefined
  // The Digitakt II's install guide ends with the same step under the same rule, naming its machine.
  const [dt2OffersDiagnostics, setDt2OffersDiagnostics] = useState(false)
  const dt2StepWanted = !!dt2Link && !!dt2Install && (dt2OffersDiagnostics || diagnosticsStepNeeded)
  if (dt2StepWanted !== dt2OffersDiagnostics) setDt2OffersDiagnostics(dt2StepWanted)
  const dt2GuideDiagnosticsStep: ReactNode = dt2OffersDiagnostics ? <Suspense fallback={null}><DiagnosticsGuideStep machine="digitakt-ii" /></Suspense> : undefined
  // Who the diagnostics choice and reports belong to: the verified member, or without one the visitor, under a random
  // ID kept in this browser (DIAGNOSTICS_GUEST). Nobody while the session is unknown or the community service is away.
  const diagnosticsSubject = session.user?.verified ? session.user.id : !sessionLoading && session.available ? DIAGNOSTICS_GUEST : null
  const onBaseGuideStage = (stage: BaseGuideStage, detail?: BaseGuideFailure) => countBaseGuide(stage, detail, !baseInstall)
  // The base guide's download and USB update sit behind the firmware build gate, as the card build does (MemberGate.tsx).
  // Whoever leaves the guide to sign in comes back into it: set aside here, and opened again at its steps once they are
  // back on the page they left, with the USB Audio layout they had asked for.
  const buildGate = useBuildGate(), guideResume = useRef<{ route: string; layout?: BaseLayout; away: boolean } | null>(null)
  const leaveGuideForAccount = () => { guideResume.current = { route, layout: baseLayoutWanted, away: false }; setBaseLayoutWanted(undefined); setBaseInstall(null) }
  useEffect(() => {
    const resume = guideResume.current
    if (!resume) return
    if (accountRoute) resume.away = true
    else if (resume.away) { guideResume.current = null; if (route === resume.route) { setBaseLayoutWanted(resume.layout); setBaseInstall('manual') } }
  }, [route, accountRoute])
  useEffect(()=>{if(developerRoute&&!route.startsWith('developer/complete')&&developer&&!developer.user)window.location.replace('#account/developer')},[developerRoute,route,developer])
  const allCategory = route.startsWith(ALL_MACHINES + '/') && LIBRARY_CATEGORIES.includes(route.slice(4) as ModuleCategory) ? route.slice(4) as ModuleCategory : undefined
  // #bookmarks: the library across all machines, narrowed to the modules this browser bookmarked.
  const bookmarksRoute = route === 'bookmarks'
  const picksRoute = route === 'picks'
  const allRoute = route === ALL_MACHINES || !!allCategory || bookmarksRoute
  // A Zoom pedal's page (ZoomHub.tsx): #<machine>/pedal, over its own Web MIDI link; who may open it is zoomHub's below.
  // A pedal page: open to everyone for a pedal whose effects the library lists (the MS-70CDR), beta for the others.
  const zoomRoute = parseZoomHubRoute(moduleRoute), zoomHub = zoomRoute && (betaUi || isZoomSetDevice(zoomRoute.device.id)) ? zoomRoute : undefined
  // The Model:Cycles', the Analog Rytm MKII's and the Digitakt II's page (ModelCyclesUnit.tsx): Status over their link,
  // beta only. No Rytm or Digitakt II module is called "unit", so #<machine>/unit reaches no module page first.
  // The Digitakt II's page is the Octatrack's (Dt2Hub.tsx): #digitakt-ii/unit, /setup, /set. Without beta access it opens
  // under the beta gate (Dt2BetaGate.tsx), which asks to join first and makes no link.
  const dt2View = moduleRoute === DT2_UNIT_ROUTE ? 'status' : moduleRoute === 'digitakt-ii/setup' ? 'setup' : moduleRoute === DT2_SET_ROUTE ? 'set' : undefined
  const unitDevice = dt2View ? 'digitakt-ii' : !betaUi ? undefined : moduleRoute === MC_UNIT_ROUTE ? 'model-cycles' : moduleRoute === RYTM_UNIT_ROUTE ? 'analog-rytm-mkii' : undefined
  const mcUnit = !!unitDevice
  const unitPageName = zoomHub?.device.name ?? (unitDevice ? DEVICES_BY_ID[unitDevice].name : undefined)
  useEffect(() => { if (zoomHub && !mobileWorkspace && !widgetPreview) void beta().then(module => setZoomLink(link => link ?? module.createZoomLink())).catch(console.error) }, [!!zoomHub, mobileWorkspace]) // eslint-disable-line react-hooks/exhaustive-deps
  // For beta testers on a computer, on every page as the Octatrack's link is, so the sidebar shows the unit as it shows a
  // connected Octatrack. Making it asks for nothing: it connects by itself only where MIDI is already allowed.
  useEffect(() => { if (dt2Pages) void beta().then(module => setDt2Link(link => link ?? module.createDt2Link())).catch(console.error) }, [dt2Pages])
  // Its set page is the Octatrack's #octatrack/set: the old build page's route leads there for everyone, as a Zoom
  // pedal's does; without beta access it shows the beta gate.
  useEffect(() => { if (machineRoute?.view === 'configuration' && machineRoute.device.id === 'digitakt-ii') window.location.replace('#' + DT2_SET_ROUTE) }, [machineRoute?.view, machineRoute?.device.id])
  const missingRoute=!zoomHub&&!mcUnit&&!faqRoute&&!projectsRoute&&!overviewRoute&&!allRoute&&!devicesRoute&&!machineView&&route!=='octatrack'&&!route.startsWith('octatrack/')&&!route.startsWith('device/')&&!forumRoute&&!accountRoute&&!developerRoute&&!adminRoute&&!stabilityViewRoute&&!['library',...LIBRARY_CATEGORIES,'module-sets','picks','faq','credits','support','support/maintainers','news','base','privacy','impressum','community-rules','modding-guidelines','report-content'].includes(route)&&!route.startsWith('submit')&&!detailModule&&!communityModule&&!route.startsWith('module-set/')
  // The Octatrack's machine page (#octatrack/categories) and its category lists (#octatrack/effects …) are open to
  // everyone; the rest of #octatrack/ is the beta unit pages. The old #effects … links redirect.
  const categoriesRoute = route === OCTATRACK_CATEGORIES
  const octatrackCategoryRoute = LIBRARY_CATEGORIES.find(category => route === 'octatrack/' + category)
  const legacyCategory = LIBRARY_CATEGORIES.find(category => category === route)
  const octatrackPublic = categoriesRoute || !!octatrackCategoryRoute
  const filter = octatrackCategoryRoute ?? 'all'
  const hubRoute = octatrackUi && !octatrackPublic && (route === 'octatrack' || route.startsWith('octatrack/'))
  // The Octatrack page's list: the unit's own pages (#octatrack is Status), and #octatrack/set for the set you edit.
  const hubView: HubView = (['backups', 'setup', 'screen', 'diagnostics', 'set'] as const).find(view => route === 'octatrack/' + view) ?? 'status'
  useEffect(countVisitSource, []) // where this page load came from, once
  useEffect(() => {
    // Wait for access/catalog resolution; redirecting unit routes do not render a page.
    if (!sessionLoading && !((route === 'octatrack' || route.startsWith('octatrack/')) && !octatrackPublic && !octatrackUi) && !legacyCategory) trackPageView(route, missingRoute && !pausedModule)
  }, [route, sessionLoading, octatrackUi, missingRoute, pausedModule, octatrackPublic, legacyCategory])
  const octatrackRoute = hubRoute || route === 'library' || octatrackPublic || !!legacyCategory || route === 'module-sets' || route.startsWith('module')
  // The selected machine follows library routes and is remembered for the rest of the app.
  const remembered = rememberedDevice()
  // All machines is a library view; machine-specific panels fall back to the last machine (or the Octatrack).
  // The Digitakt II's own page is that machine's, as Your Octatrack is, also when All machines was open before it.
  const allMachines = allRoute || overviewRoute || (!machineView && !octatrackRoute && !dt2View && remembered === ALL_MACHINES)
  const currentDevice = DEVICES_BY_ID[zoomHub ? zoomHub.device.id : unitDevice ? unitDevice : machineView ? machineRoute!.device.id : octatrackRoute ? 'octatrack' : remembered && remembered !== ALL_MACHINES ? remembered : 'octatrack']
  const machineHasMods = !allMachines && (currentDevice.status === 'available' || currentDevice.status === 'preview')
  const machineBuildPreview = !allMachines && coreBuildPreviewOpen(currentDevice.id, betaUi) && !!currentDevice.sdk
  const takesSets = (device: DeviceProfile) => isCoreBuildPreview(device.id)
    ? coreBuildPreviewOpen(device.id, betaUi) && !!device.sdk
    : device.status === 'available' || device.status === 'preview'
  const machineCanConfigure = !allMachines && takesSets(currentDevice)
  // The overview shows All machines too, so the forum and other machine-less pages after it don't fall back to an older machine.
  useEffect(() => {
    if (bookmarksRoute) return
    if (allRoute || overviewRoute) rememberDevice(ALL_MACHINES)
    else if (machineView || octatrackRoute || dt2View) rememberDevice(currentDevice.id)
  }, [bookmarksRoute, allRoute, overviewRoute, machineView, octatrackRoute, dt2View, currentDevice.id])
  // #devices, the old machine overview, opens the overview page.
  useEffect(() => { if (machineRoute?.view === 'configuration' && isZoomSetDevice(machineRoute.device.id)) window.location.replace(zoomHubHref(machineRoute.device.id, 'set')) }, [machineRoute?.view, machineRoute?.device.id])
  // A beta-only core build preview's configuration route opens the machine's page for everyone else, once the session
  // has loaded: until then betaUi is false for everyone on the live site, beta testers included.
  useEffect(() => { if (!sessionLoading && !betaUi && machineRoute?.view === 'configuration' && isCoreBuildPreview(machineRoute.device.id)) window.location.replace(deviceHref(machineRoute.device.id)) }, [sessionLoading, betaUi, machineRoute?.view, machineRoute?.device.id])
  useEffect(() => { if (devicesRoute) window.location.replace('#overview'); else if (legacyCategory) window.location.replace(deviceHref('octatrack', legacyCategory)); else if ((route === 'octatrack' || route.startsWith('octatrack/')) && !octatrackPublic && !octatrackUi) window.location.replace('#library'); else if (!betaUi && parseZoomHubRoute(route) && !isZoomSetDevice(parseZoomHubRoute(route)!.device.id)) window.location.replace('#' + parseZoomHubRoute(route)!.device.id); else if (route.startsWith('device/')) window.location.replace(DEVICES_BY_ID[route.slice(7)] ? deviceHref(route.slice(7)) : '#devices') }, [route, devicesRoute, octatrackUi, betaUi, octatrackPublic, legacyCategory])
  const libraryCount = (category?: ModuleCategory) =>
    (allMachines || currentDevice.id === 'octatrack' ? accessibleModules.filter(module => !category || module.category === category).length : 0)
    + DIGI_MODS.filter(mod => (allMachines || mod.device === currentDevice.id) && (!category || mod.libraryCategory === category)).length
    + ZOOM_EFFECTS.filter(effect => (allMachines || effect.machine === currentDevice.id) && (!category || effect.category === category)).length
  const libraryHref = (category?: ModuleCategory) => allMachines ? '#' + ALL_MACHINES + (category ? '/' + category : '') : currentDevice.id === 'octatrack' ? (category ? deviceHref('octatrack', category) : '#library') : deviceHref(currentDevice.id, category ?? '')
  const libraryCategory = allMachines ? allCategory : currentDevice.id === 'octatrack' ? (detailModule || filter === 'all' ? undefined : filter) : machineRoute?.category
  // The logo's tile takes the colour of the category on screen: a category list, or the category of the module page. Community-published modules have none.
  const brandCategory = libraryCategory ?? detailModule?.category ?? digiMod?.libraryCategory ?? zoomEffect?.category
  const onLibrary = allMachines ? allRoute : currentDevice.id === 'octatrack' ? route === 'library' || !!octatrackCategoryRoute : machineView === 'library'
  // A beta-only machine's library offers visitors without beta access Join beta with the places taken instead of a build.
  const betaJoin = !paused && session.available && !sessionLoading && !betaUi && onLibrary && (allMachines || BETA_JOIN_MACHINES.includes(currentDevice.id))
  const betaPlaces = useBetaPlaces(betaJoin || (overviewRoute && !betaAccess && !sessionLoading))
  // The overview's numbers for visitors, and for beta testers, whose library also lists beta modules.
  const overview = machineOverview(availableModules(betaAccess, modulePauses))
  const machineCounts: Record<string, number> = { octatrack: accessibleModules.length, ...Object.fromEntries(DIGI_DEVICES.map(id => [id, DIGI_MODS.filter(mod => mod.device === id).length])) }
  const workspace = useWorkspace({ restoreFirmware: !paused && !widgetPreview, widgetPreview })
  const { active: storedActive, ready, firmware, fileError, fileState, readFile } = workspace
  // Modwerk's hosted base (docs/HOSTED_BASES.md) stands in for the OS file while the musician has chosen none. When the
  // current base has no prebuilt image yet, Modwerk's copy of OS 1.40C does, and the browser builds the base from it:
  // the guide always offers the newest base without the musician's file. Both downloads need a verified member, as the
  // Worker checks, so anyone else chooses their own file.
  const verifiedMember = !!session.user?.verified
  const [hostedReady, setHostedReady] = useState(false), hosted = !firmware && hostedReady && verifiedMember
  const [modwerkStock, setModwerkStock] = useState(false), stockTried = useRef(false)
  useEffect(() => {
    if (!guideOpen) return
    let live = true
    void import('./config/hosted-bases').then(async ({ hostedBases, hostedOctatrackEntry, hostedStockEntries, hostedStockFile }) => {
      const images = await hostedBases(), prebuilt = !!hostedOctatrackEntry(images, baseLayoutWanted)
      if (!live) return
      setHostedReady(prebuilt)
      if (prebuilt || firmware || !ready || fileState === 'reading' || workspace.retrySaved || !verifiedMember || stockTried.current) return
      const [entry] = hostedStockEntries(images, 'octatrack', [{ version: BASE_FIRMWARE.version, sha256: BASE_FIRMWARE.sha256 }])
      if (!entry) return
      stockTried.current = true
      try { const file = await hostedStockFile(entry); if (live) { setModwerkStock(true); await readFile(file, { save: false }) } }
      catch (error) { console.error(error) }
    })
    return () => { live = false }
  }, [guideOpen, baseLayoutWanted, firmware, ready, fileState, verifiedMember]) // eslint-disable-line react-hooks/exhaustive-deps
  // Each machine shows its own configurations; the Octatrack code below always works on an Octatrack configuration.
  const configurationsFor = (device: string) => workspace.configurations.filter(item => configurationDevice(item) === device)
  const activeFor = (device: string) => storedActive && configurationDevice(storedActive) === device ? storedActive : configurationsFor(device).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
  const active = activeFor('octatrack')
  const machineActive = activeFor(currentDevice.id)
  const machineConfigurations = configurationsFor(currentDevice.id)
  const sidebarConfiguration = allMachines ? storedActive : machineActive
  // Saved configurations live in a searchable browser; the sidebar stays the same size.
  const machineSelected = machineActive?.moduleIds ?? []
  const digiSelected = Object.fromEntries(DIGI_DEVICES.map(id => [id, activeFor(id)?.moduleIds ?? []])) as Record<DigiMod['device'], string[]>
  const zoomSelected = Object.fromEntries(DEVICES.filter(device => isZoomSetDevice(device.id)).map(device => [device.id, activeFor(device.id)?.moduleIds ?? []]))
  // Keep Configuration available in All machines and on machines without mods.
  const configurationTarget = machineCanConfigure ? currentDevice.id : storedActive ? configurationDevice(storedActive) : 'octatrack'
  // A Zoom pedal's set lives on its pedal page, as the Octatrack's on Your Octatrack, and the Digitakt II's on its page.
  const configurationHref = machineSetHref(configurationTarget)
  const configurationCount = activeFor(configurationTarget)?.moduleIds.length ?? 0
  function ensureActive(item?: Configuration) { if (item && storedActive?.id !== item.id) workspace.selectConfiguration(item.id) }
  function toggleMachineModule(id: string) { workspace.toggleModule(id, currentDevice.id) }
  const selectedIds = active?.moduleIds ?? []
  useEffect(() => {
    // Issue reports name the active configuration or another one saved here and, (the build field stays empty: nothing is built here any more).
    const configurationsFor = (device: string) => workspace.configurations.filter(item => configurationDevice(item) === device)
    const activeFor = (device: string) => storedActive && configurationDevice(storedActive) === device ? storedActive : configurationsFor(device).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    const modulesOf = (item?: Configuration) => (item?.moduleIds ?? []).map(id => ({ id, version: item?.moduleVersions[id] ?? '' })).filter(value => value.version)
    const keepStockFx2 = (item?: Configuration) => DSP_LOADER ? item?.keepStockFx2 ?? true : null
    setWorkspaceReportContext({ configurationName: active?.name ?? '', modules: modulesOf(active), keepStockFx2: keepStockFx2(active), build: '', activeId: active?.id ?? '', configurations: configurationsFor('octatrack').map(item => ({ id: item.id, name: item.name, modules: modulesOf(item), keepStockFx2: keepStockFx2(item) })) })
    for (const device of ['digitakt','digitone']) {
      const item = activeFor(device)
      setWorkspaceReportContext({ configurationName: item?.name ?? '', modules: modulesOf(item), keepStockFx2: null, build: '', activeId: item?.id ?? '', configurations: configurationsFor(device).map(value => ({ id: value.id, name: value.name, modules: modulesOf(value), keepStockFx2: null })) }, device)
    }
  }, [active, storedActive, workspace.configurations])
  const [browse, setBrowse] = useState<CatalogBrowse | null>(() => readCatalogBrowse(true))
  const initialBrowse = detailModule || digiMod || zoomEffect || route === browse?.route ? browse : null
  const [query, setQuery] = useState(initialBrowse?.query ?? '')
  function rememberBrowse(value: CatalogBrowse) { setBrowse(value); saveCatalogBrowse(value) }
  // Once Picks has brought its row back into view, a later visit from the sidebar starts at the top again.
  const forgetPicksReturn = useCallback(() => { if (browse?.anchor) rememberBrowse({ ...browse, anchor: undefined }) }, [browse])
  function restoreBrowse() { if (browse) { setQuery(browse.query); setFamily(browse.family); setSort(browse.sort) } }
  const [searchOpen, setSearchOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const searchToggleRef = useRef<HTMLButtonElement>(null)
  const searchExpanded = searchOpen || query !== ''
  // Phones show search as an icon; open it within the tap so the keyboard appears.
  function openSearch() { flushSync(() => setSearchOpen(true)); searchRef.current?.focus() }
  function closeSearch() { setQuery(''); flushSync(() => setSearchOpen(false)); searchToggleRef.current?.focus() }
  const findPending = useRef(false) // the desktop app's Find from another page: search once the library shows
  const bookmarkIds = useBookmarks(), bookmarkMember = session.user?.verified ? session.user.id : null
  useEffect(() => { if (!sessionLoading) void syncBookmarks(bookmarkMember) }, [bookmarkMember, sessionLoading])
  // The Bookmarked item wears a New badge until this browser first opens the page.
  const bookmarksNew = !bookmarksRoute && !bookmarksSeen()
  useEffect(() => { if (bookmarksRoute) markBookmarksSeen() }, [bookmarksRoute])
  useEffect(() => { if (picksRoute) markPicksSeen() }, [picksRoute])
  const picksBadge = picksRoute ? null : picksMark
  const [family,setFamily]=useState(initialBrowse?.family ?? 'all'),[sort,setSort]=useState(initialBrowse?.sort ?? DEFAULT_MODULE_SORT),[comparison,setComparison]=useState<string[]>([]),[compareOpen,setCompareOpen]=useState(false)
  const [liveOnly, setLiveOnly] = useState(false)
  const [statistics,setStatistics]=useState<ModuleStatistics[]|null>(null)
  useEffect(()=>{let cancelled=false,latest=0;function read(path:string){if(!session.available)return;const request=++latest;void api<ModuleStatistics[]>(path).then(value=>{if(!cancelled&&request===latest)setStatistics(value)}).catch(()=>{if(!cancelled&&request===latest)setStatistics(null)})}
  // The server keeps one shared answer for a minute; after the member's own change, ask it to work the answer out again.
  const load=()=>read('/community/summary'),changed=()=>read('/community/summary?fresh=1');load();window.addEventListener(MODULE_STATISTICS_CHANGED,changed);const reconnected=onCommunityReconnect(load);return()=>{cancelled=true;reconnected();window.removeEventListener(MODULE_STATISTICS_CHANGED,changed)}},[session.available,onLibrary])
  const [importError,setImportError]=useState('')
  const [exportError,setExportError]=useState('')
  const importRef=useRef<HTMLInputElement>(null)
  const [configDialog, setConfigDialog] = useState<'create' | 'rename' | 'duplicate' | 'delete' | null>(null)
  const [reportingConfiguration, setReportingConfiguration] = useState<{ machine: string; id: string } | null>(null)
  const [configurationsOpen, setConfigurationsOpen] = useState(false)
  const [createDevice, setCreateDevice] = useState<string | null>(null)
  // Phones render the library's results bar into this slot under the sticky category chips.
  const [resultsSlot, setResultsSlot] = useState<HTMLDivElement | null>(null)
  function newConfiguration(device = currentDevice.id) { setCreateDevice(device); setConfigDialog('create') }
  const mainRef = useRef<HTMLElement>(null)
  const resultsKey = onLibrary && !phoneLayout ? JSON.stringify([route, query, family, sort]) : null
  const resultsPosition = useRef({ key: '', top: 0 })
  const toolbarRef = useRef<HTMLElement>(null)
  const toolbarHidden = usePhoneToolbar(phoneLayout, toolbarRef, route)
  const libraryNavRef = useRef<HTMLElement>(null)
  // On phones the library nav is a horizontal strip; keep the current section in view.
  useEffect(() => {
    const active = libraryNavRef.current?.querySelector('.active')
    if (active) active.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    else libraryNavRef.current?.scrollTo({ left: 0 })
  }, [route])
  useLayoutEffect(() => {
    const main = mainRef.current
    if (!main) return
    main.scrollTo({ top: resultsPosition.current.key === resultsKey ? resultsPosition.current.top : 0 })
    window.scrollTo({ top: 0 })
    if (faqEntry) document.getElementById('faq-' + faqEntry)?.scrollIntoView({ block: 'start' })
    // The devices looking for a maintainer, or the maintainers themselves once every device has one.
    if (supportSection) (document.getElementById('support-open') ?? document.getElementById('support-maintainers'))?.scrollIntoView({ block: 'start' })
    if (!resultsKey) return
    const rememberPosition = () => { resultsPosition.current = { key: resultsKey, top: main.scrollTop } }
    main.addEventListener('scroll', rememberPosition, { passive: true })
    return () => main.removeEventListener('scroll', rememberPosition)
  }, [route, faqEntry, supportSection, guidelineTarget, resultsKey])
  useEffect(() => {
    // Never the fragment: it can hold a share link's secret (#stability-view/…), and these URLs go into the page's
    // canonical and share tags. The built page's <base> has none; this keeps it so without one.
    const appUrl = new URL(document.baseURI); appUrl.hash = ''
    if (detailModule) setPageMetadata({ title: pageTitle(detailModule.name + ' for Elektron Octatrack'), description: detailModule.description, url: new URL(moduleHref(detailModule.id), appUrl).href })
    else if (zoomEffect) setPageMetadata({ title: pageTitle(zoomEffect.name + ' for Zoom ' + currentDevice.name), description: zoomEffect.presentation.summary, url: new URL(deviceHref(zoomEffect.machine, 'module/' + zoomEffect.id), appUrl).href })
    else if (digiMod) setPageMetadata({ title: pageTitle(digiMod.title + ' for Elektron ' + currentDevice.name), description: digiMod.summary, url: new URL(deviceHref(digiMod.device, 'module/' + digiMod.id), appUrl).href })
    else if (projectsRoute) setPageMetadata({ title: pageTitle(PROJECT_TITLE), description: PROJECT_DESCRIPTION, url: new URL('projects/', appUrl).href, image: PROJECT_PREVIEW_IMAGE, imageAlt: PROJECT_PREVIEW_ALT })
    else if (route === 'submit') setPageMetadata({ title: pageTitle('Start developing'), description: SUBMIT_DESCRIPTION, url: new URL('submit/', appUrl).href, image: SUBMIT_PREVIEW_IMAGE, imageAlt: SUBMIT_PREVIEW_ALT })
    else if (route === 'news') setPageMetadata({ title: pageTitle('News'), description: NEWS_DESCRIPTION, url: new URL('news/', appUrl).href })
    else if (supportRoute) setPageMetadata({ title: pageTitle('Support Modwerk'), description: SUPPORT_DESCRIPTION, url: new URL('support/', appUrl).href, image: SUPPORT_PREVIEW_IMAGE, imageAlt: SUPPORT_PREVIEW_ALT })
    // A public thread owns its title and description, supplied by its static page and refreshed after loading.
    else if (!route.startsWith('forum/thread/')) {
      const title = bookmarksRoute ? pageTitle('Bookmarked') : picksRoute ? pageTitle('Picks') : overviewRoute || allRoute || route === 'library' ? HOME_TITLE : pageTitle(stabilityViewRoute?'Stability':unitPageName?'Your '+unitPageName:hubRoute?'Your Octatrack':categoriesRoute?'Octatrack modules':machineView==='configuration'?currentDevice.name+' '+w.set:machineView?currentDevice.name+' modules':forumRoute?'Forum':accountRoute?(betaInvitationRoute?'Join the beta':'Account'):developerRoute?(developer?.user&&!route.startsWith('developer/complete')?'Creator settings':'Account'):faqRoute?'FAQ':route==='credits'?'Credits':supportRoute?'Support Modwerk':route==='news'?'News':route==='base'?'Base firmware':route==='privacy'?'Privacy':route==='impressum'?'Impressum':route==='community-rules'?'Community rules':route==='modding-guidelines'?'Modding guidelines':route==='report-content'?'Report content':route==='configuration'?w.Set:route.startsWith('submit')?'Start developing':adminRoute?'Admin workspace':route.startsWith('module-set')?'Module sets':'Module library')
      setPageMetadata({ title, description: HOME_DESCRIPTION, url: appUrl.href })
    }
  }, [categoriesRoute, overviewRoute, projectsRoute, faqRoute, adminRoute, stabilityViewRoute, route,detailModule,digiMod,zoomEffect,forumRoute,accountRoute,betaInvitationRoute,developerRoute,developer?.user,allRoute,bookmarksRoute,picksRoute,supportRoute,machineView,currentDevice.name,w,hubRoute,unitPageName])
  const availabilityError = moduleAvailabilityError(selectedIds, betaAccess)
  const addBlockMap = withPausedBlocks(withSetLimit<{ blocks: Record<string, AddBlock> }>({ blocks: {} }, selectedIds).blocks, betaAccess)
  const showSelection = !mobileWorkspace && (
    (onLibrary && (allMachines || currentDevice.id === 'octatrack' || isDigiDevice(currentDevice.id) || isZoomSetDevice(currentDevice.id)))
    || categoriesRoute || !!(detailModule || digiMod || zoomEffect)
  )
  const browsingSets = ready && showSelection
    ? (allMachines ? ['octatrack', ...DIGI_DEVICES, ...Object.keys(zoomSelected)] : [currentDevice.id]).flatMap(device => activeFor(device) ?? [])
    : []
  const drawerSelection = drawerLayout && !compareWidgets
  const selection = showSelection && <LibrarySelection sets={browsingSets} betaAccess={betaAccess}
    follow={allRoute ? mainRef : undefined} collapsible={drawerSelection} />
  const libraryFilter = allRoute ? allCategory ?? 'all' : filter
  const libraryFamily = accessibleModules.some(module => module.type === family) || (allRoute && (DIGI_MODS.some(mod => mod.category === family) || ZOOM_EFFECTS.some(effect => effect.type === family))) ? family : 'all'
  const visibleModules = accessibleModules.filter((module) =>
    (libraryFilter === 'all' || module.category === libraryFilter)
    && (libraryFamily==='all'||module.type===libraryFamily)
    && (!liveOnly || allRoute || isLiveModule(module.id, statistics?.find(item => item.module_id === module.id)))
    && octatrackMatchesQuery(module, query),
  ).sort((a,b)=>compareModules(a,b,sort,statistics))
  const displayedModules = detailModule ? [detailModule] : allRoute || route === 'library' || octatrackCategoryRoute ? visibleModules : []
  const { viewed: viewedModuleVersions, baseline: moduleBaseline } = useModuleUpdates(displayedModules, MODULES, detailModule?.id)

  function toggleComparison(id: string) { setComparison(current=>current.includes(id)?current.filter(value=>value!==id):current.length<3?[...current,id]:current) }
  // A pick on the Picks page wears the library's own card, wired the same way as in MachineLibrary.
  function pickCard(device: string, id: string, onBrowse: () => void) {
    if (device === 'octatrack') {
      const module = accessibleModules.find(item => item.id === id)
      return module && <ModuleCard key={id} module={module} selected={selectedIds.includes(id)} statistics={statistics?.find(item => item.module_id === id)} viewedVersion={viewedModuleVersions[id]} baseline={moduleBaseline} compared={comparison.includes(id)} canCompare={comparison.length < 3 || comparison.includes(id)} onToggle={() => toggleModule(id)} onCompare={() => toggleComparison(id)} block={addBlockMap[id]} onSwap={removeIds => swapModule(id, removeIds)} onBrowse={onBrowse} />
    }
    const key = device + '-' + id, effect = isZoomSetDevice(device) ? ZOOM_EFFECTS.find(item => item.machine === device && item.id === id) : undefined
    if (effect) return <ZoomEffectCard key={id} effect={effect} selected={(zoomSelected[device] ?? []).includes(id)} statistics={statistics?.find(item => item.module_id === key)} compared={comparison.includes(key)} canCompare={comparison.length < 3 || comparison.includes(key)} onToggle={() => workspace.toggleModule(id, device)} onCompare={() => toggleComparison(key)} onBrowse={onBrowse} />
    const mod = DIGI_MODS.find(item => item.device === device && item.id === id)
    return mod && <DigiModCard key={id} mod={mod} selected={digiSelected[mod.device]?.includes(id) ?? false} statistics={statistics?.find(item => item.module_id === key)} compared={comparison.includes(key)} canCompare={comparison.length < 3 || comparison.includes(key)} onToggle={() => workspace.toggleModule(id, device)} onCompare={() => toggleComparison(key)} onBrowse={onBrowse} />
  }
  function toggleModule(id: string) {
    if (!USB_AUDIO_PACKAGED && id === USB_AUDIO_MODULE && !selectedIds.includes(id)) {
      setCompareOpen(false)
      window.history.pushState(null, '', new URL(moduleHref(id) + '?setup=1', document.baseURI))
      window.dispatchEvent(new Event('hashchange'))
      return
    }
    workspace.toggleModule(id)
  }
  // What the unit's project names that the unit lacks; "Add to set" adds the ones this set does not have yet, all of
  // them or, past the module limit, none, with the reason.
  const neededIds = unitNeeds.ids.filter(id => !selectedIds.includes(id)), neededOverLimit = addAllMessage(selectedIds, neededIds)
  const projectNeeds = { names: unitNeeds.ids.map(id => MODULES.find(module => module.id === id)?.name ?? id), unknown: unitNeeds.unknown,
    add: neededIds.length && !neededOverLimit ? () => neededIds.forEach(toggleModule) : undefined, limit: neededIds.length ? neededOverLimit || undefined : undefined }
  // The set the guided sync is open for.
  const loadingTarget = loadingSet ? workspace.configurations.find(item => item.id === loadingSet) : undefined
  // After a base change the unit starts without its modules: their sync, from a set with exactly them or a new one.
  const [putBackId, setPutBackId] = useState<string>(), [putBackOff, setPutBackOff] = useState<string[]>([])
  function putBack(last: LastSeen) {
    setPutBackOff(last.offIds ?? [])
    const matches = configurationsFor('octatrack').filter(set => sameModules(set.moduleIds.filter(module => !comesWithBase(module)), last.moduleIds) &&
      matchesUsbAudio(set.usbAudio, last))
    const id = (matches.find(set => set.id === active?.id) ?? matches[0])?.id
      ?? workspace.importConfiguration('From my Octatrack', last.moduleIds, true, undefined, 'octatrack', last.usbAudio, last.removedStockFx)
    setPutBackId(id); setLoadingSet(id)
  }
  // Replaces the modules a new one cannot run beside. Adding last goes through toggleModule, which also opens USB setup.
  function swapModule(id: string, removeIds: readonly string[]) {
    for (const removed of removeIds) if (selectedIds.includes(removed)) workspace.toggleModule(removed)
    toggleModule(id)
  }
  function configureUsbAudio(value: UsbAudioConfiguration | undefined) {
    workspace.configureUsbAudio(value)
  }
  async function importSelection(event: ChangeEvent<HTMLInputElement>) {
    const file=event.currentTarget.files?.[0]; event.currentTarget.value=''; if(!file)return
    setImportError('')
    try {
      if(file.size>32*1024)throw new Error(w.Set+' backups must be smaller than 32 KB.')
      const imported=parseSelection(await file.text())
      workspace.importConfiguration(imported.name,imported.moduleIds,imported.keepStockFx2,imported.moduleVersions,'octatrack',imported.usbAudio,octatrackUi?imported.removedStockFx:undefined, imported.classicStartup)
     openEditedSet('octatrack')
    }catch(error){setImportError(error instanceof Error?error.message:'Could not import this '+w.set+'.')}
  }
  function openEditedSet(device: string) { window.location.assign(machineSetHref(device)) }
  function changeConfiguration(id: string) { const item = workspace.configurations.find(value => value.id === id); workspace.selectConfiguration(id); openEditedSet(item ? configurationDevice(item) : currentDevice.id) }
  function submitConfigurationDialog(name: string) {
    const targetDevice = configDialog === 'create' ? createDevice ?? currentDevice.id : currentDevice.id
    ensureActive(activeFor(targetDevice))
    if (configDialog === 'delete') workspace.deleteConfiguration()
    else if (configDialog === 'rename') workspace.renameConfiguration(name)
    else workspace.createConfiguration(name, configDialog === 'duplicate', targetDevice)
    
    // On Your Octatrack a rename or delete keeps you where you are; a new set opens.
    if (!(hubRoute && targetDevice === 'octatrack' && (configDialog === 'rename' || configDialog === 'delete'))) openEditedSet(targetDevice)
  }
  // A module set's ⋯ menu in a device page's list: it acts on that set, which becomes the one you edit.
  // Export only writes the file, in the format of the set's own machine, and leaves the edited set as it is. The Digitakt II
  // backup code comes with the machine builder's catalogue, so it loads on the first export rather than with every page;
  // the export counts once the file is written, and a failure shows above the page's sets.
  function setAction(id: string, action: SetAction) {
    const item = workspace.configurations.find(value => value.id === id)
    if (!item) return
    if (action === 'export') {
      const device = configurationDevice(item)
      if (device === 'digitakt-ii') {
        setExportError('')
        void import('./config/digi-selection').then(backup => { backup.downloadDigiSelection(item, device); trackUsage('configuration_exported') }).catch(error => {
          console.error(error)
          setExportError('Could not export ' + item.name + '.' + (error instanceof Error ? ' ' + error.message : ''))
        })
        return
      }
      downloadSelection(item.moduleIds, firmware, item.name, DSP_LOADER && (item.keepStockFx2 ?? true), item.moduleVersions, item.usbAudio, item.removedStockFx, item.classicStartup)
      trackUsage('configuration_exported')
      return
    }
    workspace.selectConfiguration(id)
    if (action === 'share') window.location.hash = 'forum/new?category=configs&machine=' + configurationDevice(item)
    else setConfigDialog(action)
  }
  // The set that already holds what the unit holds: it is opened, not copied again, and the set page offers no copy of it.
  const unitAudio = inventory && inventoryUsbAudio(usbLink?.getState().identity?.base, inventory)
  const unitSet = unitAudio && configurationsFor('octatrack').find(set => sameModules(set.moduleIds.filter(id => !comesWithBase(id)), unitAudio.moduleIds) && matchesUsbAudio(set.usbAudio, unitAudio))
  function saveUnitAsSet() {
    if (!inventory || !unitAudio) return
    const audio = unitAudio
    if (unitSet) return changeConfiguration(unitSet.id)
    workspace.importConfiguration('From my Octatrack', audio.moduleIds, true, undefined, 'octatrack', audio.usbAudio, inventory.removedStockFx)
    openEditedSet('octatrack')
  }

  // Routes that browse a library: they get the search field and, on phones, the category chips under the app bar.
  const libraryNav = onLibrary || route === 'module-sets'
  useDesktopCommands(command => {
    if (command.go && /^[a-z-]+$/.test(command.go)) window.location.hash = '#' + command.go
    if (command.find) { if (libraryNav) openSearch(); else { findPending.current = true; window.location.hash = '#library' } }
  })
  useEffect(() => { if (findPending.current && libraryNav) { findPending.current = false; requestAnimationFrame(openSearch) } }, [libraryNav])
  const firmwareVerified = !allMachines && currentDevice.id === 'octatrack' && !!firmware
  // The status bar names no machine status where the unit's own card speaks for it: the Octatrack linked without an OS
  // file, and the Digitakt II, which has no build in the browser.
  const machineStatusShown = !(!allMachines && (currentDevice.id === 'digitakt-ii' || (octatrackUi && usbLink && currentDevice.id === 'octatrack' && !firmware)))
  const machineStatus = paused ? 'Firmware paused' : allMachines ? 'All machines' : currentDevice.id !== 'octatrack' ? currentDevice.name + (machineHasMods ? digiDownloadsEnabled(currentDevice.id) ? ' · local builds' : ' · builds in preview' : machineBuildPreview ? ' · core build preview' : ' · no mods yet') : firmware ? 'OS 1.40C verified' : 'No base firmware selected'
  const saveStatus = workspace.saving ? "Saving…" : workspace.storageError ? "Changes not saved" : "Workspace saved on device"
  const legalLinks = <nav className="legal-links" aria-label="Project and legal information">
    {phoneLayout && <><a href="#credits" aria-current={route === 'credits' ? 'page' : undefined}>Credits</a><a href="#modding-guidelines" aria-current={route === 'modding-guidelines' ? 'page' : undefined}>Modding guidelines</a></>}
    <a href="#privacy">Privacy</a><a href="#impressum">Impressum</a><a href="#report-content">Report content</a>
  </nav>
  const machinePicker = (summary?: string) => <MachineSwitcher summary={summary} current={currentDevice} all={allMachines} counts={machineCounts} compact={phoneLayout} />
  // Phones keep Compare and Build firmware out of the library header; a dock offers them once there is something to act on.
  // The Bookmarked page keeps no category row on a phone: its links lead back into the whole library.
  const phoneLibrary = phoneLayout && onLibrary && !bookmarksRoute
  const comparedNames = comparison.map(id => MODULES.find(module => module.id === id)?.name ?? DIGI_MODS.find(mod => mod.device + '-' + mod.id === id)?.title ?? id)
  // A beta-only machine's set, for someone without beta access: the dock offers Join beta instead, with or without modules.
  const dockJoin = phoneLibrary && betaJoin && BETA_JOIN_MACHINES.includes(configurationTarget) ? betaJoinButton(betaPlaces, DEVICES_BY_ID[configurationTarget].name) : undefined
  const dockBuild = phoneLibrary && (configurationCount > 0 || !!dockJoin) && (allMachines || machineCanConfigure) ? { count: configurationCount, detail: (activeFor(configurationTarget)?.name ?? (dockJoin ? DEVICES_BY_ID[configurationTarget].name + ' beta' : 'Configuration')) + (allMachines ? ' · ' + DEVICES_BY_ID[configurationTarget].name : ''), href: dockJoin ? dockJoin.href : configurationHref, join: dockJoin } : null
  const libraryDock = phoneLibrary && (comparison.length > 0 || !!dockBuild)

  // Your Octatrack (#octatrack and #octatrack/set), on the base path: the sets beside the unit, with the configuration page's
  // header and module grid in it, and the set as a file for the card.
  const hubPage = <Suspense fallback={null}><OctatrackHub view={hubView} link={usbLink ?? null} inventory={inventory} sets={configurationsFor('octatrack')} selectedId={active?.id} needs={projectNeeds} username={session.user?.username} onSelect={changeConfiguration} onSync={setLoadingSet} onInstall={openBaseInstall}
    onNew={() => newConfiguration('octatrack')} onImport={() => importRef.current?.click()} onSetAction={setAction} onSaveUnit={saveUnitAsSet} onWelcome={!paused && OCTATRACK_BASE_RELEASED ? () => setBaseInstall('welcome') : undefined}
    onFill={ids => { workspace.addModules(ids) }}
    onReport={id => { const target = id ?? active?.id; if (target) setReportingConfiguration({ machine: 'octatrack', id: target }) }}
    header={<><header className="hub-page-heading">
      <div><h1>Your Octatrack</h1><p>Your module sets stay in this browser.</p></div>
      <div className="hub-heading-actions">
        {session.available && !sessionLoading && !session.user && <nav aria-label="Workspace account">
          <a href={accountHref('login', route)}>Sign in</a>
          <a href={accountHref('register', route)}>Create account</a>
        </nav>}
        {!!selectedIds.length && <button type="button" className="button button-quiet module-issue-action" aria-haspopup="dialog" onClick={() => active && setReportingConfiguration({ machine: 'octatrack', id: active.id })}><Icon name="message" size={15} />Report a problem</button>}
      </div></header>
      <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={event=>void importSelection(event)} aria-label="Import module set backup"/>{importError&&<p className="file-error" role="alert">{importError}</p>}</>}
    grid={<>{availabilityError && <p className="file-error" role="alert">{availabilityError}</p>}<ModuleGrid ids={selectedIds} inventory={inventory} describe={id => id === USB_AUDIO_MODULE && active?.usbAudio ? usbAudioLayout(active.usbAudio.layout).name : !isModuleAvailable(id, betaAccess) ? 'Temporarily unavailable' : MODULES.find(module => module.id === id)?.detail ?? ''} onOpen={setOpenModule} onRemove={toggleModule} onKeep={toggleModule} onSaveUnit={unitSet ? undefined : saveUnitAsSet} /></>}
    card={<>{!paused && <CardSetDownload set={active && { name: active.name, moduleIds: active.moduleIds, removedStockFx: active.removedStockFx, usbAudio: active.usbAudio }} onInstall={openBaseInstall} />}<OctatrackModulesOverview /></>} /></Suspense>
  const categoryNav = <nav className={phoneLayout ? 'sidebar-nav' : 'library-categories'} aria-label="Module library" ref={phoneLayout ? libraryNavRef : undefined}>
    <a href={libraryHref()} className={onLibrary && !libraryCategory ? 'active' : ''} aria-current={onLibrary && !libraryCategory ? 'page' : undefined}>
      {phoneLayout && <Icon name="grid" />}<span>All modules</span><small>{libraryCount()}</small>
    </a>
    {BROWSE_CATEGORIES.map(category => {
      const count = libraryCount(category), current = onLibrary && libraryCategory === category
      if (!phoneLayout && !count && !current) return null
      return <a key={category} href={libraryHref(category)} onClick={() => setFamily('all')} className={(current ? 'active' : '') + (count ? '' : ' is-empty') + (category === 'standalone' ? ' sidebar-standalone' : '')} aria-current={current ? 'page' : undefined}>
        {phoneLayout && <Icon name={category === 'standalone' ? 'lock' : category === 'performance' ? 'grid' : category === 'effects' || category === 'midi-usb' ? 'wave' : 'sliders'} />}
        <span><span className="card-kind-ink category-ink" style={{ background: CATEGORY_INKS[category] }} aria-hidden="true" />{LIBRARY_CATEGORY_LABELS[category]}</span><small>{count}</small>
      </a>
    })}
  </nav>
  const libraryCurrent = (onLibrary && !bookmarksRoute) || categoriesRoute || !!(detailModule || digiMod || zoomEffect)
  const bookmarkCount = listedBookmarks(bookmarkIds, id => accessibleModules.some(module => module.id === id)).length
  const resourcesRef = useRef<HTMLDetailsElement>(null)
  // An Octatrack category list (#effects …) sits under the Octatrack's page in the breadcrumb.
  const octatrackCategory = octatrackCategoryRoute
  const moduleTitle = detailModule?.name ?? digiMod?.title ?? zoomEffect?.name ?? communityModule?.title
  // The trail above a page: an Octatrack module sits under its machine and category, as its list does.
  const breadcrumbParents: [string, string][] = detailModule ? [['Octatrack', deviceHref('octatrack')], [LIBRARY_CATEGORY_LABELS[detailModule.category], deviceHref('octatrack', detailModule.category)]]
    : moduleTitle ? [['Modules', libraryHref()]] : octatrackCategory ? [['Octatrack', deviceHref('octatrack')]] : []
  const breadcrumbSection = categoriesRoute ? 'Octatrack' : bookmarksRoute ? 'Bookmarked' : picksRoute ? 'Picks' : stabilityViewRoute ? 'Stability' : hubRoute ? 'Your Octatrack' : unitPageName ? 'Your ' + unitPageName
    : projectsRoute ? PROJECT_TITLE : faqRoute ? 'Help & FAQ' : route === 'credits' ? 'Credits' : supportRoute ? 'Support Modwerk' : route === 'news' ? 'News'
    : route === 'base' ? 'Base firmware' : configuration || machineView === 'configuration' ? w.Set
    : route === 'privacy' ? 'Privacy' : route === 'impressum' ? 'Impressum' : route === 'community-rules' ? 'Community rules'
    : route === 'modding-guidelines' ? 'Modding guidelines' : route === 'report-content' ? 'Report content'
    : forumRoute ? 'Forum' : betaInvitationRoute ? 'Join the beta' : accountRoute ? 'Account' : developerRoute ? 'Creator settings'
    : adminRoute ? 'Admin workspace' : route.startsWith('submit') ? 'Start developing'
    : route.startsWith('module-set') ? 'Module sets' : missingRoute ? 'Page unavailable' : 'Modules'
  const resourcesCurrent = forumRoute || projectsRoute || faqRoute || (supportRoute || ['news', 'base', 'credits', 'modding-guidelines'].includes(route)) || (!DEVELOP_HIGHLIGHT && route.startsWith('submit'))
  useEffect(() => {
    if (resourcesCurrent && resourcesRef.current) resourcesRef.current.open = true
  }, [resourcesCurrent, route])
  const dialogOpen = !!baseInstall || !!loadingTarget || !!openModule || !!configDialog || configurationsOpen || compareOpen || !!reportingConfiguration
  const meters = (
    <Suspense fallback={null}>
      {usbLink && octatrackUi && !(hubRoute && hubView === 'status') && <OctatrackLoadWidget link={usbLink} />}
      {dt2Link && dt2Connected && dt2View !== 'status' && <Dt2LoadWidget link={dt2Link} />}
      {showSelection && betaUi && cyclesAccess && <ElektronLoadWidget device={DEVICES_BY_ID['model-cycles']} access={cyclesAccess} />}
      {showSelection && betaUi && rytmAccess && <ElektronLoadWidget device={DEVICES_BY_ID['analog-rytm-mkii']} access={rytmAccess} />}
      {showSelection && zoomConnected && zoomLink && zoomState.status === 'ready' && zoomState.identity?.midistomp &&
        <ZoomLoadWidget key={zoomState.connection} device={zoomConnected} link={zoomLink} />}
    </Suspense>
  )
  const machineWidgets = <div className={'machine-widgets widgets-' + widgets}>
    {!drawerSelection && selection}
    {compareWidgets && widgets === 'toolbar'
      ? <Suspense fallback={null}><ToolbarLoad>{meters}</ToolbarLoad></Suspense>
      : meters}
  </div>
  const sidebar = <aside className="sidebar" aria-label="App sidebar">
        {phoneLayout ? <>
          <div className="library-nav-row">{phoneLibrary && machinePicker()}{categoryNav}</div>
          {phoneLibrary && <div className="library-results-slot" ref={setResultsSlot} />}
        </> : <>
          <div className="sidebar-brand">
            <a className="app-brand" href="#overview"><BrandMark category={brandCategory} size={34} /><BrandName session={session} /></a>
            {drawerLayout && <button type="button" className="drawer-control" aria-label="Close navigation" onClick={() => drawerRef.current?.close()}><Icon name="close" /></button>}
          </div>
          <div className="sidebar-scroll">
            <nav className="sidebar-nav primary-nav" aria-label="Main navigation">
              <a href="#overview" className={overviewRoute ? 'active' : ''} aria-current={overviewRoute ? 'page' : undefined}><Icon name="home" /><span>Overview</span></a>
              <a href={libraryHref()} className={libraryCurrent ? 'active' : ''} aria-current={onLibrary && !libraryCategory ? 'page' : libraryCurrent ? 'location' : undefined}><Icon name="grid" /><span>Module library</span></a>
              <a href="#bookmarks" className={bookmarksRoute ? 'active' : ''} aria-current={bookmarksRoute ? 'page' : undefined}><Icon name="bookmark" /><span>Bookmarked</span>{bookmarksNew ? <span className="sidebar-feature-new">New</span> : bookmarkCount > 0 && <small>{bookmarkCount}</small>}</a>
              <a href="#picks" className={picksRoute ? 'active' : ''} aria-current={picksRoute ? 'page' : undefined}><Icon name="pin" /><span>Picks</span>{picksBadge === 'new' ? <span className="sidebar-feature-new">New</span> : picksBadge === 'dot' && <span className="sidebar-unread-dot" role="img" aria-label="New picks" />}</a>
            </nav>
            <section className="sidebar-workspace" aria-label="Your workspace">
              {octatrackUi && <div className="sidebar-section-label">Your workspace</div>}
              {octatrackUi ? <Suspense fallback={null}>{(() => {
                const last = DEVICES_BY_ID[lastMachine() ?? '']
                const { device, pedal } = sidebarMachine({ allMachines, current: currentDevice, currentTakesSets: machineCanConfigure, currentHasSet: !!machineActive, last, lastTakesSets: !!last && takesSets(last), octatrackConnected, dt2Connected, pedalPage: zoomHub?.device, pedalConnected: zoomConnected, octatrackPage: hubRoute || configuration })
                if (pedal) return <><InstrumentItem device={device} href={zoomHubHref(device.id)} zoom={zoomLink} current={!!zoomHub} />{zoomLink && <ZoomSidebarStatus link={zoomLink} onInstall={() => setZoomInstall(true)} />}</>
                // The Digitakt II's card is the Octatrack's wherever the Octatrack's has its link (a computer): on its link for
                // beta testers, else Not connected, leading to its page under the beta gate, without asking for MIDI.
                if (device.id === 'digitakt-ii' && !mobileWorkspace && !touchOnly) return <Dt2SidebarItem link={dt2Link} set={activeFor('digitakt-ii')} current={!!dt2View} forceInstall={dt2FirstInstallPreview} onInstall={() => { if (dt2Link) setDt2Install(!dt2FirstInstallPreview && dt2Link.getState().status === 'ready' ? 'update' : 'install') }} />
                const unit = device.id === 'octatrack' && !!usbLink
                return <><InstrumentItem device={device} set={unit ? active : activeFor(device.id)} href={device.family === 'zoom' ? zoomHubHref(device.id) : machineSetHref(device.id)} link={unit ? usbLink : null} inventory={inventory} current={unit ? hubRoute : device.family === 'zoom' ? !!zoomHub : device.id === 'digitakt-ii' ? !!dt2View : configuration || machineView === 'configuration'} />{unit && usbLink && <OctatrackSidebarStatus link={usbLink} onInstall={() => openBaseInstall()} />}</> })()}</Suspense> : <>
                <div className="sidebar-section-label configuration-label"><span>Configurations</span><button className="icon-button" aria-label={'New ' + (machineCanConfigure ? currentDevice.name : 'Octatrack') + ' configuration'} disabled={!ready} onClick={() => newConfiguration(machineCanConfigure ? currentDevice.id : 'octatrack')}><Icon name="plus" size={18} /></button></div>
                <div className="configuration-launcher"><button type="button" className="configuration-browse" onClick={event => { event.currentTarget.focus(); setConfigurationsOpen(true) }}><Icon name="file" size={17} /><span>Browse configurations</span><small>{workspace.configurations.length}</small></button><button type="button" className="configuration-recent" disabled={!sidebarConfiguration} onClick={() => { const item = allMachines ? storedActive : machineActive; if (item) changeConfiguration(item.id) }}>{sidebarConfiguration ? <><span>{sidebarConfiguration.name}</span><small>{DEVICES_BY_ID[configurationDevice(sidebarConfiguration)].name} · current</small></> : <><span>No configuration yet</span><small>Saved on this device</small></>}</button></div>
              </>}
              {paused ? null : mobileWorkspace ? <a className="sidebar-build" href={configurationHref}><Icon name="sliders" size={16} /><span className="sidebar-build-copy"><strong>Open configuration</strong></span></a> : (octatrackUi && usbLink && currentDevice.id === 'octatrack') || currentDevice.id === 'digitakt-ii' ? null : allMachines ? <div className="sidebar-build"><span className="status-dot" /><span className="sidebar-build-copy"><strong>Builds are per machine</strong><small>Choose a machine in the library to build its firmware.</small></span></div> : currentDevice.id === 'octatrack' ? <a className="sidebar-build" href="#octatrack/setup">
                <span className="status-dot" />
                <span className="sidebar-build-copy"><strong>Set up your Octatrack</strong></span>
                <Icon name="arrow" size={14} />
              </a> : isZoomSetDevice(currentDevice.id) ? <a className="sidebar-build" href={configurationHref}>
                <Icon name="sliders" size={16} /><span className="sidebar-build-copy"><strong>Open pedal set</strong></span><Icon name="arrow" size={14} />
              </a> : machineCanConfigure ? <a className="sidebar-build" href={configurationHref}><span className="status-dot preview" /><span className="sidebar-build-copy"><strong>{machineBuildPreview ? 'Core build preview' : 'Build in your browser'}</strong>{!digiDownloadsOpen(currentDevice.id, betaUi) && <small>Check and build {currentDevice.name} firmware. Downloads remain disabled pending review.</small>}</span><Icon name="arrow" size={14} /></a> : <a className="sidebar-build" href={issueRepository() + '/blob/main/docs/ADD_A_MACHINE.md'} target="_blank" rel="noreferrer"><span className="status-dot" /><span className="sidebar-build-copy"><strong>No mods yet</strong></span><Icon name="arrow" size={14} /></a>}
              {widgets === 'workspace' && machineWidgets}
            </section>
            {DEVELOP_HIGHLIGHT && <DevelopCard current={route.startsWith('submit')} />}
            <details className="sidebar-resources" ref={resourcesRef} open>
              <summary>Resources</summary>
              <nav className="sidebar-nav" aria-label="Resources">
                <div className="sidebar-nav-row"><a href="#forum" className={forumRoute ? 'active' : ''} aria-current={route === 'forum' ? 'page' : forumRoute ? 'location' : undefined}><Icon name="message" /><span>Forum</span></a><MembersOnlineChip presence={presence} /></div>
                <a href="#news" aria-current={route === 'news' ? 'page' : undefined}><Icon name="news" /><span>News</span>{newsUnread && route !== 'news' && <span className="sidebar-unread-dot" role="img" aria-label="New posts" />}</a>
                <a href="#projects" aria-current={projectsRoute ? 'page' : undefined}><Icon name="external" /><span>Other projects</span></a>
                {!DEVELOP_HIGHLIGHT && <a href="#submit" aria-current={route.startsWith('submit') ? 'page' : undefined}><Icon name="plus" /><span>Start developing</span></a>}
                <a href="#base" aria-current={route === 'base' ? 'page' : undefined}><Icon name="shield" /><span>Base firmware</span></a>
                <HiatusNotice machine={currentDevice.id} only="restore" />
                <a href="#faq" aria-current={faqRoute ? 'page' : undefined}><Icon name="help" /><span>Help &amp; FAQ</span></a>
                <a href="#credits" aria-current={route === 'credits' ? 'page' : undefined}><Icon name="heart" /><span>Credits</span></a>
                <a href="#support" aria-current={supportRoute ? 'page' : undefined}><Icon name="star" /><span>Support Modwerk</span><LiveSupportGoalChip /></a>
                <a href="#modding-guidelines" aria-current={route === 'modding-guidelines' ? 'page' : undefined}><Icon name="file" /><span>Modding guidelines</span></a>
              </nav>
            </details>
            {drawerLayout && legalLinks}
          </div>
          {widgets === 'sidebar' && machineWidgets}
          <div className="sidebar-bottom">
            <HiatusNotice machine={currentDevice.id} only="note" />
            <AccountMenu route={route} />
          </div>
        </>}
  </aside>
  return (
    <BetaUi.Provider value={octatrackUi}><OctatrackLinkContext.Provider value={usbLink ?? null}>
      {diagnosticsSubject && !usbLinkPreview && usbPreview !== 'diagnostics' && <Suspense fallback={null}><OctatrackDiagnosticsCollector memberId={diagnosticsSubject} link={usbLink ?? null} inventory={inventory}/></Suspense>}
      {diagnosticsSubject && !usbLinkPreview && <Suspense fallback={null}><DiagnosticsInvitationGate key={diagnosticsSubject} memberId={diagnosticsSubject} link={usbLink ?? null} eligible={hubRoute || configuration || machineView === 'configuration'} blocked={dialogOpen} preview={import.meta.env.DEV && usbPreview === 'diagnostics'}/></Suspense>}
      {!paused && usbLink && <Suspense fallback={null}><PutBackModules link={usbLink} inventory={inventory} waiting={dialogOpen} onPutBack={putBack}/></Suspense>}
    <div className={'app-shell' + (phoneLayout ? (phoneLibrary ? ' has-library-nav' : '') + (toolbarHidden ? ' is-toolbar-hidden' : '') + (libraryDock ? ' has-library-dock' : '') : '')}>
      <a className="skip-link" href="#main-content" onClick={(event) => { event.preventDefault(); mainRef.current?.focus() }}>Skip to content</a>
      {drawerLayout ? <dialog ref={drawerRef} id="navigation-drawer" className="navigation-drawer" aria-label="Navigation" onClick={event => {
        if (event.target === event.currentTarget || (event.target instanceof Element && event.target.closest('a[href]') && !event.ctrlKey && !event.metaKey && !event.shiftKey)) event.currentTarget.close()
      }}>{sidebar}</dialog> : sidebar}
      {compareOpen&&<ModuleComparison betaAccess={betaAccess} ids={comparison} selected={selectedIds} onToggle={toggleModule} digiSelected={digiSelected} onToggleDigi={(device,id)=>workspace.toggleModule(id,device)} onClose={()=>setCompareOpen(false)}/>}
      {configurationsOpen && <ConfigurationBrowser configurations={workspace.configurations} activeId={sidebarConfiguration?.id} currentDevice={machineCanConfigure ? currentDevice.id : 'octatrack'} onSelect={changeConfiguration} onCreate={newConfiguration} onClose={() => setConfigurationsOpen(false)} />}
      {reportingConfiguration && <ConfigurationReportDialog machine={reportingConfiguration.machine} configurationId={reportingConfiguration.id} onClose={() => setReportingConfiguration(null)} />}
      {configDialog && <ConfigurationDialog mode={configDialog} initialName={configDialog === 'create' ? '' : configDialog === 'duplicate' ? (machineActive?.name ?? '') + ' copy' : machineActive?.name ?? ''} onSubmit={submitConfigurationDialog} onClose={() => { setConfigDialog(null); setCreateDevice(null) }} />}
      <PublicAnnouncement next={route} enabled={newsEnabled} />
      {remoteSessionSeen && session.user?.verified && <Suspense fallback={null}><RemoteSessionGate key={session.user.id} /></Suspense>}
      {/* While an administrator keeps the public round open: the beta runs over USB, so only on a computer. */}
      {baseInstall === 'welcome' && <Suspense fallback={null}><OctatrackWelcome link={usbLink ?? null} usbBrowser={usbBrowser} savedSets={configurationsFor('octatrack').some(set => set.moduleIds.length > 0)}
        onLater={() => { setBaseLayoutWanted(undefined); setBaseInstall(null) }} onSetUp={() => setBaseInstall('manual')} /></Suspense>}
      {!paused && session.available && !sessionLoading && !betaAccess && !baseInstall && !touchOnly && !mobileWorkspace && !accountRoute && !faqRoute && !['privacy', 'impressum', 'community-rules', 'modding-guidelines', 'report-content'].includes(route) && <Suspense fallback={null}><BetaJoinPrompt machine={currentDevice.id === 'digitakt-ii' ? 'digitakt-ii' : 'octatrack'} /></Suspense>}
      {/* A beta tester's lapsed diagnostics offer: everywhere but the FAQ, the legal pages and the account (export, deletion). */}
      {betaAccess && <Suspense fallback={null}><LapsedDiagnosticsGate key={session.user!.id} link={usbLink ?? null} enabled={!accountRoute && !faqRoute && !['privacy', 'impressum', 'community-rules', 'modding-guidelines', 'report-content'].includes(route)} /></Suspense>}
      <div className="octatrack-float">
        <Suspense fallback={null}>
          {usbLink && !hubRoute && !loadingTarget && <OctatrackActivity link={usbLink}/>}
        </Suspense>
      </div>
      <Suspense fallback={null}>
      {openModule && (() => {
        // Page through the grid's order: the set's modules, then the ones leaving the unit.
        const order = [...selectedIds, ...(inventory?.moduleIds.filter(id => !selectedIds.includes(id)) ?? [])].filter(id => MODULES.some(item => item.id === id))
        const module = MODULES.find(item => item.id === openModule), index = order.indexOf(openModule)
        const step = (at: number) => { const id = index >= 0 ? order[at] : undefined; return id ? { title: MODULES.find(item => item.id === id)!.name, go: () => setOpenModule(id) } : undefined }
        const state = unitState(openModule, selectedIds, inventory)
        return module && <ModuleDialog title={module.name} index={index >= 0 ? index : undefined} total={order.length} prev={step(index - 1)} next={step(index + 1)} status={state && <StateChip state={state}>{UNIT_STATE[state]}</StateChip>} actions={<ShareModuleButton id={module.id} title={module.name} />} onClose={() => setOpenModule(undefined)}><ModuleDetail key={module.id} modal module={module} statistics={statistics?.find(item => item.module_id === module.id)} selected={selectedIds.includes(module.id)} addBlock={addBlockMap[module.id]} onSwap={removeIds => swapModule(module.id, removeIds)} usbAudio={active?.usbAudio} configurationName={active?.name} configurationId={active?.id} onConfigureUsbAudio={configureUsbAudio} onToggle={() => toggleModule(module.id)} /></ModuleDialog> })()}
      {!paused && usbKit && loadingTarget && !baseInstall && <LoadDialog key={loadingTarget.id} link={usbKit.link} set={{ name: loadingTarget.name, moduleIds: loadingTarget.moduleIds, removedStockFx: loadingTarget.removedStockFx, usbAudio: loadingTarget.usbAudio }} putBack={putBackId === loadingTarget.id} comesBackOn={putBackId === loadingTarget.id ? putBackOff : undefined} inventory={inventory} prepareUpdate={usbKit.prepareUpdate} onClose={() => { setLoadingSet(undefined); setPutBackId(undefined) }} onInstallBase={openBaseInstall} onEdit={() => { setLoadingSet(undefined); changeConfiguration(loadingTarget.id) }} onReport={() => { setLoadingSet(undefined); setReportingConfiguration({ machine: 'octatrack', id: loadingTarget.id }) }} />}
      {usbLink && guideOpen && <BaseInstallDialog link={usbLink} returnSetId={loadingSet} launch={baseInstall === 'preview'} account={!session.user ? 'visitor' : !session.user.verified ? 'unverified' : undefined} gate={buildGate.passed ? undefined : { next: route, skip: buildGate.skip }} onAccount={leaveGuideForAccount} diagnosticsStep={baseGuideDiagnosticsStep} onStage={onBaseGuideStage} onStep={countBaseGuideStep} firmwareReady={!!firmware || hosted} hostedBase={hosted ? (layout, step) => import('./config/hosted-bases').then(({ hostedOctatrackBase }) => hostedOctatrackBase(layout, step)) : undefined} firmwareError={fileError} onRetrySaved={workspace.retrySaved} modwerkStock={modwerkStock && !!firmware} onChooseFirmware={file => { setModwerkStock(false); void readFile(file) }} layout={baseLayoutWanted} set={loadingTarget ?? active} buildBase={(layout, step) => workspace.firmwareClient.current?.buildBase(layout, step) ?? Promise.reject(new Error('Reload the page.'))} onClose={() => { setBaseLayoutWanted(undefined); setBaseInstall(null) }} onReady={() => { setBaseLayoutWanted(undefined); setBaseInstall(null); openEditedSet('octatrack') }}/>}
      {!paused && dt2Link && dt2Sync && !dt2Install && (() => {
        const set = workspace.configurations.find(item => item.id === dt2Sync.setId)
        if (dt2Sync.setId && !set) return null
        return <Dt2Sync key={set?.id ?? 'installed'} link={dt2Link} set={set} onClose={() => setDt2Sync(undefined)}
          onEdit={() => { setDt2Sync(undefined); window.location.assign('#digitakt-ii/set') }}
          onInstallBase={() => setDt2Install('update')}
          onReport={set && (() => setReportingConfiguration({ machine: 'digitakt-ii', id: set.id }))} />
      })()}
      {!paused && dt2Link && dt2Install && <Dt2BaseDialog link={dt2Link} hostedBase={session.user?.verified ? loadDigitaktIIBase : undefined} update={dt2Install === 'update'} diagnosticsStep={dt2GuideDiagnosticsStep} onStep={countDt2BaseGuideStep} onClose={() => setDt2Install(undefined)} />}
      {!paused && zoomLink && zoomInstall && <ZoomBaseDialog link={zoomLink} device={DEVICES_BY_ID['zoom-ms-70cdr']} onClose={() => setZoomInstall(false)} />}
      </Suspense>
      <HardwareFeedbackCheckIn enabled={!accountRoute && !developerRoute && !adminRoute && !['privacy', 'impressum', 'community-rules', 'modding-guidelines', 'report-content', 'submit'].includes(route.split('/')[0]) && !firmwareFeedbackPreview}/>
      <SupportMilestone enabled={!accountRoute && !developerRoute && !adminRoute && !['privacy', 'impressum', 'community-rules', 'modding-guidelines', 'report-content', 'submit', 'support'].includes(route.split('/')[0])}/>
      <div className="workspace">
        <header className="app-toolbar" ref={toolbarRef}>
          <a className="toolbar-brand" href="#overview" aria-label="Modwerk overview"><img src={import.meta.env.BASE_URL + 'modwerk-mark.svg'} width="30" height="30" alt="" /><BrandName session={session} /></a>
          <div className="toolbar-title">
            {drawerLayout && <button type="button" className="drawer-control" aria-label="Open navigation" title="Open navigation" aria-haspopup="dialog" aria-controls="navigation-drawer" onClick={() => drawerRef.current?.showModal()}><Icon name="menu" /></button>}
            <nav className="toolbar-breadcrumb" aria-label="Breadcrumb">
              <a className="breadcrumb-home" href="#overview" aria-label="Overview" title="Overview" aria-current={overviewRoute ? 'page' : undefined}>
                <Icon name="home" size={16} /><span>Overview</span>
              </a>
              {!overviewRoute && <><span className="breadcrumb-divider" aria-hidden="true">/</span>
                {breadcrumbParents.map(([label, href]) => <Fragment key={href}><a className="breadcrumb-parent" href={href}>{label}</a><span className="breadcrumb-divider" aria-hidden="true">/</span></Fragment>)}
                <span className="breadcrumb-current" aria-current="page">{moduleTitle ?? (octatrackCategory ? LIBRARY_CATEGORY_LABELS[octatrackCategory] : breadcrumbSection)}</span>
              </>}
            </nav>
          </div>
          {libraryNav && <><label className={'search' + (searchExpanded ? ' is-open' : '')}><Icon name="search" size={15} /><input ref={searchRef} type="search" aria-label={route==='module-sets'?'Search module sets':'Search modules'} placeholder={route==='module-sets'?'Search sets':'Search modules'} value={query} onChange={(event) => setQuery(event.target.value)} onBlur={() => { if (!query) setSearchOpen(false) }} onKeyDown={(event) => { if (phoneLayout && event.key === 'Escape') closeSearch() }} /></label><button ref={searchToggleRef} type="button" className="toolbar-icon search-toggle" aria-label={route==='module-sets'?'Search module sets':'Search modules'} onClick={openSearch}><Icon name="search" size={20} /></button><button type="button" className="search-cancel" onClick={closeSearch}>Cancel</button></>}
          <div className="toolbar-actions">
            <NotificationBell next={route} />
            {widgets === 'toolbar' && machineWidgets}
            {!(layout === 'desktop' && octatrackUi && configuration) && <a className={'configuration-button' + (configurationCount ? '' : ' is-empty')} href={configurationHref} aria-label={"Open " + w.set + ", " + configurationCount + " modules selected"} aria-current={configuration || machineView === 'configuration' ? 'page' : undefined}><Icon name="sliders" size={16} /><span>{octatrackUi ? activeFor(configurationTarget)?.name ?? w.Set : w.Set}</span><span className="toolbar-count">{configurationCount}</span></a>}
            <MobileMenu machine={currentDevice.id} bookmarks={{ count: bookmarkCount, fresh: bookmarksNew }} picks={picksBadge} onConfigurations={() => octatrackUi ? window.location.assign('#module-sets') : setConfigurationsOpen(true)} route={route} online={online} selectedCount={configurationCount} configurationHref={configurationHref} admin={session.admin} developer={!!developer?.user} highlightDevelop={DEVELOP_HIGHLIGHT} />
            {desktop && <button type="button" className="desktop-menu-button" aria-label="App menu" title="App menu" onClick={event => openAppMenu(desktop, event.currentTarget)}><Icon name="more" size={18} /></button>}
          </div>
        </header>
        {widgets === 'strip' && machineWidgets}
        <main className="workspace-content" id="main-content" ref={mainRef} tabIndex={-1}>
          {firmwareFeedbackPreview && <Suspense fallback={null}><FirmwareFeedbackPreview/></Suspense>}
          {supportThanksPreview && <SupportMilestonePreview/>}
          {!accountRoute && <SignupWelcome key={route} />}
          {!accountRoute && !developerRoute && !configuration && machineView !== 'configuration' && !adminRoute && !['privacy', 'impressum', 'community-rules', 'modding-guidelines', 'report-content'].includes(route) && <HardwareFeedbackReminder />}
          {workspace.storageError && <div className="file-error" role="alert">{workspace.storageError} Export important configurations before closing this tab.</div>}
          {(configuration || machineView === 'configuration' || route.startsWith('module-set')) && <UnreadableSetsNote sets={workspace.unreadable} set={w.set} plural={w.sets} />}
          <RenderBoundary resetKey={route} fallback={error => <PageError error={error} />}>
          {projectsRoute ? <ProjectsPage key={`projects-page:${route}`} route={route} /> :  faqRoute ? <FaqPage key={route} open={faqEntry} machine={currentDevice.id} /> : route === 'credits' ? <CreditsPage /> : stabilityViewRoute ? <Suspense fallback={<p role="status">Loading the Stability view…</p>}><StabilityView key={route} token={stabilityViewToken(route)} /></Suspense> : supportRoute ? <SupportPage /> : route === 'news' ? <NewsPage /> : route === 'base' ? <BasePage key={currentDevice.id} machine={currentDevice.id} /> : overviewRoute ? <OverviewPage overview={overview} betaAccess={betaAccess} betaPlaces={betaPlaces} /> : !ready ? <div className="loading-panel" role="status">Opening your workspace…</div> : <>
          {picksRoute ? <MaintainerPicksPage onSaved={() => markPicksSeen()} onBrowse={(pick, moduleId) => rememberBrowse({ route: 'picks', query: '', family: 'all', sort, label: pickSetName(pick), anchor: pickRowId(pick) + ':' + moduleId, ids: pick.moduleIds.map(item => pick.device === 'octatrack' ? item : pick.device + '-' + item) })} returnTo={browse?.route === 'picks' ? browse.anchor : undefined} onReturned={forgetPicksReturn} firstDevice={currentDevice.id} octatrackIds={new Set(accessibleModules.map(module => module.id))} renderCard={pickCard} onCopy={(device, name, ids) => { workspace.importConfiguration(name, ids, true, undefined, device); openEditedSet(device) }} /> : categoriesRoute ? <OctatrackCategories modules={accessibleModules} selected={selectedIds} buildHref={configurationHref} /> : onLibrary ? <MachineLibrary betaUi={betaUi} betaPlaces={betaJoin ? betaPlaces : undefined} buildDevice={DEVICES_BY_ID[configurationTarget]} bookmarked={bookmarksRoute ? bookmarkIds : undefined} categoryNav={phoneLayout || bookmarksRoute ? undefined : categoryNav} buildHref={configurationHref} buildText={isZoomSetDevice(configurationTarget) ? 'Your ' + DEVICES_BY_ID[configurationTarget].name : undefined} buildLabel={isZoomSetDevice(configurationTarget) ? 'Open your ' + DEVICES_BY_ID[configurationTarget].name + ' and sync your set to it' : 'Build firmware for ' + DEVICES_BY_ID[configurationTarget].name} octatrackCatalogue={accessibleModules} onClearQuery={() => setQuery('')} onBrowse={rememberBrowse} device={allMachines ? undefined : currentDevice} machinePicker={phoneLayout || bookmarksRoute ? undefined : machinePicker} phone={phoneLayout} resultsSlot={resultsSlot} query={query} category={libraryCategory as ModuleCategory | undefined} octatrackModules={visibleModules} family={family} onFamilyChange={setFamily} liveOnly={liveOnly} onLiveOnlyChange={setLiveOnly} sort={sort} onSortChange={setSort} statistics={statistics} octatrackBlocks={addBlockMap} onSwapOctatrack={swapModule} comparison={comparison} onCompare={toggleComparison} onOpenComparison={() => setCompareOpen(true)} viewedModuleVersions={viewedModuleVersions} moduleBaseline={moduleBaseline} octatrackSelected={selectedIds} onToggleOctatrack={toggleModule} digiSelected={digiSelected} onToggleDigi={(device, id) => workspace.toggleModule(id, device)} zoomSelected={zoomSelected} onToggleZoom={(device, id) => workspace.toggleModule(id, device)} onClearSearch={() => { setQuery(''); setFamily('all'); setLiveOnly(false) }}>
            {!allMachines && currentDevice.id === 'octatrack' && !!catalog.filter((item,index,items)=>!MODULES.some(module=>module.id===item.module_id)&&items.findIndex(other=>other.module_id===item.module_id)===index).length && <section className="published-collection"><h2>Community modules</h2><div className="module-grid">{catalog.filter((item,index,items)=>!MODULES.some(module=>module.id===item.module_id)&&items.findIndex(other=>other.module_id===item.module_id)===index).sort((a,b)=>compareModules({id:a.module_id,name:a.title,authorName:a.author,addedAt:a.added_at??undefined,updatedAt:a.updated_at??undefined},{id:b.module_id,name:b.title,authorName:b.author,addedAt:b.added_at??undefined,updatedAt:b.updated_at??undefined},sort,statistics)).map(item=><article className="published-card" key={item.module_id}><span className="pill">Reviewed contribution</span><h2><a href={'#community-module/'+item.module_id}>{item.title}</a></h2><p>{item.description}</p><ModulePopularity statistics={statistics?.find(stats=>stats.module_id===item.module_id)}/><a className="text-button" href={'#community-module/'+item.module_id}>View module →</a></article>)}</div></section>}
          </MachineLibrary> : digiDevice && digiMod ? <DigiModDetail browse={browse} onBackToResults={restoreBrowse} key={digiMod.device+'-'+digiMod.id} device={digiDevice} mod={digiMod} selected={machineSelected.includes(digiMod.id)} onToggle={() => toggleMachineModule(digiMod.id)} /> : zoomEffect ? <ZoomEffectDetail key={zoomEffect.machine + '-' + zoomEffect.id} browse={browse} onBackToResults={restoreBrowse} device={currentDevice} effect={zoomEffect} selected={machineSelected.includes(zoomEffect.id)} onToggle={() => toggleMachineModule(zoomEffect.id)} /> : digiDevice?.id === 'digitakt-ii' && machineView === 'configuration' ? null : digiDevice && machineView === 'configuration' ? <Suspense fallback={<p role="status">Loading configuration…</p>}><DigiConfiguration key={digiDevice.id} onReport={() => machineActive && setReportingConfiguration({ machine: digiDevice.id, id: machineActive.id })} device={digiDevice} configuration={machineActive} configurations={machineConfigurations} onSelect={id => { workspace.selectConfiguration(id) }} onDialog={setConfigDialog} onToggle={toggleMachineModule} onImport={item => workspace.importConfiguration(item.name,item.moduleIds,false,item.moduleVersions,digiDevice.id,undefined,undefined,undefined,item.storageLock)} onStorageLock={workspace.saveStorageLock} /></Suspense> : missingRoute?<div className="no-results"><h1>{pausedModule ? 'Module temporarily unavailable' : 'Page not found'}</h1><p>{pausedModule ? pausedModule.name + ' is temporarily unavailable.' : 'This module or page is not in the current catalog.'}</p><a className="button button-quiet" href="#library">Open module library</a></div>:unitDevice?<Suspense fallback={null}>{unitDevice === 'analog-rytm-mkii' ? <RytmUnit device={DEVICES_BY_ID[unitDevice]} access={rytmAccess} onMeter={setRytmAccess} request={widgetPreview ? null : undefined} /> : unitDevice === 'digitakt-ii' ? !betaUi ? <Dt2BetaGate open={!sessionLoading} view={dt2View!} sets={configurationsFor('digitakt-ii')} selectedId={activeFor('digitakt-ii')?.id} />
            // A phone or tablet makes no link: the page says this browser can't reach the unit.
            : (dt2Link || mobileWorkspace || touchOnly || widgetPreview) && <Dt2Hub view={dt2View!} link={dt2Link} header={exportError ? <p className="file-error" role="alert">{exportError}</p> : null} grid={(() => { const set = activeFor('digitakt-ii'); return set && <Dt2SetGrid set={set} link={dt2Link} onToggle={id => workspace.toggleModule(id, 'digitakt-ii')} /> })()} sets={configurationsFor('digitakt-ii')} selectedId={activeFor('digitakt-ii')?.id}
            onSelect={id => { workspace.selectConfiguration(id); window.location.assign('#' + DT2_SET_ROUTE) }} onSync={setId => setDt2Sync({ setId })} onInstall={() => { if (dt2Link) setDt2Install(dt2Link.getState().status === 'ready' ? 'update' : 'install') }}
            onNew={() => newConfiguration('digitakt-ii')} onSetAction={setAction} /> : <ModelCyclesUnit device={DEVICES_BY_ID['model-cycles']} access={cyclesAccess} onMeter={setCyclesAccess} request={widgetPreview ? null : undefined} />}</Suspense>:zoomHub?<Suspense fallback={null}><ZoomHub key={zoomHub.device.id} device={zoomHub.device} view={zoomHub.view} link={zoomLink} onInstall={() => setZoomInstall(true)} {...isZoomSetDevice(zoomHub.device.id) ? { sets: configurationsFor(zoomHub.device.id), selectedId: activeFor(zoomHub.device.id)?.id, onSelect: (id: string) => { workspace.selectConfiguration(id); window.location.assign(zoomHubHref(zoomHub.device.id, 'set')) }, onNew: () => newConfiguration(zoomHub.device.id), onSetAction: setAction, onToggle: (effect: string) => workspace.toggleModule(effect, zoomHub.device.id) } : {}} /></Suspense>:hubRoute?hubPage:route==='module-sets'||route.startsWith('module-set/')?(octatrackUi ? <Suspense fallback={null}><BetaModuleSets yours={{ configurations: workspace.configurations, activeId: sidebarConfiguration?.id, currentDevice: machineCanConfigure ? currentDevice.id : 'octatrack', onSelect: changeConfiguration, onCreate: newConfiguration }}/></Suspense> : <ModuleSets query={query} id={moduleRoute.startsWith('module-set/')?moduleRoute.slice(11):undefined} onUse={(name,ids)=>{workspace.importConfiguration(name,ids);openEditedSet('octatrack')}}/>):forumRoute ? <ForumPage key={route} route={route} configuration={storedActive} configurations={workspace.configurations} onCopy={config=>{const device=config.device??'octatrack';workspace.importConfiguration(config.name,config.moduleIds,config.keepStockFx2,config.moduleVersions,device,config.usbAudio);openEditedSet(device)}}/> : developerRoute ? <DeveloperPage key={route.split('/')[0]} route={route}/> : accountRoute ? betaInvitationRoute ? <BetaInvitationPage key={(session.user?.id ?? 'visitor') + ':' + moduleRoute} campaign={moduleRoute.slice(10)} /> : <AccountPage key={route.split('/').slice(0,2).join('/')} route={route}/> : route === 'privacy' ? <PrivacyPage /> : ['impressum','community-rules','modding-guidelines','report-content'].includes(route) ? <LegalPage route={route} guidelineTarget={guidelineTarget}/> : route.startsWith('submit') ? <SubmissionPage key={route} moduleId={route.split('/')[1] ?? ''} machine={new URLSearchParams(route.split('?')[1] ?? '').get('machine') ?? undefined} /> : adminRoute ? <AdminPage route={route} /> : communityModule ? <PublishedModulePage key={communityModule.module_id} module={communityModule} /> : detailModule ? <ModuleDetail browse={browse} onBackToResults={restoreBrowse} key={detailModule.id} module={detailModule} statistics={statistics?.find(item => item.module_id === detailModule.id)} selected={selectedIds.includes(detailModule.id)} addBlock={addBlockMap[detailModule.id]} onSwap={removeIds => swapModule(detailModule.id, removeIds)} usbAudio={active?.usbAudio} configurationName={active?.name} configurationId={active?.id} onConfigureUsbAudio={configureUsbAudio} onToggle={() => toggleModule(detailModule.id)} /> : null}

          </>}
          </RenderBoundary>
        </main>
        {libraryDock && <LibraryDock compared={comparedNames} onClearComparison={() => setComparison([])} onCompare={() => setCompareOpen(true)} build={dockBuild} />}
        {forumRoute&&!route.startsWith('forum/shoutbox')&&<ForumShoutbox floating/>}
        <LiveUseNotice />
        {phoneLayout ? <footer className="phone-footer">
          <p className="phone-footer-status">{machineStatusShown && <><span className={'status-dot ' + (firmwareVerified ? 'verified' : '')} /><span>{machineStatus}</span></>}<span role="status">{saveStatus}</span></p>
          {legalLinks}
        </footer> : <footer className="status-bar">
          <div className="workspace-status">
            {drawerSelection && selection}
            {machineStatusShown && <span><span className={'status-dot ' + (firmwareVerified ? 'verified' : '')} />{machineStatus}</span>}
            {compareWidgets ? <Suspense fallback={null}><WidgetLayouts simulated={widgetPreview} layout={widgets} onChange={setWidgets} drawer={drawerLayout} /></Suspense>
              : <span role="status">{saveStatus}</span>}
            {usbLink && <Suspense fallback={null}><OctatrackStatus link={usbLink} /></Suspense>}
            {machineCanConfigure && !configuration && <a href={configurationHref} aria-live="polite">{machineSelected.length} {machineSelected.length === 1 ? 'module' : 'modules'} selected <Icon name="arrow" size={12} /></a>}
          </div>
          {!drawerLayout && legalLinks}
        </footer>}
      </div>
    </div>
    </OctatrackLinkContext.Provider></BetaUi.Provider>
  )
}
