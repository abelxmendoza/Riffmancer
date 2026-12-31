import { useEffect, useState } from 'react'
import { SongMap, type MapSection, type Span } from '../ui/SongMap'

interface SongBarProps {
  /** Where the song is right now: the same clock the timeline's playhead uses. */
  getPosition: () => number
  duration: number
  sections: MapSection[]
  shape: readonly number[]
  loop?: Span
  onSeek: (seconds: number) => void
  disabled?: boolean
  /** How loud you hear the whole song, in dB (-60 is off). */
  volume: number
  onVolume: (db: number) => void
}

const SILENT = -60

/** Follows the song position at a steady rate, so the bar moves with the timeline without redrawing the whole Studio. */
function usePosition(getPosition: () => number) {
  const [seconds, setSeconds] = useState(() => getPosition())
  useEffect(() => {
    let frame = 0
    const tick = () => {
      const now = Math.round(getPosition() * 20) / 20
      setSeconds((last) => (last === now ? last : now))
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [getPosition])
  return seconds
}

export const volumeLabel = (db: number) => (db <= SILENT ? 'Off' : `${Math.round(((10 ** (db / 20)) * 100))}%`)

/** The whole song as one bar: click or drag anywhere to go there, click a part's name to jump to it. Plus the song's volume. */
export function SongBar({ getPosition, duration, sections, shape, loop, onSeek, disabled, volume, onVolume }: SongBarProps) {
  const seconds = usePosition(getPosition)
  // Without a loudness outline the bar still needs something to click on.
  const outline = shape.length ? shape : [0.35]
  return (
    <div className="flex w-full flex-wrap items-end gap-x-4 gap-y-2" data-testid="song-bar">
      <div className="min-w-0 flex-1 basis-80">
        {duration > 0 ? <SongMap seconds={Math.min(seconds, duration)} duration={duration} sections={sections} shape={outline} loop={loop} onSeek={onSeek} disabled={disabled} /> : <p className="pb-2 text-xs text-foreground/45">Add a song and its parts show here: click anywhere to play from there.</p>}
      </div>
      <label className="flex shrink-0 items-center gap-2 pb-2 text-[11px] font-bold uppercase tracking-wider text-foreground/55" title="How loud you hear the whole song. Your exports aren't affected.">
        <button type="button" onClick={() => onVolume(volume <= SILENT ? 0 : SILENT)} aria-label={volume <= SILENT ? 'Unmute the song' : 'Mute the song'} className="text-base leading-none text-foreground/70 hover:text-foreground">{volume <= SILENT ? '🔇' : volume < -18 ? '🔈' : '🔊'}</button>
        Volume
        <input type="range" min={SILENT} max={6} step={1} value={volume} onChange={(event) => onVolume(Number(event.target.value))} aria-label="Song volume" aria-valuetext={volumeLabel(volume)} className="w-28 accent-[var(--color-primary)]" />
        <span className="w-9 text-right font-mono normal-case tracking-normal text-foreground/70">{volumeLabel(volume)}</span>
      </label>
    </div>
  )
}
