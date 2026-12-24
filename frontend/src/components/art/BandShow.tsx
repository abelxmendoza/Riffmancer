import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../lib/motion'
import { publishStage } from '../../stage/bus'

const BandStage = lazy(() => import('../stage/BandStage').then((module) => ({ default: module.BandStage })))

const BASS = [40, 40, 43, 40, 45, 45, 43, 38]
const CHORDS = [[52, 55, 59], [48, 52, 55], [55, 59, 62], [50, 54, 57]]
const EIGHTH = 0.2

/** One eighth of a silent little loop. Only the picture: nothing makes a sound. */
export function showStep(step: number) {
  const beat = step % 8, chord = CHORDS[Math.floor(step / 8) % CHORDS.length]
  publishStage({ kind: 'hit', voice: step % 32 === 0 ? 'crash' : 'closedHat', velocity: 0.7 })
  if (beat === 0 || beat === 3 || beat === 4) publishStage({ kind: 'hit', voice: 'kick', velocity: 0.9 })
  if (beat === 2 || beat === 6) publishStage({ kind: 'hit', voice: 'snare', velocity: 0.9 })
  if (step % 32 > 28) publishStage({ kind: 'hit', voice: step % 2 ? 'tomHigh' : 'tomLow', velocity: 0.8 })
  publishStage({ kind: 'on', part: 'bass', notes: [BASS[beat]], velocity: 0.8, seconds: EIGHTH * 0.9 })
  if (beat === 0 || beat === 5) publishStage({ kind: 'on', part: 'chords', notes: chord, velocity: 0.8, seconds: EIGHTH * 2 })
  if (step % 3 !== 1) publishStage({ kind: 'on', part: 'lead', notes: [chord[step % 3] + 24], velocity: 0.7, seconds: EIGHTH })
}

/** The app's own 3D band playing a silent loop, loaded when you scroll near it. */
export function BandShow() {
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const still = useReducedMotion()
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === 'undefined') return
    let timer = 0, step = 0
    const stop = () => { window.clearInterval(timer); timer = 0 }
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNear(true)
      stop()
      if (entry.isIntersecting && !still) timer = window.setInterval(() => { if (!document.hidden) showStep(step++) }, EIGHTH * 1000)
    }, { rootMargin: '150px' })
    seen.observe(box.current)
    return () => { stop(); seen.disconnect(); publishStage({ kind: 'stop' }) }
  }, [still])
  return <div ref={box} className="min-h-72 sm:min-h-80">{near && <Suspense fallback={null}><BandStage title="Your band" /></Suspense>}</div>
}
