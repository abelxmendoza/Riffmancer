import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../lib/motion'
import type { LogoScene } from '../../stage/logo3d'

const colors = () => {
  const style = getComputedStyle(document.documentElement)
  return { primary: style.getPropertyValue('--color-primary').trim() || '#A3E635', secondary: style.getPropertyValue('--color-secondary').trim() || '#22C55E' }
}

/** The logo, alive. The picture shows first and stays when 3D isn't available or motion is off. */
export function Logo3D({ className = '' }: { className?: string }) {
  const box = useRef<HTMLButtonElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<LogoScene>(undefined)
  const [live, setLive] = useState(false)
  const still = useReducedMotion()

  useEffect(() => {
    if (still || typeof WebGLRenderingContext === 'undefined') return
    let gone = false
    const stops: (() => void)[] = []
    const image = new Image()
    image.src = '/riffmancer-emblem.webp'
    void Promise.all([import('../../stage/logo3d'), image.decode()]).then(([{ LogoScene }]) => {
      const holder = box.current
      if (gone || !holder || !canvas.current) return
      const made = new LogoScene(canvas.current, image, colors())
      scene.current = made
      const fit = new ResizeObserver(() => made.resize(holder.clientWidth, holder.clientHeight))
      fit.observe(holder)
      const seen = new IntersectionObserver(([entry]) => (entry.isIntersecting ? made.wake() : made.sleep()))
      seen.observe(holder)
      const theme = new MutationObserver(() => made.colors(colors()))
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme', 'class'] })
      const look = (event: PointerEvent) => {
        if (event.pointerType !== 'mouse') return
        const area = holder.getBoundingClientRect()
        const reach = (value: number) => Math.max(-1, Math.min(1, value))
        made.look(reach((event.clientX - area.left - area.width / 2) / (window.innerWidth / 2)), reach((event.clientY - area.top - area.height / 2) / (window.innerHeight / 2)))
      }
      window.addEventListener('pointermove', look, { passive: true })
      stops.push(() => fit.disconnect(), () => seen.disconnect(), () => theme.disconnect(), () => window.removeEventListener('pointermove', look), () => made.dispose())
      requestAnimationFrame(() => { if (!gone) setLive(true) })
    }).catch(() => { /* No WebGL: the picture is already there. */ })
    return () => { gone = true; stops.forEach((stop) => stop()); scene.current = undefined; setLive(false) }
  }, [still])

  return (
    <button ref={box} type="button" onClick={() => scene.current?.shatter()} disabled={!live} aria-label="The Riffmancer skull. Press to shatter it." className={`relative block aspect-square w-full cursor-pointer disabled:cursor-default ${className}`}>
      <img src="/riffmancer-emblem.webp" width={560} height={560} alt="" className={`emblem emblem-cutout absolute inset-0 h-full w-full transition-opacity duration-300 ${live ? 'opacity-0' : 'opacity-100'}`} />
      <canvas key={String(still)} ref={canvas} aria-hidden className={`logo-fade absolute inset-0 h-full w-full transition-opacity duration-300 ${live ? 'opacity-100' : 'opacity-0'}`} />
    </button>
  )
}
