import { useEffect, useRef, useState } from 'react'
import { openRecorder } from '../../assistant/bus'
import { formatTime } from '../../lib/format'
import { getTakes, ingestTake, openProjectInStemLab, subscribeTakes, type RecordedTake } from '../../takes/store'
import { PauseIcon, PlayIcon } from '../Icons'
import { StatusBadge } from './StatusBadge'

/**
 * Practice Take Comparison panel: lets musicians A/B audition two takes side-by-side,
 * compare timing/tone, and promote a take into the local project library.
 */
export function TakeComparisonPanel() {
  const [takes, setTakes] = useState<RecordedTake[]>(getTakes)
  const [slotA, setSlotA] = useState<string>('')
  const [slotB, setSlotB] = useState<string>('')
  const [playingSlot, setPlayingSlot] = useState<'A' | 'B' | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => subscribeTakes(() => setTakes(getTakes())), [])

  useEffect(() => {
    if (takes.length > 0 && !takes.some((item) => item.id === slotA)) {
      setSlotA(takes[0].id)
    }
    if (takes.length > 1 && !takes.some((item) => item.id === slotB)) {
      setSlotB(takes[1].id)
    }
  }, [takes, slotA, slotB])

  useEffect(() => () => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
    }
  }, [])

  const takeA = takes.find((item) => item.id === slotA)
  const takeB = takes.find((item) => item.id === slotB)

  const audition = (slot: 'A' | 'B', take?: RecordedTake) => {
    if (!take?.url) return
    if (playingSlot === slot) {
      audioRef.current?.pause()
      setPlayingSlot(null)
      return
    }
    if (!audioRef.current) {
      const el = new Audio()
      el.addEventListener('ended', () => setPlayingSlot(null))
      audioRef.current = el
    }
    audioRef.current.pause()
    audioRef.current.src = take.url
    audioRef.current.currentTime = 0
    setPlayingSlot(slot)
    void audioRef.current.play().catch(() => setPlayingSlot(null))
  }

  return (
    <section aria-label="Take comparison" className="rounded-2xl border border-foreground/10 bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-black text-foreground">Takes &amp; A/B comparison</h3>
          <StatusBadge status="ready-locally" />
        </div>
        <button
          type="button"
          onClick={openRecorder}
          className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-[11px] font-bold text-primary transition hover:bg-primary hover:text-background"
        >
          Record new take
        </button>
      </div>

      {takes.length === 0 ? (
        <p className="mt-2 text-xs leading-5 text-foreground/55">
          No takes recorded yet. Record your microphone or band mix against the active loop using the Recorder dock, then A/B compare takes here and promote the best one.
        </p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {([['A', takeA, slotA, setSlotA], ['B', takeB, slotB, setSlotB]] as const).map(([label, take, selectedId, setSelected]) => {
            const project = take && 'project' in take.ingest ? take.ingest.project : undefined
            return (
              <div key={label} className="rounded-xl border border-foreground/10 bg-background/60 p-3">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-primary/15 px-2 py-0.5 font-mono text-xs font-black text-primary">Take {label}</span>
                  <select
                    aria-label={`Select Take ${label}`}
                    value={selectedId}
                    onChange={(event) => setSelected(event.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-foreground/15 bg-surface px-2 py-1 text-xs text-foreground"
                  >
                    <option value="">Choose a take…</option>
                    {takes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({formatTime(item.durationSeconds)})
                      </option>
                    ))}
                  </select>
                </div>

                {take && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => audition(label, take)}
                      aria-label={playingSlot === label ? `Pause Take ${label}` : `Play Take ${label}`}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        playingSlot === label
                          ? 'bg-primary text-background'
                          : 'border border-foreground/15 text-foreground/80 hover:border-primary hover:text-primary'
                      }`}
                    >
                      {playingSlot === label ? <PauseIcon className="h-3 w-3" /> : <PlayIcon className="h-3 w-3" />}
                      {playingSlot === label ? 'Stop' : `Audition ${label}`}
                    </button>
                    {!project ? (
                      <button
                        type="button"
                        onClick={() => void ingestTake(take.id)}
                        className="rounded-full border border-primary/40 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary hover:text-background"
                      >
                        Promote to project
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openProjectInStemLab(project.id)}
                        className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold text-background"
                      >
                        Open project →
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
