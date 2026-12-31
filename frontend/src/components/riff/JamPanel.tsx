import { VisualSelect } from '../ui/VisualSelect'
import { setCurrentGenre, startingGenre } from '../../lib/currentGenre'
import { useCallback, useEffect, useRef, useState } from 'react'
import { GENRES, getGenre } from '../../beatmaker/genres'
import { noteName } from '../../beatmaker/theory'
import { registerJamHandler, type JamRequest } from '../../jam/bus'
import type { JamInstrument } from '../../jam/listen'
import type { JamSession, JamSettings, JamStatus } from '../../jam/session'
import { BandStagePanel } from '../stage/BandStage'

const INSTRUMENTS: { id: JamInstrument; label: string }[] = [
  { id: 'bass', label: 'Bass' },
  { id: 'guitar', label: 'Guitar' },
  { id: 'keys', label: 'Keys' },
  { id: 'other', label: 'Something else' },
]
const MAIN_GENRES = ['post-punk', 'metal', 'punk', 'drum-and-bass', 'reggaeton']
const PC = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const SETTINGS_KEY = 'riffmancer:jam'

function loadSettings(): JamSettings {
  const fallback: JamSettings = { instrument: 'bass', genreId: 'post-punk', drums: true, harmony: true, monitor: false }
  try {
    const saved = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<JamSettings>
    // The song you're working on sets the style; your other jam settings stay as you left them.
    return { ...fallback, ...saved, genreId: startingGenre(GENRES, saved.genreId ?? fallback.genreId), deviceId: saved.deviceId }
  } catch {
    return fallback
  }
}

/**
 * Jam with Fret: play your instrument and a band joins in. It listens for the tempo, the one, the
 * key and your riff's roots, then plays drums and chords (or bass) with you and keeps following.
 */
