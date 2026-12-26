import { useEffect, useRef } from 'react'
import { NOTE_NAMES } from '../../beatmaker/theory'
import { DRUMS, type DrumHit } from '../../rehearse/drums'
import { chordName, type ChordSpan } from '../../rehearse/chords'
import { noteName } from '../../rehearse/paper'
import type { FretNote, TimedNote } from '../../rehearse/parts'
import type { Tuning } from '../../riff/tab'

interface PartHighwayProps {
  /** Notes on strings (tab), notes by pitch, or drum hits: whichever the part has. */
  frets?: FretNote[]
  tuning?: Tuning
  notes?: TimedNote[]
  hits?: DrumHit[]
  /** What the whole band is playing, named above the lane. */
  chords?: ChordSpan[]
  beats: number[]
  downbeat: number
  loop?: { start: number; end: number }
  selected?: number
  getPosition: () => number
  /** Tapping a note picks it, by its index. */
  onPick?: (index: number | undefined) => void
}

const LABELS = 58

/** The part scrolling to a line: play each note as it gets there. */
export function PartHighway(props: PartHighwayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const live = useRef(props)
  live.current = props
  const targets = useRef<{ index: number; left: number; right: number; top: number; bottom: number }[]>([])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const style = getComputedStyle(canvas)
    const color = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
    let theme = { ink: '#fff', hot: '#A3E635', paper: '#111' }
    let frame = 0
    let count = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      if (count++ % 60 === 0) theme = { ink: color('--color-foreground', '#fff'), hot: color('--color-primary', '#A3E635'), paper: color('--color-background', '#111') }
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const { frets, tuning, notes, hits, chords, beats, downbeat, loop, selected, getPosition } = live.current
      const ratio = window.devicePixelRatio || 1
      const width = canvas.clientWidth, height = canvas.clientHeight
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio) }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const at = getPosition()
      const line = Math.min(width * 0.24, 230)
      const speed = (width - line) / (width < 600 ? 1.5 : 3.4)
      const x = (time: number) => line + (time - at) * speed
      const top = chords?.length ? 58 : 34, bottom = height - 14

      // Bars and beats
      ctx.textBaseline = 'middle'
      beats.forEach((time, index) => {
        const left = x(time)
        if (left < LABELS || left > width) return
        const one = (((index - downbeat) % 4) + 4) % 4 === 0
        ctx.globalAlpha = one ? 0.4 : 0.12
        ctx.fillStyle = theme.ink
        ctx.fillRect(left, top - 10, one ? 2 : 1, bottom - top + 20)
        if (one) { ctx.globalAlpha = 0.55; ctx.font = '600 13px Inter, system-ui, sans-serif'; ctx.fillText(String(Math.floor((index - downbeat) / 4) + 1 + (downbeat ? 1 : 0)), left + 6, 12) }
      })
      // A chord's name waits at the left edge while the chord lasts, and makes way for the next one.
      chords?.forEach((chord, index) => {
        const name = chordName(chord), next = chords[index + 1]
        ctx.font = '800 19px Inter, system-ui, sans-serif'
        const room = ctx.measureText(name).width + 10
        const left = Math.min(Math.max(LABELS + 6, x(chord.start) + 6), x(next?.start ?? chord.end) - room)
        if (left < LABELS - room || left > width) return
        const now = at >= chord.start && at < chord.end
        ctx.globalAlpha = left < LABELS ? Math.max(0, 1 - (LABELS - left) / room) : now ? 1 : 0.8
        ctx.fillStyle = now ? theme.hot : theme.ink
        ctx.fillText(name, left, 35)
      })
      if (loop) { ctx.globalAlpha = 0.1; ctx.fillStyle = theme.hot; ctx.fillRect(Math.max(LABELS, x(loop.start)), top - 10, Math.max(0, x(loop.end) - Math.max(LABELS, x(loop.start))), bottom - top + 20) }

      targets.current = []
      const pitches = (notes ?? []).map((note) => note.midi)
      const low = Math.min(...pitches, 127), high = Math.max(...pitches, low + 11)
      const rows = frets && tuning ? tuning.strings.length : hits ? DRUMS.length : high - low + 1
      const gap = (bottom - top) / Math.max(1, rows - (frets || hits ? 1 : 0))
      const rowY = (row: number) => bottom - row * gap - (frets || hits ? 0 : gap / 2)

      const lane = (row: number, label: string, strong = true) => {
        ctx.globalAlpha = strong ? 0.28 : 0.07
        ctx.fillStyle = theme.ink
        ctx.fillRect(LABELS, rowY(row), width - LABELS, 1)
        if (!label) return
        ctx.globalAlpha = 0.85
        ctx.font = '700 15px Inter, system-ui, sans-serif'
        ctx.fillText(label, 6, rowY(row))
      }
      const block = (index: number, row: number, start: number, end: number, label: string, size: number, until = Infinity) => {
        // Never over the next note on the same string.
        const left = x(start), right = Math.max(left + 6, Math.min(x(until) - 3, Math.max(left + size * 1.25, x(end) - 3)))
        if (right < LABELS || left > width) return
        const now = at >= start - 0.02 && at < Math.max(end, start + 0.09)
        const picked = index === selected
        ctx.globalAlpha = now || picked ? 1 : right < line ? 0.25 : 0.92
        ctx.fillStyle = now || picked ? theme.hot : theme.ink
        ctx.beginPath()
        ctx.roundRect(left, rowY(row) - size / 2, right - left, size, Math.min(7, size / 2))
        ctx.fill()
        if (label && size >= 14) {
          ctx.globalAlpha = 1
          ctx.fillStyle = theme.paper
          ctx.font = `800 ${Math.min(17, size - 5)}px Inter, system-ui, sans-serif`
          ctx.fillText(label, left + Math.min(6, Math.max(2, (right - left - ctx.measureText(label).width) / 2)), rowY(row) + 1)
        }
        targets.current.push({ index, left, right, top: rowY(row) - 16, bottom: rowY(row) + 16 })
      }

      if (frets && tuning) {
        tuning.strings.forEach((open, string) => lane(string, NOTE_NAMES[open % 12]))
        const nextOn = new Map<number, number>()
        for (let index = frets.length - 1; index >= 0; index--) {
          const note = frets[index]
          block(index, note.string, note.start, note.end, String(note.fret), Math.min(26, gap * 0.8), nextOn.get(note.string))
          nextOn.set(note.string, note.start)
        }
      } else if (hits) {
        DRUMS.forEach(({ label }, index) => lane(DRUMS.length - 1 - index, label))
        hits.forEach((hit, index) => block(index, DRUMS.length - 1 - DRUMS.findIndex((drum) => drum.id === hit.drum), hit.time, hit.time, '', 20))
      } else if (notes) {
        // Name only the notes this part uses, so the labels stay readable.
        const used = new Map<number, number>()
        for (const midi of pitches) used.set(midi, (used.get(midi) ?? 0) + 1)
        let above = Infinity
        for (let midi = high; midi >= low; midi--) {
          const y = rowY(midi - low)
          const name = (used.get(midi) ?? 0) > notes.length * 0.01 && Math.abs(above - y) >= 17
          lane(midi - low, name ? noteName(midi) : '', name)
          if (name) above = y
        }
        notes.forEach((note, index) => block(index, note.midi - low, note.start, note.end, '', Math.max(9, Math.min(20, gap * 0.9))))
      }

      // Play here
      ctx.globalAlpha = 1
      ctx.fillStyle = theme.hot
      ctx.fillRect(line - 1.5, top - 12, 3, bottom - top + 24)
      ctx.globalAlpha = 1
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [])

  const label = props.frets ? 'Tab' : props.hits ? 'Drum part' : 'Notes'
  return (
    <canvas ref={canvasRef} role="img" aria-label={`${label}, scrolling toward the line on the left`} className={`block h-[clamp(13rem,34vh,24rem)] w-full ${props.onPick ? 'cursor-pointer' : ''}`}
      onClick={(event) => {
        if (!props.onPick) return
        const box = event.currentTarget.getBoundingClientRect()
        const px = event.clientX - box.left, py = event.clientY - box.top
        props.onPick(targets.current.find((target) => px >= target.left - 6 && px <= target.right + 6 && py >= target.top && py <= target.bottom)?.index)
      }} />
  )
}
