import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../lib/motion'
import type { DeckColors, HandDeck } from '../../stage/handDeck'

const themeColors = (): DeckColors => {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string, or: string) => style.getPropertyValue(`--color-${name}`).trim() || or
  return { background: read('background', '#080E0D'), surface: read('surface', '#14201B'), primary: read('primary', '#A3E635'), secondary: read('secondary', '#22C55E'), foreground: read('foreground', '#E5F7E7') }
}

type Point = readonly [number, number]
const Bone = ({ points, width = 13 }: { points: Point[]; width?: number }) => (
  <g>
    <polyline points={points.map((point) => point.join(',')).join(' ')} fill="none" stroke="var(--art-bone)" strokeWidth={width * 0.68} strokeLinejoin="round" strokeLinecap="round" />
    {points.map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r={width * 0.56} fill="var(--art-bone)" />)}
  </g>
)

/** A skeleton hand pointing down, fingertip at 0,0. */
function PointingHand() {
  return (
    <g>
      <Bone width={17} points={[[52, -132], [92, -250]]} /><Bone width={14} points={[[70, -128], [116, -250]]} />
      <Bone points={[[0, -6], [4, -34], [14, -66], [48, -122]]} />
      <Bone points={[[38, -56], [42, -40], [56, -70], [58, -122]]} />
      <Bone points={[[58, -62], [62, -46], [74, -76], [66, -122]]} />
      <Bone points={[[77, -68], [81, -54], [90, -82], [74, -122]]} />
      <Bone points={[[16, -38], [-8, -58], [6, -92], [44, -124]]} />
    </g>
  )
}

/** The flat version of the scene: shown while the 3D loads, and wherever it can't. */
function FlatDeck() {
  return (
    <svg viewBox="0 0 600 400" className="art absolute inset-0" aria-hidden="true">
      <path d="M70 210h460l54 142a16 16 0 0 1-15 20H31a16 16 0 0 1-15-20Z" fill="var(--color-surface)" stroke="var(--art-one)" strokeWidth="4" />
      <path d="M100 226h270l6 46H84Z" fill="var(--art-dark)" stroke="var(--art-two)" strokeWidth="3" />
      <path d="M116 249h190" stroke="var(--art-one)" strokeWidth="8" strokeLinecap="round" />
      <ellipse cx="462" cy="250" rx="46" ry="24" fill="#EF4444" /><ellipse cx="462" cy="250" rx="60" ry="33" fill="none" stroke="#EF4444" strokeWidth="4" opacity=".6" />
      {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={62 + i * 98} y="298" width="80" height="46" rx="10" fill={i === 2 ? 'var(--art-one)' : 'var(--art-two)'} opacity={i === 2 ? 1 : 0.55} />)}
      <g transform="translate(300 306)"><PointingHand /></g>
    </svg>
  )
}

/** The 3D hand on the deck. A picture for screen readers: every word of it is said in the section too. */
export function AiHandScene({ className = '' }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<HandDeck>(undefined)
  const [near, setNear] = useState(false)
  const [live, setLive] = useState(false)
  const [over, setOver] = useState(false)
  const still = useReducedMotion()

  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === 'undefined') return
    const seen = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setNear(true); seen.disconnect() } }, { rootMargin: '400px' })
    seen.observe(box.current)
    return () => seen.disconnect()
  }, [])

  useEffect(() => {
    if (!near || typeof WebGLRenderingContext === 'undefined') return
    let gone = false
    const stops: (() => void)[] = []
    void import('../../stage/handDeck').then(({ HandDeck }) => {
      const holder = box.current
      if (gone || !holder || !canvas.current) return
      const made = new HandDeck(canvas.current, themeColors())
      scene.current = made
      const fit = new ResizeObserver(() => made.resize(holder.clientWidth, holder.clientHeight))
      fit.observe(holder)
      made.resize(holder.clientWidth, holder.clientHeight)
      const theme = new MutationObserver(() => { made.colors(themeColors()); if (still) made.still() })
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme', 'class'] })
      stops.push(() => fit.disconnect(), () => theme.disconnect(), () => made.dispose())
      if (still) made.still()
      else {
        const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? made.wake() : made.sleep()))
        seen.observe(holder)
        stops.push(() => seen.disconnect())
      }
      setLive(true)
    }).catch(() => { /* No WebGL: the drawing is already there. */ })
    return () => { gone = true; stops.forEach((stop) => stop()); scene.current = undefined; setLive(false) }
  }, [near, still])

  const spot = (event: React.MouseEvent) => {
    const area = event.currentTarget.getBoundingClientRect()
    return [((event.clientX - area.left) / area.width) * 2 - 1, 1 - ((event.clientY - area.top) / area.height) * 2] as const
  }
  return (
    <div ref={box} role="img" aria-label="A skeleton hand presses glowing buttons on a control deck: write, Suno, set up, takes and finish. It leaves the red Record button for you." className={`relative ${className}`}>
      {!live && <FlatDeck />}
      <canvas key={String(still)} ref={canvas} aria-hidden="true" className={`absolute inset-0 h-full w-full ${live ? '' : 'opacity-0'} ${over ? 'cursor-pointer' : ''}`}
        onPointerMove={(event) => { if (event.pointerType !== 'mouse' || still) return; const [x, y] = spot(event); scene.current?.look(x, -y); setOver(scene.current?.keyAt(x, y) !== undefined) }}
        onPointerLeave={() => { scene.current?.look(0, 0); setOver(false) }}
        onClick={(event) => { if (still) return; const key = scene.current?.keyAt(...spot(event)); if (key !== undefined) scene.current?.press(key) }} />
    </div>
  )
}

