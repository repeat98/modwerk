import './link-hero.css'

const SCREEN = ['LOADING', 'TRYING', 'KEPT']

// The Octatrack MKII front panel, traced from a photo (panel 1238 x 640 px, top-left at 22, 322) and scaled into the hero.
const OT = { x: 316, y: 40, scale: 306 / 1238 }
const at = (x: number, y: number) => [OT.x + (x - 22) * OT.scale, OT.y + (y - 322) * OT.scale]
function Key({ x, y, w = 38, h = 38, className = 'link-hero-key', delay }: { x: number; y: number; w?: number; h?: number; className?: string; delay?: number }) {
  const [cx, cy] = at(x, y)
  return <rect className={className} style={delay === undefined ? undefined : { animationDelay: delay + 's' }} x={cx - w * OT.scale / 2} y={cy - h * OT.scale / 2} width={w * OT.scale} height={h * OT.scale} rx="1.5" />
}
function Knob({ x, y, r = 25 }: { x: number; y: number; r?: number }) {
  const [cx, cy] = at(x, y)
  return <g className="link-hero-knob"><circle cx={cx} cy={cy} r={r * OT.scale} /><path d={`M${cx} ${cy - r * OT.scale}v${r * OT.scale * .55}`} /></g>
}
const KEYS: [number, number, number?, number?][] = [
  [77, 519], [193, 497], [251, 497], [309, 497], [75, 592], [134, 592], [192, 592], [251, 592], [309, 592], [193, 687, 60], [88, 775, 60], [193, 775, 60],
  [285, 716], [285, 775], [401, 716], [343, 775], [401, 775], [459, 775], ...[439, 497, 556, 614].flatMap(y => [[423, y], [792, y]] as [number, number][]),
  ...[491, 549, 607, 666, 724].map(x => [x, 670, 40] as [number, number, number]), [909, 576, 40], [1197, 870, 60, 40],
]
/** Each library card's cover as a tiny sleeve: pale paper with one cut-paper shape, drawn in a 40 x 30 box. */
const COVERS = [
  <circle cx="20" cy="15" r="8" />,
  <path d="M4 21C9 21 9 7 14 7S19 21 24 21 29 9 33 9 36 15 36 15V26H4Z" />,
  <><rect x="9" y="9" width="5" height="14" rx="2.5" /><rect x="17.5" y="5" width="5" height="18" rx="2.5" /><rect x="26" y="12" width="5" height="11" rx="2.5" /></>,
  <><circle cx="15" cy="16" r="7" /><circle cx="27" cy="13" r="4" /></>,
  <path d="M6 24L32 7V24Z" />,
  <><rect x="6" y="9" width="26" height="5" rx="2.5" /><rect x="6" y="17" width="17" height="5" rx="2.5" /></>,
]

