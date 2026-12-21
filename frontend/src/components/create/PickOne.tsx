import { useEffect, useMemo, useState } from 'react'
import { tasteChoice, tasteVersions } from '../../song/taste'
import type { SongSpec } from '../../song/spec'

export type Side = 'a' | 'b'

interface Props {
  song: SongSpec
  playing: boolean
  /** Which version is playing in place of the song right now (undefined = the song itself). */
  hearing?: Side
  /** Plays a version in place of the song (starts playback if it's stopped); undefined goes back. */
  onHear: (version: SongSpec | undefined, side?: Side) => void
  /** Keeps a version as the next version of the song. */
  onKeep: (version: SongSpec, note: string) => void
}

/**
 * "Pick, don't tweak": two versions of the song, side by side. Hear each one, keep the one you
 * like, and the next question comes up. No knobs, no music words.
 */
export function PickOne({ song, playing, hearing, onHear, onKeep }: Props) {
  const [turn, setTurn] = useState(0)
  const [kept, setKept] = useState(0)
  // The versions belong to the song as it was when the question came up.
  const [base, setBase] = useState(song)
  useEffect(() => { if (!hearing) setBase(song) }, [song, hearing])
  const choice = useMemo(() => tasteChoice(base, turn), [base, turn])
  const versions = useMemo(() => tasteVersions(base, choice), [base, choice])

  const next = () => { onHear(undefined); setTurn((value) => value + 1) }
  const keep = (side: Side) => {
    const option = side === 'a' ? choice.a : choice.b
    onKeep(versions[side], `picked "${option.label.toLowerCase()}"`)
    onHear(undefined)
    setKept((value) => value + 1)
    setTurn((value) => value + 1)
  }

  return (
    <section aria-label="Pick one" className="rounded-3xl border border-secondary/30 bg-surface px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xs font-black uppercase tracking-wider text-secondary">👂 Pick one: no knobs, just your ears</h2>
        {kept > 0 && <p className="text-[11px] font-bold text-foreground/45">{kept} pick{kept === 1 ? '' : 's'} so far</p>}
      </div>
      <p className="mt-2 font-display text-lg font-black text-foreground">{choice.question}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {(['a', 'b'] as const).map((side) => {
          const option = side === 'a' ? choice.a : choice.b
          const on = hearing === side && playing
          return (
            <div key={side} className={`flex flex-col gap-2 rounded-2xl border p-3 ${on ? 'border-secondary bg-secondary/10' : 'border-foreground/10'}`}>
              <p className="text-sm font-black text-foreground"><span className="mr-1.5 text-secondary">{side.toUpperCase()}</span>{option.label}</p>
              <div className="flex gap-2">
                <button type="button" aria-pressed={on} onClick={() => onHear(on ? undefined : versions[side], side)}
                  className="flex-1 rounded-full border border-secondary/60 px-3 py-1.5 text-xs font-black text-secondary hover:bg-secondary hover:text-background">
                  {on ? '■ Back to mine' : `▶ Hear ${side.toUpperCase()}`}
                </button>
                <button type="button" onClick={() => keep(side)}
                  className="flex-1 rounded-full bg-primary px-3 py-1.5 text-xs font-black text-background hover:bg-secondary">✓ Keep {side.toUpperCase()}</button>
              </div>
            </div>
          )
        })}
      </div>
      <button type="button" onClick={next} className="mt-2 rounded-full px-3 py-1 text-[11px] font-bold text-foreground/55 hover:bg-foreground/5 hover:text-foreground">Neither, ask me something else →</button>
    </section>
  )
}
