import { useState } from 'react'
import { hrefFor } from '../../lib/route'
import type { RehearsalSong } from '../../rehearse/store'
import { askForSample, SAMPLE_TITLE } from '../../sample/sample'
import type { SongSpec } from '../../song/spec'

const SAYS = {
  home: { does: 'No Suno account needed. Sing it, or learn its bass, guitar, synth or drums.', button: 'Try a sample song' },
  studio: { does: 'Ready to sing, with the words and melody in place.', button: 'Try the sample song' },
  learn: { does: 'Bass, guitar, synth and drums, all written out and ready to play.', button: 'Try the sample song' },
  live: { does: 'The band plays it. You take whichever part you like.', button: 'Play the sample song' },
} as const

/** Opens the ready-made song on this page. From home it goes to Sing. */
export function SampleButton({ where, disabled, className = '', onReady, onBand }: { where: keyof typeof SAYS; disabled?: boolean; className?: string; /** On Learn. */ onReady?: (song: RehearsalSong) => void; /** On Live. */ onBand?: (song: SongSpec) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const open = async () => {
    setError(undefined)
    if (where === 'home' || where === 'studio') { askForSample(); window.location.hash = hrefFor('studio'); return }
    setBusy(true)
    try {
      const { learnSample, liveSample } = await import('../../sample/open')
      if (where === 'learn') onReady?.(await learnSample()); else onBand?.(await liveSample())
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Couldn’t open the sample song.') } finally { setBusy(false) }
  }
  return (
    <div className={`max-w-xl ${className}`}>
      <button type="button" disabled={disabled || busy} onClick={() => void open()} className={where === 'home' ? 'btn-primary disabled:opacity-50' : 'btn-outline disabled:opacity-50'}>{busy ? 'Opening it…' : SAYS[where].button}</button>
      <p className="mt-3 leading-7 text-foreground/70"><strong className="text-foreground">“{SAMPLE_TITLE}”.</strong> {SAYS[where].does}</p>
      {error && <p role="alert" className="mt-2 text-amber-300">{error}</p>}
    </div>
  )
}
