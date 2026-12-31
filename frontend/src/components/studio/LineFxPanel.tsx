import { VisualSelect } from '../ui/VisualSelect'
import { useRef, useState } from 'react'
import { allVocalPresets, getVocalPreset, type VocalChain } from '../../studio/presets'
import type { LineFx } from '../../studio/analysis/lineFx'

/**
 * Takes workflow: split a reference song/vocal into lines, see each line's own detected
 * effects (dry here, chopped and drenched there), then record your takes line by line
 * through the same chain. Swap any line onto another preset — including one extracted
 * from a different song — or tweak it. Comping best takes per line is the LineBoard's
 * job; this panel decides what each line sounds like. Estimates, pattern/settings only.
 */
export function LineFxPanel({ onApplyChain, onClose }: {
  /** Puts a line's chain on the selected track, so monitoring/recording uses it. */
  onApplyChain: (chain: VocalChain) => void
  onClose: () => void
}) {
  const [plan, setPlan] = useState<LineFx[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState<number>()
  const fileInput = useRef<HTMLInputElement>(null)

  const load = async (file: File) => {
    setBusy(true)
    setError('')
    try {
      const [{ splitPhrases, analyzeLineFx }, bytes] = await Promise.all([
        import('../../studio/analysis/lineFx'),
        file.arrayBuffer(),
      ])
      const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const context = new AudioContextClass()
      try {
        const buffer = await context.decodeAudioData(bytes)
        const mono = new Float32Array(buffer.length)
        for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
          const data = buffer.getChannelData(channel)
          for (let i = 0; i < buffer.length; i++) mono[i] += data[i] / buffer.numberOfChannels
        }
        await new Promise((resolve) => setTimeout(resolve, 30))
        const windows = splitPhrases(mono, buffer.sampleRate)
        if (!windows.length) throw new Error("I couldn't find sung lines in that audio. Try a vocal stem or a part where the voice is loud.")
        setPlan(analyzeLineFx({ sampleRate: buffer.sampleRate, channels: [mono] }, windows))
        setApplied(undefined)
      } finally {
        void context.close()
      }
    } catch (reason) {
      setPlan(undefined)
      setError(reason instanceof Error && reason.message ? reason.message : "Couldn't read that audio. Try an MP3, WAV or M4A.")
    } finally {
      setBusy(false)
    }
  }

  const swap = async (line: number, presetId: string) => {
    if (!plan || !presetId) return
    const { swapLinePreset } = await import('../../studio/analysis/lineFx')
    const preset = getVocalPreset(presetId)
    setPlan(swapLinePreset(plan, line, preset.name, preset.chain))
  }

  const tweak = async (line: number, changes: Partial<VocalChain>) => {
    if (!plan) return
    const { tweakLine } = await import('../../studio/analysis/lineFx')
    setPlan(tweakLine(plan, line, changes))
  }

  const save = async (entry: LineFx) => {
    if (!entry.chain) return
    const { saveUserPreset } = await import('../../studio/userPresets')
    saveUserPreset(entry.presetName, entry.chain, `Per-line sound (${entry.source}): ${entry.match?.description ?? entry.presetName}. An estimate.`)
    setError('')
  }

  return (
    <section aria-label="Split into lines and copy each line's sound" className="rounded-2xl border border-secondary/40 bg-secondary/5 p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-secondary">Lines &amp; takes · each line's sound</h3>
        <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 rounded-full px-2 text-foreground/50 hover:text-foreground">×</button>
      </div>
      <p className="mt-2 text-xs leading-5 text-foreground/65">
        Upload a song or vocal stem. I'll split it into lines at the breaths and estimate each line's own
        reverb, echo, chop, grit and tone. Put a line's chain on this track, record your takes through it,
        then comp the best take per line on the line board. Settings only — no audio or words are copied.
      </p>
      {error && <p role="alert" className="alert-error mt-2 text-xs">{error}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className="rounded-full bg-secondary px-3 py-1.5 text-xs font-black text-background hover:brightness-110 disabled:opacity-50">
          {busy ? 'Listening line by line…' : plan ? 'Try another song' : 'Upload a song or vocal stem'}
        </button>
      </div>
      <input ref={fileInput} type="file" accept="audio/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void load(file) }} />

      {plan && (
        <ol className="mt-3 space-y-2">
          {plan.map((entry) => (
            <li key={entry.line} className="rounded-2xl border border-foreground/10 bg-background/40 p-3">
              <div className="flex flex-wrap items-baseline gap-2 text-xs">
                <span className="font-black text-foreground/85">Line {entry.line + 1}</span>
                <span className="font-mono text-foreground/50">{entry.window.from.toFixed(1)}–{entry.window.to.toFixed(1)}s</span>
                <span className="min-w-0 flex-1 text-foreground/70">
                  {entry.match ? entry.match.description : "couldn't read its effects"}
                  {entry.match?.chop && <> · chop {entry.match.chop.hits}× every {Math.round(entry.match.chop.spacingSeconds * 1000)} ms</>}
                </span>
                <span className="rounded-full bg-foreground/10 px-2 py-0.5 text-[10px] font-bold text-foreground/55">{entry.source}</span>
              </div>
              {entry.chain && (
                <>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-foreground/60">
                    {([['Reverb', 'reverbMix'], ['Echo', 'delayMix'], ['Grit', 'drive']] as const).map(([label, key]) => (
                      <label key={key} className="block">
                        {label} {Math.round((entry.chain?.[key] ?? 0) * 100)}%
                        <input type="range" min={0} max={1} step={0.01} value={entry.chain?.[key] ?? 0} aria-label={`Line ${entry.line + 1} ${label}`}
                          onChange={(event) => void tweak(entry.line, { [key]: Number(event.target.value) })} className="w-full accent-[var(--color-secondary)]" />
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => { onApplyChain(entry.chain!); setApplied(entry.line) }}
                      className="rounded-full bg-secondary px-3 py-1.5 text-xs font-black text-background hover:brightness-110">
                      {applied === entry.line ? 'On this track — record your takes' : 'Use for recording this line'}
                    </button>
                    <button type="button" onClick={() => void save(entry)} className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/70 hover:text-foreground">Save as preset</button>
                    <label className="text-[11px] font-bold text-foreground/55">
                      Swap preset{' '}
                      <VisualSelect art="vocal" aria-label={`Swap line ${entry.line + 1} preset`} defaultValue="" onChange={(event) => void swap(entry.line, event.target.value)}
                        className="rounded-xl border border-foreground/15 bg-background px-2 py-1 text-xs text-foreground">
                        <option value="">Choose…</option>
                        {allVocalPresets().map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
                      </VisualSelect>
                    </label>
                  </div>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
