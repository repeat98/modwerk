export const INDEPENDENCE_NOTICE = 'Modwerk is an independent, unofficial project. It is not affiliated with, endorsed by or supported by Elektron, Zoom or Erica Synths.'
export const FLASHING_RISKS = 'Custom firmware can make your device unusable, cause data loss, affect warranty coverage and prevent future official updates. Recovery is not guaranteed.'
export const FIRMWARE_SHARING_NOTICE = 'Do not upload, share or redistribute original or generated firmware images: they contain Elektron’s copyrighted firmware. Share configuration JSON and properly licensed module sources instead.'
// The way back before anyone installs the Modwerk base: shown in the base install guide, the FAQ and the beta invitation.
export const BASE_RECOVERY_NOTICE = 'Before you install the Modwerk base, make sure you can recover without the Octatrack’s USB. While the Octatrack still starts, a CompactFlash card reader lets you put the original OS on the card. An Octatrack that doesn’t start is recovered only over MIDI: have a MIDI interface to send Elektron’s original OS .syx to its DIN MIDI IN from the startup menu.'
// The way back on a Digitakt II that won’t start (machine.json "recovery"; a running one takes the 1.17 update, DT2_BACK_TO_STOCK): the beta invitation.
export const DT2_RECOVERY_NOTICE = 'On a Digitakt II that won’t start, the way back is Elektron’s original OS, sent over MIDI DIN from its startup menu: it can’t be recovered over USB. Before you install the Modwerk base on it, have a MIDI interface with DIN ports and the original OS 1.17 .syx at hand, and back up your projects and samples with Elektron Transfer.'
// What a beta tester needs, on either machine with a beta: the beta invitation and the join prompt.
export const BETA_NEEDS = 'You need an Octatrack (MKI or MKII) or a Digitakt II on OS 1.17, a USB cable and Chrome or Edge on a computer. To recover a Digitakt II you also need a MIDI interface with DIN ports.'
// The browsers the Octatrack's USB link works in: WebUSB, which Safari, Firefox and phones' browsers don't have.
export const USB_BROWSERS = 'Chrome, Edge or another Chromium browser on a computer'
// What the first install needs: shown in the base install guide and the welcome to modules over USB.
export const BASE_INSTALL_NEEDS = `You need an Octatrack (MKI or MKII), a USB cable, ${USB_BROWSERS}, and your original OS 1.40C file unless you are signed in with a verified account. Have a MIDI interface at hand: an Octatrack that doesn’t start is recovered only over MIDI.`
// Where everyone reports problems with the base, a sync or a module: the site's own report forms (the Your Octatrack
// page's Report a problem, a module page's report form). Beta modules and beta pages keep BETA_REPORTING_NOTICE.
export const REPORT_PROBLEMS = 'Report problems with Report a problem on the Your Octatrack page, or with the report form on the module’s page.'
// Where beta bugs go, shown wherever a tester joins or reports.
export const BETA_REPORTING_NOTICE = 'Report bugs in beta modules and beta pages only in #beta-testers on Discord, not through the report forms on this site.'
/** How to start the Octatrack without loading its modules. The only place this is said: the base install guide and the
 * Your Octatrack page show it when it is not empty; set it to '' to take it off the site. On the owner's MKII
 * (docs/OCTATRACK_MODULE_EDGE_CASES.md, case 15): FUNC pressed once the startup animation began skipped the restore on
 * the flashed beta (12 October 2026); PROJ held through a RAM boot of a development twin of the base that brings PROJ
 * showed MODULES SKIPPED (11 November 2026), and PROJ held at power-on on the earlier flashed base did not open
 * Elektron's Startup Menu. Not confirmed: PROJ held from a cold power-on on that base flashed, and anything on an MKI,
 * which has no PROJ key (FUNC is its gesture). */
export const MODULE_SKIP_HINT: string = 'If the Octatrack doesn’t start with your modules, hold PROJ while you switch it on (on an MKI: press and hold FUNC as soon as the startup animation begins): it starts without loading them, and loads them again at the next start.'
