import { useEffect, useState } from 'react'
import { UseYourAiLink } from '../ui/AskAi'
import { probeLive, type LiveState } from '../../assistant/live'

let probe: Promise<boolean> | undefined

/** Whether Fret has a live AI model behind him. Asked once per visit. */
export function useFretLive(): LiveState {
  const [live, setLive] = useState<LiveState>('checking')
  useEffect(() => {
    let gone = false
    void (probe ??= probeLive()).then((ok) => { if (!gone) setLive(ok ? 'live' : 'offline') })
    return () => { gone = true }
  }, [])
  return live
}

/** Says plainly that Fret isn't running on an AI model. Goes away by itself once live AI is switched on. */
export function AiNotice({ live, className = '' }: { live: LiveState; className?: string }) {
  if (live !== 'offline') return null
  return (
    <p role="note" aria-label="About Fret" data-testid="ai-notice" className={`text-sm leading-6 text-foreground/80 ${className}`}>
      <strong className="font-black text-amber-300">Fret isn’t connected to an AI model right now.</strong>{' '}
      He follows built-in rules, so he knows a set list of requests and his lyric ideas are basic.{' '}
      <UseYourAiLink className="font-bold text-foreground underline underline-offset-4">Use your own AI with Riffmancer</UseYourAiLink>
    </p>
  )
}
