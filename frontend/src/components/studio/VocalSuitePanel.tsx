import { useRef, useState } from 'react'
import type { VocalChain } from '../../studio/presets'
import type { AudioInput } from '../../studio/analysis/vocalMatch'
import type {
  BreathPlan, CoachScore, RangeTranslation, RehearsalPlan, VocalDna, VocalPart, VoiceHealth,
} from '../../studio/analysis/vocalSuite'
import type { SongAssessment } from '../../studio/analysis/songDissection'
import type { ArtistMemory, ImportPreview } from '../../studio/artistMemory'

/**
 * Vocal Suite + Song Dissection + Artist Memory, one panel:
 * DNA card, sing-it-like-them coach, rehearsal timing/delivery with count-in loop,
 * range translator, harmony/ad-lib/backup parts (backups KEEP by default — exact AI
 * parts stay while you replace the lead), breath plan, preset packs, live garage
 * mic chain, take director, voice health, song dissection with timestamped tips,
 * and catalog memory (Spotify/BandLab/DistroKid guided imports, preview-approve).
 * Estimates throughout; audio stays in the browser; memory is local, exportable,
 * deletable, and never trains anything.
 */

interface Results {
  dna: VocalDna
  parts: VocalPart[]
  breath: BreathPlan
  range: RangeTranslation
  rehearsal: RehearsalPlan
  coach?: CoachScore
  health: VoiceHealth
  assessment: SongAssessment
  evolution: string[]
  comp: string[]
}

const MEMORY_KEY = 'riffmancer:artist-memory'

function download(name: string, content: BlobPart, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

function wavBlob(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const write = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)) }
  write(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); write(8, 'WAVEfmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true))
  return new Blob([buffer], { type: 'audio/wav' })
}

async function decode(file: File): Promise<{ input: AudioInput; buffer: AudioBuffer }> {
  const bytes = await file.arrayBuffer()
  const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const context = new AudioContextClass()
  try {
    const buffer = await context.decodeAudioData(bytes)
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice())
    return { input: { sampleRate: buffer.sampleRate, channels }, buffer }
  } finally {
    void context.close()
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-foreground/10 bg-background/40 p-3">
      <h4 className="mb-1.5 text-[10px] font-black uppercase tracking-[0.2em] text-secondary">{title}</h4>
      <div className="space-y-1.5 text-xs leading-5 text-foreground/75">{children}</div>
    </div>
  )
}

