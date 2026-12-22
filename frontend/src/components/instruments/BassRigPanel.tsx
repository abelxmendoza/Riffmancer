import { BASS_AMPS, BASS_MODELS, defaultBassRigFor, getBassAmp, getBassModel } from '../../song/bassRig'
import type { SongEdit } from '../../song/edit'
import type { SongSpec } from '../../song/spec'

/** Pick a bass (by how it's built) and an amp; the recipe says why it sounds that way. */
export function BassRigPanel({ song, onEdit }: { song: SongSpec; onEdit: (edit: SongEdit, note: string) => void }) {
  const picked = Boolean(song.bassRig)
  const rig = song.bassRig ?? defaultBassRigFor(song.genreId)
  const model = getBassModel(rig.model)
  const amp = getBassAmp(rig.amp)
  return (
    <div className="space-y-4" data-testid="bass-rig">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-label="Bass">
        {BASS_MODELS.map((option) => {
          const on = picked && option.id === model.id
          return (
            <button key={option.id} type="button" role="radio" aria-checked={on} onClick={() => onEdit({ type: 'bass_rig', model: option.id }, `bass: ${option.name}`)}
              className={`rounded-2xl border p-3 text-left ${on ? 'border-primary bg-primary/10' : 'border-foreground/10 hover:border-foreground/30'}`}>
              <span className="block text-sm font-black text-foreground">{option.name}{option.strings === 5 && option.id !== 'synth' ? ' · low B' : ''}</span>
              <span className="mt-1 block text-[11px] leading-4 text-foreground/55">{option.goodFor}</span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Bass amp">
        {BASS_AMPS.map((option) => {
          const on = picked && option.id === amp.id
          return (
            <button key={option.id} type="button" role="radio" aria-checked={on} title={option.about} onClick={() => onEdit({ type: 'bass_rig', amp: option.id }, `bass amp: ${option.name}`)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold ${on ? 'bg-primary text-background' : 'border border-foreground/15 text-foreground/65 hover:text-foreground'}`}>
              {option.name}
            </button>
          )
        })}
      </div>
      <div className="rounded-2xl bg-background/50 p-3 text-sm leading-6 text-foreground/70">
        {picked ? (
          <>
            <p><strong className="text-foreground">{model.name} bass:</strong> {model.recipe}</p>
            <p><strong className="text-foreground">{amp.name}:</strong> {amp.about}</p>
          </>
        ) : (
          <p>Your song plays <strong className="text-foreground">{song.sounds.bass.name}</strong>. For this genre I'd start with a {model.name} bass through the {amp.name.toLowerCase()}. Tap a bass or an amp to put it on.</p>
        )}
      </div>
    </div>
  )
}
