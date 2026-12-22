import { useState } from 'react'
import { startFretRecording } from '../../assistant/bus'
import { deleteSavedSound, saveSound, savedSounds, snapshotOf, type SavedSound } from '../../assistant/soundChat'
import type { SongEdit } from '../../song/edit'
import type { SoundPart } from '../../song/sound'
import type { SongSpec } from '../../song/spec'

const LINK = 'rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/75 hover:border-primary/60 hover:text-foreground'

/** Drum shaping in one tap, the same edits Fret makes for "deeper kick" or "808 kick". */
const DRUM_TWEAKS: { label: string; target: string; tweaks?: string[]; source?: 'tr808' | 'acoustic' | 'synth' }[] = [
  { label: 'Deeper kick', target: 'kick', tweaks: ['deeper'] },
  { label: 'Tighter kick', target: 'kick', tweaks: ['shorter', 'punchier'] },
  { label: '808 kick', target: 'kick', source: 'tr808' },
  { label: 'Gunshot snare', target: 'snare', tweaks: ['gunshot'] },
  { label: 'Live snare', target: 'snare', source: 'acoustic' },
  { label: 'Shorter hats', target: 'hats', tweaks: ['shorter'] },
  { label: 'Trashy hats', target: 'hats', tweaks: ['trashy'] },
]

/**
 * The "change this one instrument" row under each Instruments tab: a different sound (the rest of
 * the band stays), drum shaping, your own sound or beatbox as the drums, and saved sounds.
 */
export function SoundTools({ song, part, onEdit }: { song: SongSpec; part: SoundPart; onEdit: (edit: SongEdit, said: string) => void }) {
  const name: string = part
  const [saved, setSaved] = useState<SavedSound[]>(() => savedSounds().filter((item) => item.part === part))
  const [naming, setNaming] = useState(false)
  const [label, setLabel] = useState('')

  const save = () => {
    const title = label.trim() || `${song.title} ${name}`
    saveSound({ ...snapshotOf(song, part), name: title, at: Date.now() })
    setSaved(savedSounds().filter((item) => item.part === part))
    setNaming(false)
    setLabel('')
  }
  const use = (item: SavedSound) => onEdit({ type: 'restore_sound', part, patch: item.patch, kit: item.kit, samples: item.samples, label: item.name }, `used my ${item.name}`)
  const remove = (item: SavedSound) => { deleteSavedSound(item.name, part); setSaved(savedSounds().filter((one) => one.part === part)) }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${LINK} border-primary/50 text-foreground`} onClick={() => onEdit({ type: 'next_sound', part }, `different ${name}`)}>
          ↻ Different {name} sound
        </button>
        {part === 'drums' && (
          <>
            <button type="button" className={LINK} onClick={() => startFretRecording('sound')}>● Record a sound for a drum</button>
            <button type="button" className={LINK} onClick={() => startFretRecording('beatbox')}>👄 Beatbox a beat</button>
          </>
        )}
        <button type="button" className={LINK} onClick={() => startFretRecording('fx')}>● Make my band sound like this</button>
        <button type="button" className={LINK} onClick={() => setNaming((open) => !open)}>💾 Save this {name} sound</button>
      </div>

      {part === 'drums' && (
        <div className="flex flex-wrap gap-2" aria-label="Shape one drum">
          {DRUM_TWEAKS.map((tweak) => (
            <button key={tweak.label} type="button" className={LINK}
              onClick={() => onEdit({ type: 'drum_voice', target: tweak.target, tweaks: tweak.tweaks, source: tweak.source }, tweak.label.toLowerCase())}>
              {tweak.label}
            </button>
          ))}
        </div>
      )}

      {naming && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); save() }}>
          <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder={`${song.title} ${name}`} aria-label="Name for this sound"
            className="min-w-48 flex-1 rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-sm" />
          <button type="submit" className="rounded-full bg-primary px-4 py-1.5 text-xs font-black text-background hover:bg-secondary">Save</button>
        </form>
      )}

      {saved.length > 0 && (
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-foreground/50">My {name} sounds (on this device)</p>
          <div className="flex flex-wrap gap-2">
            {saved.map((item) => (
              <span key={`${item.name}-${item.at}`} className="inline-flex items-center gap-1 rounded-full border border-foreground/15 pl-3 text-xs">
                <button type="button" className="font-bold text-foreground/80 hover:text-foreground" onClick={() => use(item)}>{item.name}</button>
                <button type="button" aria-label={`Delete ${item.name}`} className="px-2 py-1.5 text-foreground/40 hover:text-foreground" onClick={() => remove(item)}>×</button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