export function VocalSuitePanel({ onApplyChain, onClose }: {
  onApplyChain: (chain: VocalChain) => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [title, setTitle] = useState('My song')
  const [lyrics, setLyrics] = useState('')
  const [bpm, setBpm] = useState(123)
  const [singerLow, setSingerLow] = useState(43)
  const [singerHigh, setSingerHigh] = useState(67)
  const [results, setResults] = useState<Results>()
  const [parts, setParts] = useState<VocalPart[]>([])
  const [refAudio, setRefAudio] = useState<AudioInput>()
  const [takeAudio, setTakeAudio] = useState<AudioInput>()
  const [live, setLive] = useState('')
  const [memory, setMemory] = useState<ArtistMemory>(() => {
    try {
      const raw = localStorage.getItem(MEMORY_KEY)
      if (raw) return JSON.parse(raw) as ArtistMemory
    } catch { /* fresh memory */ }
    return { format: 'riffmancer-artist-memory', version: 1, artistName: '', songs: [], updatedAt: new Date(0).toISOString() }
  })
  const [importText, setImportText] = useState('')
  const [importSource, setImportSource] = useState<'spotify' | 'bandlab' | 'distrokid'>('spotify')
  const [previewImport, setPreviewImport] = useState<ImportPreview>()
  const [memoryNote, setMemoryNote] = useState('')
  const refInput = useRef<HTMLInputElement>(null)
  const takeInput = useRef<HTMLInputElement>(null)
  const packInput = useRef<HTMLInputElement>(null)
  const liveStop = useRef<(() => void) | undefined>(undefined)

  const saveMemory = (next: ArtistMemory) => {
    setMemory(next)
    try { localStorage.setItem(MEMORY_KEY, JSON.stringify(next)) } catch { /* storage full/blocked */ }
  }

  const run = async (reference: AudioInput, take?: AudioInput) => {
    setBusy(true)
    setError('')
    try {
      const [suite, dissection] = await Promise.all([
        import('../../studio/analysis/vocalSuite'),
        import('../../studio/analysis/songDissection'),
      ])
      await new Promise((resolve) => setTimeout(resolve, 30))
      const dna = suite.vocalDna(reference)
      const foundParts = suite.classifyParts(reference)
      const assessment = dissection.dissectSong(title, reference, lyrics)
      const earlier = memory.songs.filter((s) => s.assessmentCard).length
      setParts(foundParts)
      setResults({
        dna,
        parts: foundParts,
        breath: suite.breathPlan(dna),
        range: suite.rangeTranslator(dna, singerLow, singerHigh),
        rehearsal: suite.rehearsalTiming(reference, take, bpm, lyrics.split('\n')[0] ?? ''),
        coach: take ? suite.coachLine(reference, take) : undefined,
        health: suite.voiceHealth(suite.sessionLoad(take ? [take] : [reference], dna)),
        assessment,
        evolution: dissection.catalogEvolution(assessment, []),
        comp: take ? suite.takeDirector(suite.scoreTakeSyllables(reference, [{ name: 'your take', audio: take }]))
          .slice(0, 8).map((pick) => `Syllable ${pick.syllable + 1}: ${pick.take} — ${pick.why}`) : [],
      })
      if (earlier >= 0) setMemoryNote('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not analyze that audio.')
    } finally {
      setBusy(false)
    }
  }

  const loadRef = async (file: File) => {
    try {
      const { input } = await decode(file)
      setRefAudio(input)
      setTitle(file.name.replace(/\.[^.]+$/, ''))
      await run(input, takeAudio)
    } catch { setError("Couldn't read that audio. Try MP3, WAV or M4A.") }
  }
  const loadTake = async (file: File) => {
    try {
      const { input } = await decode(file)
      setTakeAudio(input)
      if (refAudio) await run(refAudio, input)
    } catch { setError("Couldn't read that take.") }
  }

  const updatePart = async (id: string, changes: Partial<VocalPart>) => {
    const suite = await import('../../studio/analysis/vocalSuite')
    setParts((current) => suite.togglePart(current, id, changes))
  }

  const exportKept = async () => {
    if (!refAudio) return
    const suite = await import('../../studio/analysis/vocalSuite')
    const plan = suite.backupExportPlan(parts)
    download(`${title}-kept-backups.wav`, wavBlob(suite.renderKeptBackups(refAudio, parts), refAudio.sampleRate))
    setMemoryNote(`${plan.recipe} ${plan.isolationNote} ${plan.rightsNote}`)
  }

  const exportPack = async () => {
    if (!results) return
    const suite = await import('../../studio/analysis/vocalSuite')
    const pack = suite.exportPresetPack(title, results.dna, [])
    download(`${title}-preset-pack.json`, JSON.stringify(pack, null, 2), 'application/json')
  }
  const importPack = async (file: File) => {
    try {
      const suite = await import('../../studio/analysis/vocalSuite')
      const pack = suite.importPresetPack(await file.text())
      if (pack.lines[0]) onApplyChain(pack.lines[0].chain)
      setMemoryNote(`Imported "${pack.name}" — line 1 chain is on this track. ${pack.lines.length} lines, settings only.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Bad preset pack.')
    }
  }

  /** Count-in clicks + loop the rehearsal line from the reference. */
  const loopLine = async () => {
    if (!refAudio || !results) return
    const context = new AudioContext()
    const beat = 60 / bpm
    for (let i = 0; i < 4; i++) {
      const osc = context.createOscillator()
      const gain = context.createGain()
      osc.frequency.value = i === 0 ? 1560 : 1040
      gain.gain.setValueAtTime(0.18, context.currentTime + i * beat)
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + i * beat + 0.07)
      osc.connect(gain).connect(context.destination)
      osc.start(context.currentTime + i * beat)
      osc.stop(context.currentTime + i * beat + 0.08)
    }
    const buffer = context.createBuffer(1, refAudio.channels[0].length, refAudio.sampleRate)
    buffer.copyToChannel(refAudio.channels[0].slice(), 0)
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.loopStart = results.rehearsal.loopFrom
    source.loopEnd = results.rehearsal.loopTo
    source.connect(context.destination)
    source.start(context.currentTime + 4 * beat, results.rehearsal.loopFrom)
    setLive(`Count-in, then looping ${results.rehearsal.loopFrom.toFixed(1)}–${results.rehearsal.loopTo.toFixed(1)}s. Sing until median offset is under ${results.rehearsal.onTimeMs} ms, then upload the take.`)
    liveStop.current = () => { source.stop(); void context.close(); setLive('') }
  }

  /** Live garage: mic through delay + voice-triggered chop gate. Headphones required. */
  const startLive = async () => {
    try {
      const suite = await import('../../studio/analysis/vocalSuite')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } })
      const context = new AudioContext({ latencyHint: 'interactive' })
      const source = context.createMediaStreamSource(stream)
      const analyser = context.createAnalyser()
      const gate = context.createGain()
      const delay = context.createDelay(1)
      delay.delayTime.value = 60 / bpm / 2
      const feedback = context.createGain()
      feedback.gain.value = 0.32
      const wet = context.createGain()
      wet.gain.value = 0.22
      source.connect(analyser)
      source.connect(gate)
      gate.connect(context.destination)
      gate.connect(delay)
      delay.connect(feedback).connect(delay)
      delay.connect(wet).connect(context.destination)
      const data = new Float32Array(analyser.fftSize)
      let state = { open: false, openedAt: 0, hits: 0 }
      const chopMs = results?.dna.lines.find((l) => l.chopMs)?.chopMs ?? 0
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(data)
        let sum = 0
        for (const v of data) sum += v * v
        const levelDb = 10 * Math.log10(Math.max(sum / data.length, 1e-12))
        state = suite.liveGateStep(state, levelDb, performance.now())
        gate.gain.value = suite.chopGateGain(state, performance.now(), chopMs)
      }, 16)
      const latency = suite.latencyReading(context.baseLatency ?? 0, context.outputLatency ?? 0, context.sampleRate)
      setLive(`Live garage on — ${latency.ms} ms latency (${latency.reading})${chopMs ? `, chop gate ${chopMs} ms from the song` : ''}. Headphones on or it feeds back.`)
      liveStop.current = () => {
        window.clearInterval(timer)
        stream.getTracks().forEach((t) => t.stop())
        void context.close()
        setLive('')
      }
    } catch {
      setError('Microphone was blocked. Allow mic access, wear headphones, try again.')
    }
  }

  const parseImport = async () => {
    try {
      const mem = await import('../../studio/artistMemory')
      const parsed = importSource === 'spotify' ? mem.parseSpotifyCatalog(importText)
        : importSource === 'distrokid' ? mem.parseDistroKidCatalog(importText)
          : mem.parseBandLabCatalog(importText)
      setPreviewImport(parsed)
      setMemoryNote(parsed.note)
    } catch {
      setError('Could not parse that export. Spotify/BandLab want JSON, DistroKid wants the CSV export.')
    }
  }
  const approve = async () => {
    if (!previewImport) return
    const mem = await import('../../studio/artistMemory')
    const { memory: next, added, merged } = mem.approveImport(memory, previewImport.songs)
    saveMemory(next)
    setPreviewImport(undefined)
    setMemoryNote(`Approved: ${added} new songs, ${merged} duplicates merged across platforms. Memory is local only — export or delete it anytime. Nothing is trained on it.`)
  }
  const direction = async () => {
    const mem = await import('../../studio/artistMemory')
    const album = mem.albumSequencing(memory)
    setMemoryNote([
      mem.nextSongDirection(memory, results?.assessment),
      album.gaps.length ? `Album gaps: ${album.gaps.map((g) => `${g.slot} — ${g.why}`).join(' ')}` : 'Album arc looks complete.',
    ].join('\n'))
  }
  const rememberSong = async () => {
    if (!results) return
    const mem = await import('../../studio/artistMemory')
    const { memory: next } = mem.approveImport(memory, [{
      id: `upload-${title.toLowerCase().replace(/\W+/g, '-')}`, title, source: 'upload',
      lyrics: lyrics || undefined,
      themes: results.assessment.lyrics?.themes.map((t) => t.theme),
      bpm: results.assessment.bpm, keyLabel: results.assessment.keyLabel,
      energy: Math.max(...results.assessment.energyCurve),
      assessmentCard: results.assessment.card,
    }])
    saveMemory(next)
    setMemoryNote(`"${title}" filed in your Artist Memory (${next.songs.length} songs). Fret briefs will use it.`)
  }

  const btn = 'rounded-full bg-secondary px-3 py-1.5 text-xs font-black text-background hover:brightness-110 disabled:opacity-50'
  const ghost = 'rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/70 hover:text-foreground'

  return (
    <section aria-label="Vocal suite, song dissection and artist memory" className="rounded-2xl border border-secondary/40 bg-secondary/5 p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-secondary">🧬 Vocal suite · dissection · artist memory</h3>
        <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 rounded-full px-2 text-foreground/50 hover:text-foreground">×</button>
      </div>
      <p className="mt-2 text-xs leading-5 text-foreground/65">
        Upload your song or vocal stem: DNA card, coach, rehearsal timing, range fit, harmony/ad-lib map,
        breath plan, dissection with timestamped tips. <strong>AI backup parts are kept by default</strong> —
        you replace the lead, the exact backups stay. Then upload your take to get scored.
      </p>
      {error && <p role="alert" className="alert-error mt-2 text-xs">{error}</p>}
      <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] font-bold text-foreground/55">
        <label>Title <input value={title} onChange={(e) => setTitle(e.target.value)} className="mt-0.5 w-full rounded-xl border border-foreground/15 bg-background px-2 py-1 text-xs text-foreground" /></label>
        <label>BPM <input type="number" value={bpm} onChange={(e) => setBpm(Number(e.target.value) || 120)} className="mt-0.5 w-full rounded-xl border border-foreground/15 bg-background px-2 py-1 text-xs text-foreground" /></label>
        <label>Your lowest note (MIDI) <input type="number" value={singerLow} onChange={(e) => setSingerLow(Number(e.target.value) || 43)} className="mt-0.5 w-full rounded-xl border border-foreground/15 bg-background px-2 py-1 text-xs text-foreground" /></label>
        <label>Your highest note (MIDI) <input type="number" value={singerHigh} onChange={(e) => setSingerHigh(Number(e.target.value) || 67)} className="mt-0.5 w-full rounded-xl border border-foreground/15 bg-background px-2 py-1 text-xs text-foreground" /></label>
      </div>
      <label className="mt-2 block text-[11px] font-bold text-foreground/55">
        Your lyrics (optional, your own words — never scraped)
        <textarea value={lyrics} onChange={(e) => setLyrics(e.target.value)} rows={3} placeholder={'[Chorus]\nmo mo morra mala…'}
          className="mt-0.5 w-full rounded-xl border border-foreground/15 bg-background px-2 py-1 text-xs text-foreground" />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => refInput.current?.click()} className={btn}>{busy ? 'Listening…' : 'Upload song / vocal stem'}</button>
        <button type="button" disabled={busy || !refAudio} onClick={() => takeInput.current?.click()} className={ghost}>Upload your take (coach me)</button>
        <button type="button" onClick={() => void startLive()} className={ghost}>🎤 Live garage mode</button>
        {live && <button type="button" onClick={() => liveStop.current?.()} className={ghost}>Stop</button>}
      </div>
      {live && <p className="mt-2 text-xs text-secondary">{live}</p>}
      <input ref={refInput} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void loadRef(f) }} />
      <input ref={takeInput} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void loadTake(f) }} />
      <input ref={packInput} type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importPack(f) }} />

      {results && (
        <div className="mt-3 space-y-2">
          <Section title={`1 · Vocal DNA ${results.dna.fingerprint}`}>
            <p>{results.dna.summary}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={ghost} onClick={() => void import('../../studio/analysis/vocalSuite').then((s) => download(`${title}-dna.txt`, s.dnaCard(results.dna, title)))}>Download DNA card</button>
              <button type="button" className={ghost} onClick={() => void rememberSong()}>File in Artist Memory</button>
            </div>
          </Section>

          <Section title="2 · Coach + rehearsal timing & delivery">
            {results.coach
              ? <p>Overall {results.coach.overall}/100 · pitch {results.coach.pitch} · timing {results.coach.timing} · breath {results.coach.breath} · energy {results.coach.energy}. {results.coach.fixes.join(' ')}</p>
              : <p>Upload your take of a line and I'll score pitch, timing, breath and energy against the reference, with specific fixes.</p>}
            <p>Median offset {results.rehearsal.medianOffsetMs} ms · delivery {results.rehearsal.delivery.score}/100 (diction {results.rehearsal.delivery.diction}, stress {results.rehearsal.delivery.stress}, attack {results.rehearsal.delivery.attackMs} ms, release {results.rehearsal.delivery.releaseMs} ms). {results.rehearsal.delivery.tips.join(' ')}</p>
            <p className="font-mono text-[11px]">{results.rehearsal.syllables.slice(0, 16).map((s) => `${s.word ?? `#${s.index + 1}`}:${s.offsetMs === undefined ? '—' : `${s.offsetMs > 0 ? '+' : ''}${s.offsetMs}ms`}`).join('  ')}</p>
            <button type="button" className={ghost} onClick={() => void loopLine()}>▶ Count-in + loop this line</button>
          </Section>

          <Section title="3 · Range translator">
            <p>{results.range.fromLabel} → {results.range.toLabel}. {results.range.note}</p>
          </Section>

          <Section title="4–5 · Harmony, ad-libs & kept backups (lead = replace, backups = keep)">
            {parts.length === 0 && <p>No parts classified — try a cleaner vocal stem.</p>}
            <ul className="space-y-1.5">
              {parts.map((part) => (
                <li key={part.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-foreground/10 bg-background/40 px-2 py-1.5">
                  <span className="font-black">{part.kind}</span>
                  <span className="font-mono text-[11px] text-foreground/50">{part.from.toFixed(1)}–{part.to.toFixed(1)}s</span>
                  <span className="min-w-0 flex-1">{part.reading} <span className="text-foreground/45">({part.confidence})</span></span>
                  <label className="flex items-center gap-1 font-bold">
                    <input type="checkbox" checked={part.keep} onChange={(e) => void updatePart(part.id, { keep: e.target.checked })} />
                    {part.kind === 'lead' ? 'keep AI lead' : 'keep exact AI part'}
                  </label>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={part.muted} onChange={(e) => void updatePart(part.id, { muted: e.target.checked })} /> mute</label>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={part.solo} onChange={(e) => void updatePart(part.id, { solo: e.target.checked })} /> solo</label>
                  <label className="flex items-center gap-1">{part.levelOffsetDb}dB
                    <input type="range" min={-18} max={6} step={1} value={part.levelOffsetDb} aria-label={`${part.kind} level`}
                      onChange={(e) => void updatePart(part.id, { levelOffsetDb: Number(e.target.value) })} className="w-16 accent-[var(--color-secondary)]" />
                  </label>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={part.recordOwn} onChange={(e) => void updatePart(part.id, { recordOwn: e.target.checked })} /> record mine instead</label>
                </li>
              ))}
            </ul>
            <button type="button" className={btn} onClick={() => void exportKept()}>Download kept-backups layer (WAV)</button>
            <p className="text-foreground/50">Export = your lead + kept backups + instrumental. Kept regions are exact slices of your upload; from one mixed stem lead bleed can remain where voices overlap — a separate backup stem is perfectly clean. Keep only parts from songs you hold rights to.</p>
          </Section>

          <Section title="6 · Breath & stamina">
            <p>Longest phrase {results.breath.longestPhraseSeconds.toFixed(1)}s · stamina score {results.breath.staminaScore}/100. {results.breath.tips.join(' ')}</p>
            <ul className="list-disc pl-4">{results.breath.warmup.map((w) => <li key={w}>{w}</li>)}</ul>
          </Section>

          <Section title="7 · Preset pack (settings only, no audio)">
            <div className="flex flex-wrap gap-2">
              <button type="button" className={ghost} onClick={() => void exportPack()}>Export per-line preset pack</button>
              <button type="button" className={ghost} onClick={() => packInput.current?.click()}>Import a pack</button>
            </div>
          </Section>

          <Section title="9 · Take director · 10 · Voice health">
            {results.comp.length ? <ul className="list-disc pl-4">{results.comp.map((c) => <li key={c}>{c}</li>)}</ul>
              : <p>Upload a take and I'll comp the best syllables with reasons.</p>}
            <p>Voice load {results.health.loadScore}/100 ({results.health.level}){results.health.restMinutes ? ` · rest ~${results.health.restMinutes} min` : ''}. {results.health.warnings.join(' ')}</p>
          </Section>

          <Section title={`🔬 Song dissection — ${results.assessment.bpm} BPM · ${results.assessment.keyLabel}`}>
            <p>{results.assessment.sections.map((s) => `${s.label} ${s.from.toFixed(0)}s (${s.energy}%)`).join(' → ')}</p>
            <p>Genre fit: {results.assessment.genreFit.map((g) => `${g.genre} ${g.fit}%`).join(' · ')}</p>
            <p>Originality {results.assessment.originality.score}/100 — {results.assessment.originality.reading}</p>
            {results.assessment.lyrics && <p>{results.assessment.lyrics.reading}</p>}
            <ul className="list-disc pl-4">
              {results.assessment.tips.map((tip) => <li key={tip.text}>{tip.at !== undefined ? `@${tip.at.toFixed(0)}s ` : ''}<strong>{tip.kind}:</strong> {tip.text}</li>)}
            </ul>
            <pre className="whitespace-pre-wrap rounded-xl bg-background/60 p-2 font-mono text-[11px]">{results.assessment.nextSongBrief}</pre>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={ghost} onClick={() => download(`${title}-assessment.txt`, `${results.assessment.card}\n\n${results.assessment.nextSongBrief}`)}>Download assessment card</button>
            </div>
            <p className="text-foreground/50">{results.evolution.join(' ')}</p>
          </Section>
        </div>
      )}

      <div className="mt-3">
        <Section title={`🎨 Artist Memory / World — ${memory.songs.length} songs (local, no training)`}>
          <p>{memory.songs.length ? memory.songs.map((s) => `${s.title} (${s.source})`).join(' · ') : 'Import your catalog so Fret knows your music, artwork, lyrics and themes — then suggests next songs that fit your world without repeating it.'}</p>
          <div className="flex flex-wrap items-center gap-2">
            <select value={importSource} onChange={(e) => setImportSource(e.target.value as typeof importSource)} aria-label="Import source"
              className="rounded-xl border border-foreground/15 bg-background px-2 py-1 text-xs text-foreground">
              <option value="spotify">Spotify (API JSON)</option>
              <option value="bandlab">BandLab (export JSON/CSV)</option>
              <option value="distrokid">DistroKid (CSV export)</option>
            </select>
            <span className="text-foreground/50">Guided export / legal API only — no credentials, no lyric scraping.</span>
          </div>
          <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={3}
            placeholder={importSource === 'distrokid' ? 'title,isrc,release date\nMorra Mala,…' : '{"items":[…]}'}
            className="w-full rounded-xl border border-foreground/15 bg-background px-2 py-1 font-mono text-[11px] text-foreground" />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={ghost} disabled={!importText.trim()} onClick={() => void parseImport()}>Preview import</button>
            {previewImport && <button type="button" className={btn} onClick={() => void approve()}>Approve {previewImport.songs.length} songs ({previewImport.duplicatesMerged} dupes merged)</button>}
            <button type="button" className={ghost} disabled={!memory.songs.length} onClick={() => void direction()}>Fret: next-song direction + album gaps</button>
            <button type="button" className={ghost} disabled={!memory.songs.length} onClick={() => download('artist-memory.json', JSON.stringify(memory, null, 2), 'application/json')}>Export memory</button>
            <button type="button" className={ghost} disabled={!memory.songs.length} onClick={() => { saveMemory({ ...memory, songs: [] }); setMemoryNote('Artist Memory deleted from this browser.') }}>Delete memory</button>
          </div>
          {previewImport && <p>Preview: {previewImport.songs.map((s) => s.title).join(' · ')}</p>}
          {memoryNote && <pre className="whitespace-pre-wrap rounded-xl bg-background/60 p-2 font-mono text-[11px]">{memoryNote}</pre>}
        </Section>
      </div>
    </section>
  )
}
