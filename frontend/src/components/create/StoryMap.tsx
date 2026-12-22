import { useEffect, useState } from 'react'
import type { SongStory } from '../../song/spec'
import { EMPTY_STORY, storyIsSet } from '../../song/story'

const FIELDS: { key: keyof SongStory; label: string; placeholder: string }[] = [
  { key: 'speaker', label: 'Who’s talking', placeholder: 'a night-shift nurse' },
  { key: 'listener', label: 'To whom', placeholder: 'her brother' },
  { key: 'turn', label: 'What changes by the last chorus', placeholder: 'she stops covering for him' },
]

/** Three short answers that give every section a job. Saved on the song. */
export function StoryMap({ story, onStory }: { story?: SongStory; onStory: (story: SongStory) => void }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<SongStory>(story ?? EMPTY_STORY)
  useEffect(() => { setDraft(story ?? EMPTY_STORY) }, [story])
  const set = storyIsSet(story)

  return (
    <div className="mt-2" data-testid="story-map">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-bold text-foreground/70 hover:text-foreground">
        🧭 {set ? 'Story' : 'Map the story'} {open ? '▴' : '▾'}
      </button>
      {open && (
        <form
          className="mt-2 grid gap-2 rounded-2xl border border-foreground/10 bg-background/50 p-3 sm:grid-cols-3"
          onSubmit={(event) => { event.preventDefault(); onStory(draft); setOpen(false) }}
        >
          {FIELDS.map((field) => (
            <label key={field.key} className="text-[10px] font-black uppercase tracking-wider text-foreground/45">
              {field.label}
              <input
                value={draft[field.key]}
                maxLength={120}
                placeholder={field.placeholder}
                onKeyDown={(event) => event.stopPropagation()}
                onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
                className="mt-1 block w-full rounded-xl border border-foreground/15 bg-transparent px-2.5 py-1.5 text-sm font-normal normal-case tracking-normal text-foreground placeholder:text-foreground/30 focus:border-primary focus:outline-none"
              />
            </label>
          ))}
          <div className="flex items-center gap-2 sm:col-span-3">
            <button type="submit" className="rounded-full bg-primary px-3 py-1 text-xs font-black text-background hover:bg-secondary">Save story</button>
            <span className="text-[11px] text-foreground/45">Each section then gets a one-line job, so the song moves instead of circling.</span>
          </div>
        </form>
      )}
    </div>
  )
}
