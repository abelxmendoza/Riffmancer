import { useEffect, useMemo, useRef, useState } from 'react'
import { judge, scoreWord, VocalScore, type ChartNote } from '../../live/vocalChart'
import type { TimedWord, VoiceNote } from '../../studio/voiceNotes'

const AHEAD = 5
const BEHIND = 1.4
const WORDS = 46

interface SingHighwayProps {
  words: readonly TimedWord[]
  notes: VoiceNote[]
  playing: boolean
  micOpen: boolean
  latencyMs: number
  getPosition: () => number
  /** The pitch you're singing right now as a MIDI number, if any. */
  getPitch: () => number | undefined
}

/** Moves a sung pitch by octaves to sit beside the target, so any voice can sing any song. */
const beside = (sung: number, target: number) => sung - 12 * Math.round((sung - target) / 12)

/** Which way to move, once you're more than a third of a semitone off the note. */
export function pitchHint(sung: number | undefined, target: number | undefined): 'higher' | 'lower' | 'on' | undefined {
  if (sung === undefined || target === undefined) return undefined
  const off = beside(sung, target) - target
  return off > 0.35 ? 'lower' : off < -0.35 ? 'higher' : 'on'
}

/**
 * The pitch lane: the song's melody scrolls to a line, the words ride under it, and a marker shows
 * where your voice is. Notes light up while you're on them.
 */
