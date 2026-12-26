import { useEffect, useRef } from 'react'
import { useReducedMotion } from '../../lib/motion'
import { feelAt, type Feel } from '../../rehearse/feel'
import type { RoadPlan } from '../../stage/road/layout'
import type { RoadScene } from '../../stage/road/road'

const LOOK = { background: '#080E0D', primary: '#A3E635', secondary: '#22C55E', foreground: '#E5F7E7' }
const colors = () => {
  const style = getComputedStyle(document.documentElement)
  const color = (name: keyof typeof LOOK) => style.getPropertyValue(`--color-${name}`).trim() || LOOK[name]
  return { background: color('background'), primary: color('primary'), secondary: color('secondary'), foreground: color('foreground') }
}

interface RoadProps {
  plan: RoadPlan
  beats: number[]
  downbeat: number
  feel?: Feel
  playing: boolean
  selected?: number
  label: string
  getPosition: () => number
  onPick?: (index: number | undefined) => void
  /** This computer can't draw it. */
  onFail: () => void
}

/** The part as a road you play down. See stage/road for how it's drawn. */
export function Road(props: RoadProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<RoadScene>(undefined)
  const live = useRef(props)
  live.current = props
  const still = useReducedMotion()

  useEffect(() => {
    let gone = false
    const stops: (() => void)[] = []
    void import('../../stage/road/road').then(({ RoadScene: Made }) => {
      const sheet = canvas.current
      if (gone || !sheet) return
      const made = new Made(sheet, colors(), still)
      scene.current = made
      const { plan, beats, downbeat } = live.current
      made.load(plan, beats, downbeat)
      const holder = sheet.parentElement!
      const fit = new ResizeObserver(() => made.resize(holder.clientWidth, holder.clientHeight))
      fit.observe(holder)
      const theme = new MutationObserver(() => made.colors(colors()))
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme', 'class'] })
      const image = new Image()
      image.src = '/riffmancer-emblem.webp'
      void image.decode().then(() => { if (!gone) made.addSkull(image) }).catch(() => undefined)
      let frame = 0, last = performance.now(), smooth = 0
      const draw = (now: number) => {
        frame = requestAnimationFrame(draw)
        const { getPosition, feel, playing, selected } = live.current
        const passed = Math.min(1, (now - last) / 1000)
        last = now
        // The player's clock moves in small jumps. Between them time is carried on, and a real jump is followed at once.
        const real = getPosition()
        smooth = playing && Math.abs(real - smooth - passed) < 0.12 ? smooth + passed + (real - smooth - passed) * 0.08 : real
        const on = (values?: Float32Array) => (playing ? feelAt(values, smooth) : 0)
        made.draw(smooth, { singer: on(feel?.singer), kick: on(feel?.kick), bass: on(feel?.bass), band: on(feel?.band) }, selected, passed)
      }
      frame = requestAnimationFrame(draw)
      const lost = (event: Event) => { event.preventDefault(); live.current.onFail() }
      sheet.addEventListener('webglcontextlost', lost)
      stops.push(() => cancelAnimationFrame(frame), () => fit.disconnect(), () => theme.disconnect(), () => sheet.removeEventListener('webglcontextlost', lost), () => made.dispose())
    }).catch(() => { if (!gone) live.current.onFail() })
    return () => { gone = true; stops.forEach((stop) => stop()); scene.current = undefined }
  }, [still])

  useEffect(() => { scene.current?.load(props.plan, props.beats, props.downbeat) }, [props.plan, props.beats, props.downbeat])

  return (
    <canvas key={String(still)} ref={canvas} role="img" aria-label={`${props.label}, coming toward you down a road`} className={`absolute inset-0 h-full w-full ${props.onPick ? 'cursor-pointer' : ''}`}
      onClick={(event) => { if (!props.onPick) return; const box = event.currentTarget.getBoundingClientRect(); props.onPick(scene.current?.pick(event.clientX - box.left, event.clientY - box.top)) }} />
  )
}
