import { useEffect, useMemo, useRef, useState } from 'react'
import { MicPitch } from '../../live/micPitch'
import { judge, linesAround, noteAt, scoreWord, VocalScore, type ChartNote, type VocalChart } from '../../live/vocalChart'

const AHEAD = 8
const BEHIND = 2.5
const HEIGHT = 230
const LYRIC_STRIP = 34

function colors() {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback
  return { primary: read('--color-primary', '#A3E635'), secondary: read('--color-secondary', '#22C55E'), foreground: read('--color-foreground', '#E5F7E7'), surface: read('--color-surface', '#14201B') }
}

/** Moves a sung pitch by octaves so it lands next to the target (or inside the lane). */
function shown(sung: number, target: number | null | undefined, low: number, high: number) {
  if (target !== null && target !== undefined) {
    let value = sung
    while (value - target > 6) value -= 12
    while (target - value > 6) value += 12
    return value
  }
  let value = sung
  while (value > high) value -= 12
  while (value < low) value += 12
  return value
}

/**
 * The vocal viewer: the song's sung notes scroll toward a line on the left, with the words under
 * them, and a marker shows the pitch you're singing. Notes you hold on pitch light up.
 */
export function VocalHighway({ chart, getBeat, playing, recorded }: { chart: VocalChart; /** The melody comes from a real singer. */ recorded?: boolean; getBeat: () => number | undefined; playing: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const micRef = useRef<MicPitch | null>(null)
  const scoreRef = useRef(new VocalScore())
  const hitsRef = useRef(new Map<ChartNote, number>())
  const trailRef = useRef<{ beat: number; midi: number }[]>([])
  const [micOn, setMicOn] = useState(false)
  const [micError, setMicError] = useState<string>()
  const [beat, setBeat] = useState(0)
  const [score, setScore] = useState(0)
  const [judgement, setJudgement] = useState<string>('rest')
  const getBeatRef = useRef(getBeat)
  getBeatRef.current = getBeat

  useEffect(() => () => { micRef.current?.stop(); micRef.current = null }, [])
  // A new start of the song starts a new score.
  useEffect(() => {
    if (playing) { scoreRef.current.reset(); hitsRef.current.clear(); trailRef.current = []; setScore(0) }
  }, [playing])
  useEffect(() => { hitsRef.current.clear() }, [chart])

  const toggleMic = async () => {
    if (micRef.current) { micRef.current.stop(); micRef.current = null; setMicOn(false); return }
    setMicError(undefined)
    const mic = new MicPitch()
    try {
      await mic.start()
      micRef.current = mic
      setMicOn(true)
    } catch {
      setMicError('I need the mic to hear you sing. Allow it in the browser, then try again.')
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const theme = colors()
    let frame = 0
    let last = performance.now()
    let lastUi = 0
    let lastBeat = 0
    let lastTarget: number | null | undefined
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const ratio = window.devicePixelRatio || 1
      const width = canvas.clientWidth
      if (canvas.width !== Math.round(width * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(HEIGHT * ratio) }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      const live = getBeatRef.current()
      const at = live ?? lastBeat
      if (live !== undefined) lastBeat = live
      const seconds = (now - last) / 1000
      last = now

      const nowX = width * 0.2
      const perBeat = (width - nowX) / AHEAD
      const laneTop = 14
      const laneBottom = HEIGHT - LYRIC_STRIP - 10
      const y = (midi: number) => laneBottom - ((Math.min(chart.high, Math.max(chart.low, midi)) - chart.low) / (chart.high - chart.low)) * (laneBottom - laneTop)
      const x = (b: number) => nowX + (b - at) * perBeat

      ctx.clearRect(0, 0, width, HEIGHT)
      ctx.fillStyle = 'rgba(0,0,0,0.35)'
      ctx.fillRect(0, 0, width, HEIGHT)
      // Pitch rows, one per semitone, the root rows a little brighter.
      for (let midi = Math.ceil(chart.low); midi <= chart.high; midi++) {
        ctx.strokeStyle = midi % 12 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)'
        ctx.beginPath(); ctx.moveTo(0, y(midi)); ctx.lineTo(width, y(midi)); ctx.stroke()
      }
      // Bar lines.
      for (let bar = Math.floor((at - BEHIND) / 4) * 4; bar < at + AHEAD; bar += 4) {
        if (bar < 0) continue
        ctx.strokeStyle = 'rgba(255,255,255,0.08)'
        ctx.beginPath(); ctx.moveTo(x(bar), laneTop - 8); ctx.lineTo(x(bar), laneBottom + 8); ctx.stroke()
      }

      // What you're singing right now.
      const target = noteAt(chart, at)
      if (target?.midi != null) lastTarget = target.midi
      const near = target?.midi ?? lastTarget
      const heard = micRef.current?.read()
      const sung = heard?.midi
      const verdict = live !== undefined ? judge(target, sung) : 'rest'
      if (live !== undefined && micRef.current) {
        scoreRef.current.add(verdict, seconds)
        if (target && (verdict === 'hit' || verdict === 'close')) hitsRef.current.set(target, (hitsRef.current.get(target) ?? 0) + seconds * (verdict === 'hit' ? 1 : 0.5))
        if (sung !== undefined) trailRef.current.push({ beat: at, midi: shown(sung, near, chart.low, chart.high) })
        trailRef.current = trailRef.current.filter((point) => point.beat > at - BEHIND && point.beat <= at)
      }

      // Notes.
      ctx.font = '600 13px system-ui, sans-serif'
      ctx.textBaseline = 'middle'
      let textEnd = -Infinity
      for (const note of chart.notes) {
        if (note.beat + note.beats < at - BEHIND || note.beat > at + AHEAD) continue
        const left = x(note.beat)
        const length = Math.max(6, note.beats * perBeat - 3)
        const row = note.midi === null ? (laneTop + laneBottom) / 2 : y(note.midi)
        const held = hitsRef.current.get(note) ?? 0
        const lit = held > 0.12
        ctx.globalAlpha = note.beat + note.beats < at && !lit ? 0.35 : 1
        ctx.fillStyle = lit ? theme.primary : note.midi === null ? 'rgba(255,255,255,0.0)' : 'rgba(255,255,255,0.78)'
        ctx.strokeStyle = note.midi === null ? 'rgba(255,255,255,0.7)' : lit ? theme.primary : 'rgba(255,255,255,0.0)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.roundRect(left, row - 6, length, 12, 6)
        ctx.fill()
        if (note.midi === null) { ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]) }
        // The words run along the bottom, under their notes.
        ctx.fillStyle = note === target ? theme.primary : 'rgba(255,255,255,0.8)'
        const label = note.syllable === 0 ? note.word : '-'
        // Fast words would print on top of each other: nudge each one past the last.
        const textX = Math.max(left, textEnd + 5)
        ctx.fillText(label, textX, HEIGHT - LYRIC_STRIP / 2)
        textEnd = textX + ctx.measureText(label).width
        ctx.globalAlpha = 1
      }

      // Your pitch trail and the now-line.
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'
      ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(nowX, laneTop - 10); ctx.lineTo(nowX, laneBottom + 10); ctx.stroke()
      if (trailRef.current.length > 1) {
        ctx.strokeStyle = theme.secondary
        ctx.lineWidth = 3
        ctx.beginPath()
        trailRef.current.forEach((point, index, all) => {
          const px = x(point.beat), py = y(point.midi)
          // Lift the pen at a jump (a new breath or an octave flip) so it doesn't draw a wall.
          const jump = index === 0 || Math.abs(point.midi - all[index - 1].midi) > 3 || point.beat - all[index - 1].beat > 0.25
          if (jump) ctx.moveTo(px, py); else ctx.lineTo(px, py)
        })
        ctx.stroke()
      }
      if (sung !== undefined && micRef.current) {
        const py = y(shown(sung, near, chart.low, chart.high))
        ctx.fillStyle = verdict === 'hit' ? theme.primary : verdict === 'close' ? '#facc15' : '#f87171'
        ctx.beginPath(); ctx.moveTo(nowX + 10, py); ctx.lineTo(nowX - 6, py - 8); ctx.lineTo(nowX - 6, py + 8); ctx.closePath(); ctx.fill()
      }

      if (now - lastUi > 100) {
        lastUi = now
        setBeat(at)
        setScore(scoreRef.current.percent)
        setJudgement(verdict)
      }
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [chart])

  const { now: line, next } = useMemo(() => linesAround(chart, beat), [chart, beat])
  const lineWords = useMemo(() => (line ? chart.notes.filter((note, index, all) => chart.lines[note.line] === line && (note.syllable === 0 || all[index - 1]?.line !== note.line)) : []), [chart, line])

  return (
    <section aria-label="Vocals" className="space-y-3 rounded-3xl border border-foreground/10 bg-surface p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-black uppercase tracking-wider text-foreground">Vocals</h2>
        <div className="flex items-center gap-3">
          {micOn && <span aria-live="polite" className="text-sm font-black text-foreground">{score}% · <span className="text-primary">{scoreWord(score)}</span></span>}
          <button type="button" onClick={() => void toggleMic()} aria-pressed={micOn} className={`rounded-full border px-4 py-2 text-xs font-black uppercase tracking-wider transition ${micOn ? 'border-primary bg-primary text-background' : 'border-foreground/15 text-foreground/70 hover:border-primary hover:text-foreground'}`}>
            {micOn ? '🎤 Mic on' : '🎤 Score my singing'}
          </button>
        </div>
      </div>
      <canvas ref={canvasRef} data-judgement={judgement} style={{ height: HEIGHT }} className="block w-full rounded-2xl" aria-label="Notes to sing, scrolling toward the line on the left" />
      <div aria-live="off" className="min-h-[4.5rem] rounded-2xl bg-background px-5 py-3">
        {line ? (
          <>
            <p className="font-display text-2xl font-black leading-tight sm:text-3xl">
              {lineWords.length ? lineWords.map((word, index) => (
                <span key={index} className={beat >= word.beat ? 'text-primary' : 'text-foreground'}>{index ? ' ' : ''}{word.word}</span>
              )) : line.text}
            </p>
            {next && <p className="mt-1 text-base font-bold text-foreground/45">{next.text}</p>}
          </>
        ) : <p className="text-foreground/50">That's all the words. Ride it out.</p>}
      </div>
      {micError && <p role="alert" className="text-sm text-red-300">{micError}</p>}
      <p className="text-xs leading-5 text-foreground/45">{recorded ? 'These are the notes the singer sang.' : 'Notes come from the guide melody Fret writes for your lyrics.'} Sing in any octave. Headphones help the mic hear you and not the band.</p>
    </section>
  )
}
