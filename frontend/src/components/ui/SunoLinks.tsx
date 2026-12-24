import { tilt } from '../../lib/motion'
import { RecordArt, StemsArt } from '../art/Scenes'

export const SUNO_URL = 'https://suno.com/create'
export const SUNO_STUDIO_URL = 'https://suno.com/studio'
export const SUNO_PRICING_URL = 'https://suno.com/pricing'

const LINKS = [
  { href: SUNO_URL, name: 'Suno', does: 'Make the song', Art: RecordArt },
  { href: SUNO_STUDIO_URL, name: 'Suno Studio', does: 'Edit and split it', Art: StemsArt },
]

/**
 * The two ways out to Suno, always the same words in the same order. Both open in a new tab.
 * The pictures are ours: Suno's logo is its trademark, so it isn't used here.
 */
export function SunoLinks({ className = '' }: { className?: string }) {
  return (
    <div className={`grid max-w-xl grid-cols-2 gap-3 ${className}`}>
      {LINKS.map(({ href, name, does, Art }) => (
        <a key={href} href={href} target="_blank" rel="noreferrer" {...tilt} className="tilt group flex items-center gap-2 rounded-2xl border border-foreground/20 bg-background/60 p-2.5 hover:border-primary sm:gap-4 sm:pr-5">
          <span className="block h-12 w-12 shrink-0 sm:h-16 sm:w-16"><Art /></span>
          <span>
            <span className="block font-black leading-5 sm:text-lg sm:leading-6 text-foreground group-hover:text-primary"><span className="sr-only">Open </span>{name}<span className="sr-only"> (new tab)</span></span>
            <span className="block text-sm leading-6 text-foreground/70">{does}</span>
          </span>
          <svg viewBox="0 0 20 20" aria-hidden="true" className="ml-auto hidden h-5 w-5 shrink-0 sm:block fill-none stroke-foreground/50 stroke-2 group-hover:stroke-primary"><path d="M7 4h9v9M16 4 5 15" /></svg>
        </a>
      ))}
    </div>
  )
}
