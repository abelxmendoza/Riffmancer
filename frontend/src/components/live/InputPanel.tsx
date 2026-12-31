import { VisualSelect } from '../ui/VisualSelect'
import { useEffect, useRef, useState } from 'react'
import {
  BASS_PRESETS, clampGain, feedbackRisk, latencyVerdict, loadInputSettings,
  saveInputSettings, VOCAL_INPUT_PRESETS, type InputSettings,
} from '../../live/input'
import type { InputDevice, InputMonitor } from '../../live/engine/InputMonitor'

/**
 * "Your instrument" panel: monitor a real bass or mic through Riffmancer while
 * the band plays. The Tone-based monitor engine loads lazily on first enable.
 */
export function InputPanel({ bpm }: { bpm: number }) {
  const [settings, setSettings] = useState<InputSettings>(() => loadInputSettings())
  const [devices, setDevices] = useState<InputDevice[]>([])
  const [deviceId, setDeviceId] = useState<string>('')
  const [monitoring, setMonitoring] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string>()
  const [latencyMs, setLatencyMs] = useState<number | undefined>()
  const [level, setLevel] = useState(0)
  const monitorRef = useRef<InputMonitor | null>(null)
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  useEffect(() => { saveInputSettings(settings) }, [settings])
  useEffect(() => () => { monitorRef.current?.dispose(); monitorRef.current = null }, [])

  useEffect(() => {
    if (monitoring) monitorRef.current?.applySettings(settings, bpm)
  }, [settings, bpm, monitoring])

  useEffect(() => {
    if (!monitoring) { setLevel(0); return }
    const timer = window.setInterval(() => setLevel(monitorRef.current?.level() ?? 0), 80)
    return () => window.clearInterval(timer)
  }, [monitoring])

  const patch = (next: Partial<InputSettings>) => setSettings((current) => ({ ...current, ...next }))

  const enable = async () => {
    setStarting(true)
    setError(undefined)
    try {
      if (!monitorRef.current) {
        const { InputMonitor: Monitor } = await import('../../live/engine/InputMonitor')
        monitorRef.current = new Monitor()
      }
      const { latencyMs: estimate } = await monitorRef.current.start(settingsRef.current, bpm, deviceId || undefined)
      setLatencyMs(estimate)
      setMonitoring(true)
      const { InputMonitor: Monitor } = await import('../../live/engine/InputMonitor')
      setDevices(await Monitor.listDevices())
    } catch (reason) {
      setMonitoring(false)
      setError(reason instanceof Error ? reason.message : 'Live input could not start.')
    } finally {
      setStarting(false)
    }
  }

  const disable = () => {
    monitorRef.current?.stop()
    setMonitoring(false)
  }

  const risk = feedbackRisk(settings, monitoring)

  return (
    <section className="rounded-3xl border border-foreground/10 bg-surface p-5">
      <h2 className="text-sm font-black uppercase tracking-wider text-foreground">Your instrument</h2>
      <p className="mt-2 text-sm leading-6 text-foreground/50">
        Plug a bass or mic into your audio interface and hear it through Riffmancer while the band plays.
      </p>

      {error && <p role="alert" className="mt-3 rounded-2xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm leading-6 text-red-200">{error}</p>}
      {risk && (
        <p role="alert" className="mt-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm leading-6 text-amber-200">
          <strong>Feedback risk:</strong> you are monitoring through speakers in the same room. Use headphones, or keep the volume low and the mic away from the speaker.
        </p>
      )}

      <div className="mt-4 flex gap-2">
        {(['bass', 'vocal'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={settings.kind === kind}
            onClick={() => patch({ kind })}
            className={`rounded-full px-4 py-2 text-xs font-black uppercase tracking-wider ${settings.kind === kind ? 'bg-primary text-background' : 'border border-foreground/20 text-foreground/60'}`}
          >
            {kind === 'bass' ? 'Bass' : 'Mic'}
          </button>
        ))}
        <button
          type="button"
          onClick={() => (monitoring ? disable() : void enable())}
          disabled={starting}
          className={`ml-auto rounded-full px-4 py-2 text-xs font-black uppercase tracking-wider transition disabled:opacity-50 ${monitoring ? 'border border-red-400/50 text-red-200' : 'bg-primary text-background hover:bg-secondary'}`}
        >
          {starting ? 'Opening…' : monitoring ? 'Stop input' : 'Enable input'}
        </button>
      </div>

      <div className="mt-4 space-y-3 text-sm">
        <label className="block">
          <span className="mb-1 block font-bold text-foreground/60">Input device</span>
          <VisualSelect art="device" value={deviceId} onChange={(event) => setDeviceId(event.target.value)} className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-foreground">
            <option value="">Default input</option>
            {devices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
          </VisualSelect>
          {devices.length === 0 && <span className="mt-1 block text-xs text-foreground/45">Device names appear after you enable input once (browser permission).</span>}
        </label>

        {settings.kind === 'bass' ? (
          <label className="block">
            <span className="mb-1 block font-bold text-foreground/60">Bass preset</span>
            <VisualSelect art="instrument" value={settings.bassPresetId} onChange={(event) => patch({ bassPresetId: event.target.value })} className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-foreground">
              {BASS_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
            </VisualSelect>
            <span className="mt-1 block text-xs leading-5 text-foreground/45">{BASS_PRESETS.find((preset) => preset.id === settings.bassPresetId)?.description}</span>
          </label>
        ) : (
          <label className="block">
            <span className="mb-1 block font-bold text-foreground/60">Vocal preset (Studio chains)</span>
            <VisualSelect art="vocal" value={settings.vocalPresetId} onChange={(event) => patch({ vocalPresetId: event.target.value })} className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-foreground">
              {VOCAL_INPUT_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
            </VisualSelect>
            <span className="mt-1 block text-xs leading-5 text-foreground/45">{VOCAL_INPUT_PRESETS.find((preset) => preset.id === settings.vocalPresetId)?.description}</span>
          </label>
        )}

        <label className="block">
          <span className="mb-1 block font-bold text-foreground/60">Input gain</span>
          <input
            type="range" min={0} max={2} step={0.01} value={settings.gain}
            aria-label="Input gain"
            onChange={(event) => patch({ gain: clampGain(Number(event.target.value)) })}
            className="w-full accent-[var(--color-primary)]"
          />
        </label>

        <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-background">
          <div className={`h-full transition-[width] duration-75 ${level > 0.9 ? 'bg-red-400' : 'bg-primary'}`} style={{ width: `${Math.round(level * 100)}%` }} />
        </div>

        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <label className="flex items-center gap-2 font-bold text-foreground/70">
            <input type="checkbox" checked={settings.headphones} onChange={(event) => patch({ headphones: event.target.checked })} className="h-5 w-5 accent-[var(--color-primary)]" />
            I'm on headphones
          </label>
          <label className="flex items-center gap-2 font-bold text-foreground/70">
            <input type="checkbox" checked={settings.fxBypass} onChange={(event) => patch({ fxBypass: event.target.checked })} className="h-5 w-5 accent-[var(--color-primary)]" />
            FX bypass (A/B)
          </label>
          <label className="flex items-center gap-2 font-bold text-foreground/70">
            <input type="checkbox" checked={settings.muted} onChange={(event) => patch({ muted: event.target.checked })} className="h-5 w-5 accent-[var(--color-primary)]" />
            Mute input
          </label>
        </div>

        {settings.kind === 'vocal' && (
          <label className="grid gap-1 text-sm font-bold text-foreground/70">
            Gated reverb send: {Math.round(settings.gatedReverb * 100)}%
            <input
              type="range" min={0} max={100} value={Math.round(settings.gatedReverb * 100)}
              onChange={(event) => patch({ gatedReverb: Number(event.target.value) / 100 })}
              className="w-full accent-[var(--color-primary)]"
            />
            <span className="text-xs font-normal text-foreground/50">Big room that chops off instead of fading — batcave vocal. FX bypass kills it for A/B.</span>
          </label>
        )}

        {monitoring && <p className="text-xs leading-5 text-foreground/50">{latencyVerdict(latencyMs)}</p>}
      </div>
    </section>
  )
}
