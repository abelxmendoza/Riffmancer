import { useEffect, useRef, useState } from 'react'
import { subscribeStage, type StageEvent } from '../../stage/bus'
import type { BandScene, StageColors } from '../../stage/scene'
import { DRUM_PIECE } from '../../stage/layout'

const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

function themeColors(): StageColors {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return {
    primary: read('--color-primary', '#A3E635'),
    secondary: read('--color-secondary', '#22C55E'),
    foreground: read('--color-foreground', '#E5F7E7'),
    surface: read('--color-surface', '#14201B'),
  }
}

type Mode = 'loading' | '3d' | 'flat'

const startsOpen = (key: string, byDefault: boolean) => {
  try {
    const saved = window.localStorage.getItem(key)
    return saved === null ? byDefault : saved !== 'no'
  } catch { return byDefault }
}

type Route = 'guitar' | 'keys'

/** The band view with a show/hide switch that is remembered on this browser. */
export function BandStagePanel({ storageKey = 'riffmancer.stage.open', defaultOpen = true, ...props }: { guitarStrings?: number[]; title?: string; chordsOn?: Route; leadOn?: Route; storageKey?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(() => startsOpen(storageKey, defaultOpen))
  const toggle = () => setOpen((current) => {
    try { window.localStorage.setItem(storageKey, current ? 'no' : 'yes') } catch { /* private mode */ }
    return !current
  })
  if (!open) {
    return (
      <button type="button" onClick={toggle} className="self-start rounded-full border border-foreground/15 px-4 py-2 text-xs font-black text-foreground/60 hover:border-primary hover:text-foreground">
        🥁 Show the band
      </button>
    )
  }
  return <BandStage {...props} onHide={toggle} />
}

/**
 * The band in 3D: drums, a bass, a guitar and keys that move with every note the song plays
 * (and every note you play). Falls back to simple lights when WebGL isn't available.
 */
export function BandStage({ guitarStrings, chordsOn, leadOn, title = 'The band', onHide }: { guitarStrings?: number[]; chordsOn?: Route; leadOn?: Route; title?: string; onHide?: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<BandScene | undefined>(undefined)
  const [mode, setMode] = useState<Mode>('loading')
  const [still, setStill] = useState(reducedMotion)

  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!query) return
    const change = () => setStill(query.matches)
    query.addEventListener?.('change', change)
    return () => query.removeEventListener?.('change', change)
  }, [])

  useEffect(() => {
    let cancelled = false
    let unsubscribe = () => {}
    let resize: ResizeObserver | undefined
    let visible: IntersectionObserver | undefined
    const themeTimer = window.setInterval(() => sceneRef.current?.setOptions({ colors: themeColors() }), 3000)
    void import('../../stage/scene')
      .then(({ BandScene }) => {
        if (cancelled || !canvasRef.current || !boxRef.current) return
        const scene = new BandScene(canvasRef.current, { motion: !reducedMotion(), colors: themeColors(), guitarStrings, chordsOn, leadOn })
        sceneRef.current = scene
        setMode('3d')
        const box = boxRef.current
        const fit = () => scene.resize(box.clientWidth, box.clientHeight)
        fit()
        resize = new ResizeObserver(fit)
        resize.observe(box)
        let onScreen = true
        visible = new IntersectionObserver(([entry]) => {
          onScreen = entry.isIntersecting
          if (onScreen) scene.wake()
          else scene.sleep()
        })
        visible.observe(box)
        unsubscribe = subscribeStage((event) => { if (onScreen && !document.hidden) scene.handle(event) })
      })
      .catch(() => { if (!cancelled) setMode('flat') })
    return () => {
      cancelled = true
      window.clearInterval(themeTimer)
      unsubscribe()
      resize?.disconnect()
      visible?.disconnect()
      sceneRef.current?.dispose()
      sceneRef.current = undefined
    }
    // The scene is built once; tuning and motion changes go through setOptions below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => { sceneRef.current?.setOptions({ motion: !still }) }, [still])
  useEffect(() => { sceneRef.current?.setOptions({ chordsOn, leadOn }) }, [chordsOn, leadOn])
  const tuning = guitarStrings?.join(',')
  useEffect(() => { if (guitarStrings) sceneRef.current?.setOptions({ guitarStrings }) }, [tuning]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section aria-label={title} className="overflow-hidden rounded-3xl border border-foreground/10 bg-surface" data-testid="band-stage">
      <div className="flex items-center justify-between px-4 pt-3">
        <h2 className="text-xs font-black uppercase tracking-wider text-foreground/55">{title}</h2>
        <span className="flex items-center gap-3 text-[11px] text-foreground/40">
          {mode === 'flat' ? 'Simple view (no 3D here)' : still ? 'Reduced motion: lights only' : 'Moves with every note'}
          {onHide && <button type="button" onClick={onHide} className="rounded-full border border-foreground/15 px-2.5 py-0.5 font-bold text-foreground/60 hover:text-foreground">Hide</button>}
        </span>
      </div>
      <div ref={boxRef} className="relative h-56 w-full sm:h-72">
        {mode === 'flat' ? <FlatStage /> : <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true" />}
        {mode === 'loading' && <p className="absolute inset-0 grid place-items-center text-xs text-foreground/40">Setting up the stage…</p>}
      </div>
    </section>
  )
}

const FLAT_PARTS = ['Drums', 'Bass', 'Guitar', 'Keys'] as const
type FlatPart = (typeof FLAT_PARTS)[number]

function partOf(event: StageEvent): FlatPart | undefined {
  if (event.kind === 'stop') return undefined
  if (event.kind === 'hit') return DRUM_PIECE[event.voice] ? 'Drums' : undefined
  if (event.kind === 'off') return undefined
  return event.part === 'bass' ? 'Bass' : event.part === 'chords' ? 'Guitar' : 'Keys'
}

/** Without WebGL: four lights that flash when each part plays. */
function FlatStage() {
  const [lit, setLit] = useState<Record<FlatPart, number>>({ Drums: 0, Bass: 0, Guitar: 0, Keys: 0 })
  useEffect(() => subscribeStage((event) => {
    const part = partOf(event)
    if (part) setLit((current) => ({ ...current, [part]: Date.now() }))
  }), [])
  const [, setNow] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 120)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div className="grid h-full grid-cols-4 gap-3 p-4">
      {FLAT_PARTS.map((part) => {
        const on = Date.now() - lit[part] < 160
        return (
          <div key={part} className={`grid place-items-center rounded-2xl border text-sm font-black transition-colors ${on ? 'border-primary bg-primary/25 text-foreground' : 'border-foreground/10 text-foreground/45'}`}>
            {part}
          </div>
        )
      })}
    </div>
  )
}
