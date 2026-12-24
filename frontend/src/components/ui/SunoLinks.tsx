export const SUNO_URL = 'https://suno.com/create'
export const SUNO_STUDIO_URL = 'https://suno.com/studio'

const LINK = 'inline-flex min-h-10 items-center font-bold text-primary underline underline-offset-4 hover:text-secondary'

/** The two ways out to Suno, always the same words in the same order. Both open in a new tab. */
export function SunoLinks({ className = '' }: { className?: string }) {
  return (
    <p className={`flex flex-wrap gap-x-6 text-sm ${className}`}>
      <a href={SUNO_URL} target="_blank" rel="noreferrer" className={LINK}>Open Suno<span className="sr-only"> (new tab)</span></a>
      <a href={SUNO_STUDIO_URL} target="_blank" rel="noreferrer" className={LINK}>Open Suno Studio<span className="sr-only"> (new tab)</span></a>
    </p>
  )
}