export function SingHighway({ notes, words, playing, micOpen, latencyMs, getPosition, getPitch }: SingHighwayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [score, setScore] = useState(0)
  const chart = useMemo(() => {
    const list = notes.map(([start, end, midi]): ChartNote => ({ beat: start, beats: end - start, midi, word: '', syllable: 0, line: 0 }))
    const pitches = notes.map((note) => note[2])
    return { list, low: Math.min(...pitches) - 2, high: Math.max(...pitches, Math.min(...pitches) + 10) + 2 }
  }, [notes])
  const live = useRef({ playing, micOpen, latencyMs, getPosition, getPitch })
  live.current = { playing, micOpen, latencyMs, getPosition, getPitch }
  const tally = useRef(new VocalScore())
  const lit = useRef(new Map<number, number>())
  const trail = useRef<{ at: number; midi: number }[]>([])

  useEffect(() => {
    if (!playing) return
    tally.current.reset(); lit.current.clear(); trail.current = []; setScore(0)
  }, [playing])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const style = getComputedStyle(canvas)
    const color = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
    let theme = { ink: '#fff', hot: '#A3E635', voice: '#22C55E' }
    let frame = 0
    let last = performance.now()
    let shownAt = 0
    let near: number | undefined
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const { playing: on, micOpen: hearing, latencyMs: late } = live.current
      const ratio = window.devicePixelRatio || 1
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio) }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      const at = live.current.getPosition()
      const seconds = (now - last) / 1000
      last = now
      const line = Math.min(width * 0.22, 240)
      // Show less of the song on a phone, so the words keep their distance.
      const speed = (width - line) / (width < 600 ? AHEAD / 2.2 : AHEAD)
      const top = 16
      const bottom = height - WORDS - 12
      const y = (midi: number) => bottom - ((Math.min(chart.high, Math.max(chart.low, midi)) - chart.low) / (chart.high - chart.low)) * (bottom - top)
      const x = (time: number) => line + (time - at) * speed
      ctx.clearRect(0, 0, width, height)

      ctx.globalAlpha = 0.07
      ctx.fillStyle = theme.ink
      for (let midi = Math.ceil(chart.low); midi <= chart.high; midi += 2) ctx.fillRect(0, y(midi), width, 1)
      ctx.globalAlpha = 1

      // What the mic hears belongs to the note that played a moment ago.
      const heardAt = at - late / 1000
      const index = chart.list.findIndex((note) => heardAt >= note.beat - 0.08 && heardAt < note.beat + note.beats + 0.08)
      const target = index < 0 ? undefined : chart.list[index]
      if (target?.midi != null) near = target.midi
      const sung = hearing ? live.current.getPitch() : undefined
      const verdict = on && hearing ? judge(target, sung) : 'rest'
      if (on && hearing) {
        tally.current.add(verdict, seconds)
        if (index >= 0 && (verdict === 'hit' || verdict === 'close')) lit.current.set(index, (lit.current.get(index) ?? 0) + seconds)
        if (sung !== undefined && near !== undefined) trail.current.push({ at, midi: beside(sung, near) })
      }
      trail.current = trail.current.filter((point) => point.at > at - BEHIND && point.at <= at + 0.01)

      chart.list.forEach((note, i) => {
        const left = x(note.beat)
        const right = x(note.beat + note.beats)
        if (right < 0 || left > width) return
        const glow = (lit.current.get(i) ?? 0) > 0.06
        const past = right < line
        ctx.globalAlpha = glow ? 1 : past ? 0.18 : 0.6
        ctx.fillStyle = glow ? theme.hot : theme.ink
        ctx.beginPath()
        ctx.roundRect(left, y(note.midi!) - 7, Math.max(8, right - left - 2), 14, 7)
        ctx.fill()
      })
      ctx.globalAlpha = 1

      ctx.font = `700 ${width < 600 ? 16 : 20}px Inter, system-ui, sans-serif`
      ctx.textBaseline = 'middle'
      let edge = -Infinity
      let edgeLine = -1
      words.forEach((word, i) => {
        const wanted = x(word.at)
        if (wanted > width + 200 || wanted < -900) return
        // Crowded words push along, but every new line starts on time.
        const left = word.line === edgeLine ? Math.max(wanted, edge + 8) : wanted
        edgeLine = word.line
        edge = left + ctx.measureText(word.text).width
        const next = words[i + 1]
        const singing = at >= word.at && (!next || at < next.at) && at - word.at < 2
        ctx.globalAlpha = singing ? 1 : at > word.at ? 0.35 : 0.85
        ctx.fillStyle = singing ? theme.hot : theme.ink
        ctx.fillText(word.text, left, height - WORDS / 2)
      })
      ctx.globalAlpha = 1

      ctx.fillStyle = theme.ink
      ctx.globalAlpha = 0.5
      ctx.fillRect(line - 1, 6, 2, height - WORDS - 8)
      ctx.globalAlpha = 1
      ctx.strokeStyle = theme.voice
      ctx.lineWidth = 4
      ctx.lineCap = 'round'
      ctx.beginPath()
      trail.current.forEach((point, i, all) => {
        const lift = i === 0 || Math.abs(point.midi - all[i - 1].midi) > 3 || point.at - all[i - 1].at > 0.15
        if (lift) ctx.moveTo(x(point.at), y(point.midi)); else ctx.lineTo(x(point.at), y(point.midi))
      })
      ctx.stroke()
      if (sung !== undefined) {
        const row = y(near === undefined ? sung : beside(sung, near))
        ctx.fillStyle = verdict === 'miss' ? theme.ink : theme.hot
        ctx.beginPath(); ctx.moveTo(line + 14, row); ctx.lineTo(line - 8, row - 11); ctx.lineTo(line - 8, row + 11); ctx.closePath(); ctx.fill()
        // Sharp or flat, said plainly beside the marker.
        const hint = on ? pitchHint(sung, target?.midi ?? undefined) : undefined
        if (hint) {
          ctx.font = `800 ${width < 600 ? 13 : 15}px Inter, system-ui, sans-serif`
          ctx.fillStyle = hint === 'on' ? theme.hot : theme.ink
          ctx.fillText(hint === 'on' ? '● on it' : hint === 'higher' ? '▲ sing higher' : '▼ sing lower', line + 22, Math.max(14, Math.min(height - WORDS - 10, row)))
        }
      }
      if (now - shownAt > 250) {
        shownAt = now
        setScore(tally.current.percent)
        theme = { ink: color('--color-foreground', '#fff'), hot: color('--color-primary', '#A3E635'), voice: color('--color-secondary', '#22C55E') }
      }
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [chart, words])

  return (
    <div className="relative">
      <canvas ref={canvasRef} className="block h-[clamp(8rem,26dvh,24rem)] w-full" role="img" aria-label="Melody to sing, scrolling toward the line on the left" />
      {micOpen && playing && <p aria-live="off" className="absolute right-1 top-1 text-right text-sm font-bold text-foreground/70"><span className="block text-3xl font-black tabular-nums text-foreground">{score}%</span>{scoreWord(score)}</p>}
    </div>
  )
}