const Window = () => (
  <g>
    <rect x="20" y="24" width="280" height="176" rx="14" fill="var(--art-dark)" stroke="var(--art-two)" strokeWidth="4" />
    <path d="M20 56h280" stroke="var(--art-two)" strokeWidth="4" />
    {[42, 60, 78].map((x) => <circle key={x} cx={x} cy="40" r="5" fill="var(--art-one)" />)}
  </g>
)

/** How each kind of AI works with the app, drawn. */
export function AiWayArt({ way }: { way: string }) {
  if (way === 'chatgpt') return (
    // The page hands over its own controls.
    <svg viewBox="0 0 360 240" className="art art-ai" aria-hidden="true">
      <Window />
      {[0, 1, 2].map((i) => (
        <g key={i} className="art-offer" style={{ animationDelay: `${i * 0.35}s` }}>
          <rect x={48 + i * 78} y="84" width="62" height="92" rx="12" fill="var(--color-surface)" stroke="var(--art-one)" strokeWidth="4" />
          <circle cx={79 + i * 78} cy="118" r="17" fill="var(--art-two)" /><path d={`M${79 + i * 78} 118l${[-8, 9, 0][i]}-${[10, 9, 14][i]}`} stroke="var(--art-dark)" strokeWidth="5" strokeLinecap="round" />
          <path d={`M${62 + i * 78} 156h34`} stroke="var(--art-one)" strokeWidth="6" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  )
  if (way === 'muse') return (
    // Its computer is in the cloud; a song comes down to yours.
    <svg viewBox="0 0 360 240" className="art art-ai" aria-hidden="true">
      <path d="M96 112a38 38 0 0 1 4-76 52 52 0 0 1 98-12 42 42 0 0 1 56 44 23 23 0 0 1 0 44Z" fill="var(--art-dark)" stroke="var(--art-two)" strokeWidth="4" strokeLinejoin="round" />
      <path d="m140 62 14 12-14 12m24 0h24" fill="none" stroke="var(--art-one)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <g className="art-deliver">
        <rect x="150" y="104" width="62" height="42" rx="6" fill="var(--art-one)" /><path d="m152 108 29 22 29-22" fill="none" stroke="var(--art-dark)" strokeWidth="4" />
      </g>
      <rect x="106" y="162" width="150" height="54" rx="8" fill="var(--art-dark)" stroke="var(--art-one)" strokeWidth="4" />
      <path d="M84 226h194" stroke="var(--art-one)" strokeWidth="10" strokeLinecap="round" />
      <path className="art-land" d="M172 202v-24l20-5v23" fill="none" stroke="var(--art-one)" strokeWidth="4" /><circle cx="167" cy="202" r="6" fill="var(--art-one)" /><circle cx="187" cy="197" r="6" fill="var(--art-one)" />
    </svg>
  )
  if (way === 'code') return (
    // One line plugs it in.
    <svg viewBox="0 0 360 240" className="art art-ai" aria-hidden="true">
      <Window />
      <path d="m46 86 18 15-18 15" fill="none" stroke="var(--art-one)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path className="art-type" pathLength="1" d="M82 102h150" stroke="var(--art-bone)" strokeWidth="8" strokeLinecap="round" />
      <path d="M46 146h120M46 172h76" stroke="var(--art-two)" strokeWidth="7" strokeLinecap="round" opacity=".6" />
      <g className="art-plug">
        <path d="M348 236c0-46-30-54-62-54" fill="none" stroke="var(--art-one)" strokeWidth="9" />
        <rect x="236" y="160" width="52" height="44" rx="10" fill="var(--art-one)" /><path d="M236 172h-20m20 20h-20" stroke="var(--art-bone)" strokeWidth="7" strokeLinecap="round" />
      </g>
    </svg>
  )
  return (
    // It clicks through your own browser.
    <svg viewBox="0 0 360 240" className="art art-ai" aria-hidden="true">
      <Window />
      <rect x="46" y="80" width="130" height="12" rx="6" fill="var(--art-two)" opacity=".7" /><rect x="46" y="104" width="92" height="12" rx="6" fill="var(--art-two)" opacity=".5" />
      <rect className="art-pressed" x="46" y="140" width="150" height="38" rx="19" fill="var(--art-one)" />
      <g transform="translate(150 158)"><g className="art-poke"><PointingHand /></g></g>
    </svg>
  )
}
