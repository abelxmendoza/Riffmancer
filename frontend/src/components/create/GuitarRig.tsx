import { VisualSelect } from '../ui/VisualSelect'
import type { SongEdit } from '../../song/edit'
import { AMPS, defaultAmpFor, getAmp, getGuitarTuning, GUITAR_TUNINGS } from '../../song/guitar'
import type { SongSpec } from '../../song/spec'
import { NOTE_NAMES } from '../../beatmaker/theory'

const tuningName = (name: string) => { const short = name.replace(/^Guitar, /, ''); return short.charAt(0).toUpperCase() + short.slice(1) }
const stringNames = (strings: number[]) => strings.map((midi) => NOTE_NAMES[midi % 12]).join(' ')

/** The electric guitar: pick a tuning and an amp, and the chords move onto a guitar voiced for it. */
export function GuitarRig({ song, onEdit }: { song: SongSpec; onEdit: (edit: SongEdit, note: string) => void }) {
  const on = Boolean(song.guitar) && /guitar/.test(song.sounds.chords.sample ?? '')
  const tuning = getGuitarTuning(song.guitar?.tuning)
  const amp = getAmp(song.guitar?.amp ?? defaultAmpFor(song.genreId))
  return (
    <div className="mt-4 rounded-2xl border border-foreground/10 bg-background/40 p-3" data-testid="guitar-rig">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-secondary">Electric guitar</h3>
        {!on && <button type="button" onClick={() => onEdit({ type: 'guitar' }, 'put the chords on an electric guitar')} className="rounded-full border border-primary/50 px-3 py-1 text-xs font-bold text-primary hover:bg-primary/10">Play the chords on guitar</button>}
      </div>
      <label className="mt-2 block">
        <span className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Tuning</span>
        <VisualSelect art="instrument" value={tuning.id} onChange={(event) => onEdit({ type: 'guitar', tuning: event.target.value }, 'retuned the guitar')} className="mt-1 w-full rounded-xl border border-foreground/10 bg-background px-2 py-1.5 text-sm text-foreground" aria-label="Guitar tuning">
          {GUITAR_TUNINGS.map((option) => <option key={option.id} value={option.id}>{tuningName(option.name)} · {stringNames(option.strings)}</option>)}
        </VisualSelect>
      </label>
      <div className="mt-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Amp">
        {AMPS.map((option) => (
          <button key={option.id} type="button" role="radio" aria-checked={on && amp.id === option.id} title={option.about} onClick={() => onEdit({ type: 'guitar', amp: option.id }, `put the guitar through the ${option.name.toLowerCase()} amp`)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold ${on && amp.id === option.id ? 'bg-primary text-background' : 'border border-foreground/15 text-foreground/65 hover:text-foreground'}`}>
            {option.name}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-foreground/50">{on ? `${amp.about} Chords are voiced for ${tuningName(tuning.name)}${amp.power ? ' as power chords' : ''}.` : 'Pick an amp or a tuning to put the chords on a real electric guitar.'}</p>
    </div>
  )
}
