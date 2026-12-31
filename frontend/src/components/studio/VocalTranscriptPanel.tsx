import { useEffect, useRef, useState } from 'react'
import { matchExistingLyrics, validTranscript, type TranscriptLine } from '../../studio/vocalTranscript'

interface Props {
  duration: number
  existingWords: string
  disabled: boolean
  canRestore: boolean
  onTranscribe: (status: (message: string) => void, signal: AbortSignal) => Promise<TranscriptLine[]>
  onApply: (lines: TranscriptLine[]) => void
  onRestore: () => void
  onPlayFrom: (time: number) => void
}

/** Model output is always reviewed before it can replace the guide. */
export function VocalTranscriptPanel({ duration, existingWords, disabled, canRestore, onTranscribe, onApply, onRestore, onPlayFrom }: Props) {
  const [lines, setLines] = useState<TranscriptLine[]>([])
  const [status, setStatus] = useState<string>()
  const [error, setError] = useState<string>()
  const [recognized, setRecognized] = useState<TranscriptLine[]>([])
  const [matchNote, setMatchNote] = useState<string>()
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const start = async () => {
    const current = new AbortController()
    controller.current = current
    setError(undefined); setStatus('Preparing the isolated vocal…')
    try {
      const result = await onTranscribe(setStatus, current.signal)
      if (!current.signal.aborted) { setLines(result); setRecognized(result); setMatchNote(undefined) }
    } catch (reason) {
      if (!current.signal.aborted) setError(reason instanceof Error ? reason.message : 'Transcription failed.')
    } finally {
      if (controller.current === current) { controller.current = null; setStatus(undefined) }
    }
  }
  const edit = (index: number, changes: Partial<TranscriptLine>) => setLines(current => current.map((line, i) => i === index ? { ...line, ...changes } : line))
  return (
    <div className="space-y-3 pt-4 text-left">
      <h3 className="text-lg font-bold">Correct words from the AI vocal</h3>
      <p className="text-sm text-foreground/70">Listen to the isolated singer with a local English speech model. The first run downloads model files from Hugging Face. Your audio stays on this device. Singing can be hard to recognize, so review every line before applying.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-outline" disabled={disabled || Boolean(status)} onClick={() => void start()}>Transcribe AI vocal</button>
        {status && <button type="button" className="btn-outline" onClick={() => controller.current?.abort()}>Cancel</button>}
        {canRestore && <button type="button" className="btn-outline" disabled={disabled || Boolean(status)} onClick={() => { onRestore(); setLines([]) }}>Restore previous guide</button>}
      </div>
      {status && <p role="status" className="text-sm">{status}</p>}
      {error && <p role="alert" className="text-sm text-amber-400">{error}</p>}
      {lines.length > 0 && <>
        <p className="text-sm text-foreground/70">Edit the words and start times below. Play from a line to hear the AI guide. Use the transport to stop playback. Remove any words the model invented during instrumental breaks.</p>
        {existingWords.trim() && <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-outline" onClick={() => {
            const match = matchExistingLyrics(existingWords, recognized, duration)
            if (!match) { setMatchNote('Too few words matched. Review the recognized lines manually.'); return }
            setLines(match.lines)
            setMatchNote(`Matched ${Math.round(match.coverage * 100)}% of existing words. Check the estimated times and any changed words.`)
          }}>Align existing lyrics</button>
          <button type="button" className="btn-outline" onClick={() => { setLines(recognized); setMatchNote(undefined) }}>Show recognized words</button>
          {matchNote && <span role="status" className="text-sm text-foreground/70">{matchNote}</span>}
        </div>}
        <div className="max-h-96 space-y-2 overflow-y-auto">
          {lines.map((line, index) => <div key={index} className="flex flex-wrap items-center gap-2 rounded-xl border border-foreground/15 p-2">
            <button type="button" className="btn-outline" disabled={disabled} onClick={() => onPlayFrom(line.start)} aria-label={`Play from line ${index + 1}`}>▶</button>
            <label className="text-xs">Seconds
              <input type="number" min={0} max={duration} step={0.01} value={Number.isFinite(line.start) ? line.start : ''} onChange={event => edit(index, { start: event.target.valueAsNumber })} className="ml-1 w-20 rounded border border-foreground/20 bg-background px-2 py-1" />
            </label>
            <input aria-label={`Words for line ${index + 1}`} value={line.text} onChange={event => edit(index, { text: event.target.value })} className="min-w-36 flex-1 rounded border border-foreground/20 bg-background px-2 py-1" />
            <button type="button" className="btn-outline" onClick={() => setLines(current => current.filter((_, i) => i !== index))}>Remove</button>
            <button type="button" className="btn-outline" onClick={() => setLines(current => {
              const next = [...current]
              const end = next[index + 1]?.start ?? duration
              next.splice(index + 1, 0, { text: '', start: Math.round((line.start + end) * 50) / 100 })
              return next
            })}>Insert after</button>
          </div>)}
        </div>
        <button type="button" className="btn-primary" disabled={disabled || Boolean(status) || !validTranscript(lines, duration)} onClick={() => { onApply(lines); setLines([]) }}>Apply reviewed words</button>
        <p className="text-xs text-foreground/60">Your recordings stay saved. Applying changes the guide and resets line selections. You can restore the previous guide.</p>
      </>}
    </div>
  )
}