export function JamPanel() {
  const [settings, setSettings] = useState<JamSettings>(loadSettings)
  const [status, setStatus] = useState<JamStatus>({ phase: 'off', heard: 0, energy: 1, said: '' })
  const [error, setError] = useState('')
  const [devices, setDevices] = useState<{ deviceId: string; label: string }[]>([])
  const sessionRef = useRef<JamSession | undefined>(undefined)
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  useEffect(() => {
    try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)) } catch { /* private mode */ }
    sessionRef.current?.update(settings)
  }, [settings])

  useEffect(() => () => { sessionRef.current?.dispose() }, [])

  const listDevices = useCallback(async () => {
    const all = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) ?? []
    setDevices(all.filter((device) => device.kind === 'audioinput').map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Input ${index + 1}` })))
  }, [])

  const start = useCallback(async (overrides: Partial<JamSettings> = {}) => {
    setError('')
    const next = { ...settingsRef.current, ...overrides }
    setSettings(next)
    if (sessionRef.current && sessionRef.current !== undefined && status.phase !== 'off') { sessionRef.current.update(next); sessionRef.current.listen(); return }
    try {
      const { JamSession } = await import('../../jam/session')
      sessionRef.current?.dispose()
      const session = new JamSession(next, setStatus)
      sessionRef.current = session
      await session.start()
      void listDevices()
    } catch (problem) {
      sessionRef.current?.dispose()
      sessionRef.current = undefined
      setError(problem instanceof Error ? problem.message : 'Couldn\'t start the jam.')
    }
  }, [listDevices, status.phase])

  const stop = useCallback(() => sessionRef.current?.stop(), [])

  const startRef = useRef(start)
  startRef.current = start
  useEffect(() => registerJamHandler((request: JamRequest) => {
    if (request.type === 'stop') { sessionRef.current?.stop(); return }
    if (request.type === 'again') { if (sessionRef.current) sessionRef.current.listen(); else void startRef.current(); return }
    const overrides: Partial<JamSettings> = {}
    if (request.instrument) overrides.instrument = request.instrument
    if (request.genre) overrides.genreId = request.genre
    if (request.drums !== undefined) overrides.drums = request.drums
    if (request.harmony !== undefined) overrides.harmony = request.harmony
    document.getElementById('jam')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    void startRef.current(overrides)
  }), [])

  const change = (patch: Partial<JamSettings>) => setSettings((current) => ({ ...current, ...patch }))
  const on = status.phase !== 'off'
  const harmonyName = settings.instrument === 'bass' ? 'Guitar' : 'Bass'
  const groove = status.groove
  const genreOptions = [...MAIN_GENRES.map(getGenre), ...GENRES.filter((genre) => !MAIN_GENRES.includes(genre.id))]

  return (
    <section id="jam" aria-labelledby="jam-title" className="rounded-3xl border border-primary/30 bg-surface p-5" data-testid="jam-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="jam-title" className="font-display text-2xl font-black uppercase text-foreground">Jam with Fret</h2>
          <p className="mt-1 max-w-xl text-sm leading-6 text-foreground/60">Play your instrument and a band joins you. Fret listens for your tempo, your one and your riff, then plays drums and {harmonyName.toLowerCase()} with you, and follows when you change it up.</p>
        </div>
        {on ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => sessionRef.current?.listen()} className="rounded-full border border-foreground/20 px-4 py-2 text-sm font-black text-foreground/80 hover:border-primary">Listen again</button>
            <button type="button" onClick={stop} className="rounded-full bg-foreground/10 px-4 py-2 text-sm font-black text-foreground">Stop</button>
          </div>
        ) : (
          <button type="button" onClick={() => void start()} className="rounded-full bg-primary px-5 py-3 text-sm font-black uppercase tracking-wider text-background hover:brightness-110">🎸 Start jamming</button>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <fieldset>
          <legend className="text-xs font-black uppercase tracking-wider text-foreground/50">I'm playing</legend>
          <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="I'm playing">
            {INSTRUMENTS.map((item) => (
              <button key={item.id} type="button" role="radio" aria-checked={settings.instrument === item.id} onClick={() => change({ instrument: item.id })}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${settings.instrument === item.id ? 'bg-primary text-background' : 'bg-foreground/5 text-foreground/70 hover:text-foreground'}`}>
                {item.label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-2">
          <label className="text-xs font-black uppercase tracking-wider text-foreground/50">
            Style
            <VisualSelect art="genre" value={settings.genreId} onChange={(event) => { setCurrentGenre(event.target.value); change({ genreId: event.target.value }) }} className="mt-1 block w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm normal-case tracking-normal text-foreground">
              {genreOptions.map((genre) => <option key={genre.id} value={genre.id}>{genre.name}</option>)}
            </VisualSelect>
          </label>
        </div>
        <fieldset>
          <legend className="text-xs font-black uppercase tracking-wider text-foreground/50">The band plays</legend>
          <div className="mt-2 flex flex-wrap gap-3 text-sm text-foreground/80">
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.drums} onChange={(event) => change({ drums: event.target.checked })} /> Drums</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={settings.harmony} onChange={(event) => change({ harmony: event.target.checked })} /> {harmonyName}</label>
          </div>
        </fieldset>
        <div className="grid gap-2 text-sm text-foreground/80">
          {devices.length > 1 && (
            <label className="text-xs font-black uppercase tracking-wider text-foreground/50">
              Input
              <VisualSelect art="genre" value={settings.deviceId ?? ''} onChange={(event) => change({ deviceId: event.target.value || undefined })} className="mt-1 block w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm normal-case tracking-normal text-foreground">
                <option value="">Default input</option>
                {devices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
              </VisualSelect>
            </label>
          )}
          <label className="flex items-center gap-2"><input type="checkbox" checked={settings.monitor} onChange={(event) => change({ monitor: event.target.checked })} /> Hear my instrument through the app</label>
        </div>
      </div>

      {error && <p role="alert" className="alert-error mt-4">{error}</p>}

      {on && (
        <div className="mt-4 rounded-2xl border border-foreground/10 bg-background p-4" aria-live="polite" data-testid="jam-status">
          <p className="text-sm font-black text-foreground">{status.phase === 'listening' ? '👂 Listening…' : '🥁 Jamming'}</p>
          <p className="mt-1 text-sm text-foreground/70">{status.said}</p>
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-foreground/60">
            <div><dt className="inline font-bold">Notes heard: </dt><dd className="inline">{status.heard}</dd></div>
            {status.lastNote !== undefined && <div><dt className="inline font-bold">Last note: </dt><dd className="inline">{noteName(status.lastNote)}</dd></div>}
            {groove && <div><dt className="inline font-bold">Tempo: </dt><dd className="inline">{groove.bpm} BPM</dd></div>}
            {groove && <div><dt className="inline font-bold">Key: </dt><dd className="inline">{PC[groove.key.root]} {groove.key.scale}</dd></div>}
            {groove && <div><dt className="inline font-bold">Your loop: </dt><dd className="inline">{groove.roots.map((root) => PC[root]).join(' · ')}</dd></div>}
          </dl>
        </div>
      )}
      <p className="mt-3 text-xs text-foreground/45">Use headphones or plug into an audio interface, so the mic doesn't hear the band. Start each riff on the one, and loop it 2 or 3 times.</p>
      {on && <div className="mt-4"><BandStagePanel title="Your band" /></div>}
    </section>
  )
}
