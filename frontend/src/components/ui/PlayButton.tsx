import { PauseIcon, PlayIcon } from '../Icons'

/** The one play/stop button style, used by the song, the riff, the Studio and the Player. */
export function PlayButton({ playing, onClick, label, size = 'md', disabled }: { playing: boolean; onClick: () => void; label: string; size?: 'md' | 'lg'; disabled?: boolean }) {
  const box = size === 'lg' ? 'h-14 w-14' : 'h-12 w-12'
  const icon = size === 'lg' ? 'h-6 w-6' : 'h-5 w-5'
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={playing ? 'Stop' : label}
      className={`grid ${box} shrink-0 place-items-center rounded-full bg-primary text-background shadow-[0_0_30px_color-mix(in_oklab,var(--color-primary)_30%,transparent)] transition hover:bg-secondary disabled:opacity-40 disabled:shadow-none`}
    >
      {playing ? <PauseIcon className={icon} /> : <PlayIcon className={icon} />}
    </button>
  )
}

/** Small label above a page title. */
export const EYEBROW = 'text-[11px] font-black uppercase tracking-[0.25em] text-secondary'

/** Every page's main title. */
export const PAGE_TITLE = 'font-display text-3xl font-black uppercase leading-tight text-foreground sm:text-4xl'

/** Small label at the top of a card or panel ("Lyrics", "Visuals", "Your riff"). */
export const SECTION_LABEL = 'text-[11px] font-black uppercase tracking-[0.2em] text-foreground/55'
