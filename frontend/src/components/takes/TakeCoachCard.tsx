import type { VocalTakeReport } from '../../practice/vocalAnalyzer'
import type { VocalFxRecipe } from '../../practice/vocalFx'

/**
 * "How did I do?": a few plain tips about one take and a sound made for it.
 * Shared by Practice takes and Studio vocal clips. Everything is measured in the browser.
 */
export function TakeCoachCard({ report, takeName, appliedId, onApply, onClose }: {
  report: VocalTakeReport
  takeName: string
  appliedId?: string
  onApply?: (recipe: VocalFxRecipe) => void
  onClose?: () => void
}) {
  const [suggested, ...others] = report.recommendedFx
  return (
    <div role="region" aria-label="How you did" className="rounded-2xl border border-primary/25 bg-background/70 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-black uppercase tracking-[0.18em] text-primary">How you did · {takeName}</p>
        {onClose && <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 rounded-full px-1.5 text-foreground/45 hover:text-foreground">×</button>}
      </div>
      <ul className="mt-2 space-y-1.5 text-sm leading-5 text-foreground/80">
        {report.coachingTips.map((tip) => (
          <li key={tip} className="flex gap-2"><span aria-hidden="true" className="text-primary">•</span><span>{tip}</span></li>
        ))}
      </ul>
      {onApply && suggested && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-foreground/10 pt-3">
          <button
            type="button"
            onClick={() => onApply(suggested)}
            title={suggested.description}
            className={`rounded-full px-3 py-1.5 text-xs font-black ${appliedId === suggested.id ? 'bg-secondary text-background' : 'bg-primary text-background hover:bg-secondary'}`}
          >
            {appliedId === suggested.id ? '✓ Suggested sound on' : 'Apply suggested sound'}
          </button>
          <span className="text-[11px] text-foreground/50">{suggested.description}</span>
          {others.length > 0 && (
            <span className="flex w-full flex-wrap items-center gap-1.5 text-[11px] text-foreground/50">
              Or try:
              {others.map((recipe) => (
                <button key={recipe.id} type="button" onClick={() => onApply(recipe)} title={recipe.description} aria-pressed={appliedId === recipe.id}
                  className={`rounded-full border px-2 py-0.5 font-bold ${appliedId === recipe.id ? 'border-secondary text-secondary' : 'border-foreground/15 text-foreground/70 hover:text-foreground'}`}>
                  {recipe.label}
                </button>
              ))}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