// The Digitakt II's front panel, traced from its photo (public/machines/digitakt-ii.webp: panel 861 x 714 px, top-left
// at 5, 3), as tall as the Octatrack's drawing and centred on it; its USB socket sits under the cable's end.
const DT = { x: 373, y: 40, scale: 160 / 714 }
const dt = (x: number, y: number) => [DT.x + (x - 5) * DT.scale, DT.y + (y - 3) * DT.scale]
function DtKey({ x, y, w = 44, h = 44, className = 'link-hero-key', delay }: { x: number; y: number; w?: number; h?: number; className?: string; delay?: number }) {
  const [cx, cy] = dt(x, y)
  return <rect className={className} style={delay === undefined ? undefined : { animationDelay: delay + 's' }} x={cx - w * DT.scale / 2} y={cy - h * DT.scale / 2} width={w * DT.scale} height={h * DT.scale} rx="1.5" />
}
function DtKnob({ x, y, r = 27 }: { x: number; y: number; r?: number }) {
  const [cx, cy] = dt(x, y)
  return <g className="link-hero-knob"><circle cx={cx} cy={cy} r={r * DT.scale} /><path d={`M${cx} ${cy - r * DT.scale}v${r * DT.scale * .55}`} /></g>
}
/** TRIG to MOD, Perform to Tap Tempo, KB Setup, YES, NO and the arrows, PAGE, then TRK, PTN and SONG. */
const DT_KEYS: [number, number, number?, number?][] = [
  ...[478, 542, 606, 670, 738, 802].map(x => [x, 330] as [number, number]), ...[178, 242, 307, 373].map(x => [x, 373] as [number, number]),
  [82, 437], [478, 405], [478, 470], [542, 470], [606, 405], [606, 470], [670, 470], [790, 470, 70], [82, 510, 66], [82, 578, 66], [82, 647, 66],
]
function Dt2Panel() {
  const [sx, sy] = dt(150, 118), screenW = 255 * DT.scale, screenH = 138 * DT.scale
  return <>
    <rect className="link-hero-body" x={DT.x} y={DT.y} width={861 * DT.scale} height={714 * DT.scale} rx="6" />
    <rect className="link-hero-screen" x={sx} y={sy} width={screenW} height={screenH} rx="2" />
    <text className="link-hero-name" x={sx + screenW / 2} y={sy + 9} textAnchor="middle">CHORD ARP</text>
    {SCREEN.map((word, i) => <text key={word} className={'link-hero-word' + (i ? '' : ' is-first')} style={{ animationDelay: -2 * ((3 - i) % 3) + 's' }} x={sx + screenW / 2} y={sy + 24} textAnchor="middle">{word}</text>)}
    <DtKnob x={70} y={137} r={30} /><DtKnob x={68} y={240} r={30} />
    {[135, 240].flatMap(y => [480, 587, 694, 800].map(x => <DtKnob key={x + '-' + y} x={x} y={y} />))}
    {DT_KEYS.map(([x, y, w, h], i) => <DtKey key={i} x={x} y={y} w={w} h={h} />)}
    <DtKey x={82} y={372} w={70} h={42} className="link-hero-key is-raised" />
    {[190, 276, 362].map(x => <DtKey key={x} x={x} y={437} w={66} className="link-hero-key is-raised" />)}
    {[396, 420].flatMap(y => [752, 776, 800, 824].map(x => { const [cx, cy] = dt(x, y); return <circle key={x + '-' + y} className="link-hero-dot" cx={cx} cy={cy} r="1.2" /> }))}
    {Array.from({ length: 16 }, (_, i) => <DtKey key={'trig' + i} x={190 + (i % 8) * 85.7} y={i < 8 ? 556 : 645} w={70} h={70} className={'link-hero-key link-hero-trig' + (i % 4 ? '' : ' is-beat')} delay={i * 0.15} />)}
  </>
}
const CABLE = { octatrack: 512, 'digitakt-ii': Math.round(dt(615, 3)[0]) }

/** This page (the module library, one sleeve on its way) and an Octatrack MKII (or, `machine`, a Digitakt II) on a USB cable, in the device drawings'
 * graphite and cream, the logo's red marking what moves, under a corner label: BETA for the beta's own prompts, USB for
 * the base install guide. */
