export const SING_STEPS = ['Write', 'Make it in Suno', 'Add the files', 'Check your mic', 'Sing', 'Export'] as const
export type SingStep = 0 | 1 | 2 | 3 | 4 | 5

/** Where you are on the way from an idea to a finished song. Steps you can go to are buttons. */
export function SingSteps({ now, done, onGo }: { now: SingStep; done: (step: number) => boolean; onGo?: (step: SingStep) => void }) {
  return (
    <nav aria-label="Steps" className="w-full">
      <ol className="flex gap-1.5">
        {SING_STEPS.map((name, index) => {
          const current = index === now
          const finished = !current && done(index)
          return (
            <li key={name} className={`min-w-0 ${current ? 'flex-[3] sm:flex-1' : 'flex-1'}`}>
              <button type="button" disabled={!onGo} onClick={() => onGo?.(index as SingStep)} aria-current={current ? 'step' : undefined} aria-label={`${name}${finished ? ', done' : ''}`} className="group block w-full text-left disabled:cursor-default">
                <span className={`block h-1.5 rounded-full transition-colors ${current ? 'bg-primary' : finished ? 'bg-primary/45' : 'bg-foreground/15'}`} />
                <span className={`mt-2 truncate text-sm font-semibold ${current ? 'block text-foreground' : 'hidden text-foreground/55 group-enabled:group-hover:text-foreground sm:block'}`}>{finished ? '✓ ' : ''}{name}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