export function LinkHero({ label = 'BETA', machine = 'octatrack' }: { label?: string; machine?: 'octatrack' | 'digitakt-ii' }) {
  const [sx, sy] = at(473, 425), screenW = 269 * OT.scale, screenH = 205 * OT.scale, [fx, fy] = at(940, 745)
  const usb = CABLE[machine], cable = `M236 182C292 182 282 18 384 18H${usb - 12}Q${usb} 18 ${usb} 32V40`
  return <div className="module-preview link-hero" aria-hidden="true">
    <div className="preview-label"><span>{label}</span><span className="preview-led" /></div>
    <svg viewBox="0 0 640 220" className="link-hero-art" fill="none">
      {/* This page: sidebar, search, a grid of module sleeves; the outlined one is being sent. */}
      <rect className="link-hero-body" x="24" y="44" width="200" height="128" rx="7" />
      <path className="link-hero-body" d="M12 180H236L224 190H24Z" />
      <rect className="link-hero-bar" x="96" y="52" width="64" height="6" rx="3" />
      {[64, 72, 80, 88, 96].map((y, row) => <rect key={y} className={row ? 'link-hero-bar' : 'link-hero-bar is-selected'} x="34" y={y} width={row ? 22 : 26} height="3" rx="1.5" />)}
      {[0, 1].flatMap(row => [0, 1, 2].map(col => {
        const x = 74 + col * 48, y = 66 + row * 52, i = row * 3 + col, sent = i === 1
        return <g key={i}>
          <rect className="link-hero-sleeve" x={x + 2} y={y} width="40" height="30" rx="2" />
          <g className={sent ? 'link-hero-spot' : 'link-hero-ink'} transform={`translate(${x + 2} ${y})`}>{COVERS[i]}</g>
          <rect className="link-hero-bar" x={x + 2} y={y + 35} width="20" height="3" rx="1.5" />
          {sent && <rect className="link-hero-pick" x={x - 1} y={y - 3} width="46" height="45" rx="4" />}
        </g>
      }))}
      {/* The cable reaches the USB socket on the unit's top edge. */}
      <path className="link-hero-cable" d={cable} />
      <path className="link-hero-flow" d={cable} />
      {machine === 'digitakt-ii' ? <Dt2Panel /> : <>
      <rect className="link-hero-body" x={OT.x} y={OT.y} width={1238 * OT.scale} height={640 * OT.scale} rx="6" />
      <rect className="link-hero-screen" x={sx} y={sy} width={screenW} height={screenH} rx="2" />
      <text className="link-hero-name" x={sx + screenW / 2} y={sy + 14} textAnchor="middle">PREVIEW VOL</text>
      {SCREEN.map((word, i) => <text key={word} className={'link-hero-word' + (i ? '' : ' is-first')} style={{ animationDelay: -2 * ((3 - i) % 3) + 's' }} x={sx + screenW / 2} y={sy + screenH / 2 + 8} textAnchor="middle">{word}</text>)}
      <Knob x={102} y={437} r={22} />
      {[180, 209, 238, 267, 296, 325].map(x => { const [cx, cy] = at(x, 458); return <circle key={x} className="link-hero-dot" cx={cx} cy={cy} r="1" /> })}
      {KEYS.map(([x, y, w, h], i) => <Key key={i} x={x} y={y} w={w} h={h} />)}
      <Key x={88} y={687} w={62} h={36} className="link-hero-key is-raised" />
      {[573, 642, 711].map(x => <Key key={x} x={x} y={775} w={60} className="link-hero-key is-raised" />)}
      {[[910, 477], [1007, 477], [1106, 477], [1205, 477], [1007, 576], [1106, 576], [1205, 576]].map(([x, y]) => <Knob key={x + '-' + y} x={x} y={y} />)}
      <path className="link-hero-cable" d={`M${fx} ${fy}H${at(1120, 745)[0]}`} /><Key x={940} y={745} w={14} h={44} className="link-hero-key is-raised" />
      <Key x={846} y={746} w={60} h={60} /><Key x={1196} y={746} w={60} h={60} />
      {[1165, 1185, 1205, 1226].map(x => { const [cx, cy] = at(x, 828); return <circle key={x} className="link-hero-dot" cx={cx} cy={cy} r="1.2" /> })}
      {Array.from({ length: 16 }, (_, i) => <Key key={'trig' + i} x={89 + i * 69.2} y={870} w={58} h={58} className={'link-hero-key link-hero-trig' + (i % 4 ? '' : ' is-beat')} delay={i * 0.15} />)}
      </>}
      <text className="link-hero-caption" x="124" y="208" textAnchor="middle">THIS PAGE</text><text className="link-hero-caption" x={OT.x + 153} y="212" textAnchor="middle">{machine === 'digitakt-ii' ? 'DIGITAKT II' : 'OCTATRACK MKII'}</text>
    </svg>
  </div>
}
