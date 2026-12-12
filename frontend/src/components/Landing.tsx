import { dispatchSongPrompt, openAssistant } from '../assistant/bus'
import { GENRES } from '../beatmaker/genres'
import { hrefFor, type Route } from '../lib/route'
import { FretBot } from './assistant/FretBot'

const STARTS: { route: Route; icon: string; title: string; body: string }[] = [
  { route: 'create', icon: '🎛️', title: 'Make a song', body: 'Tell Fret a genre or a vibe. You get a whole band, then change anything by asking.' },
  { route: 'riff', icon: '🎸', title: 'Record a riff', body: 'Play guitar, bass, keys or hum it. Get notes and tabs, a cleaner take and ideas for what comes next.' },
  { route: 'studio', icon: '🎤', title: 'Record vocals', body: 'Sing over your instrumental with vocal presets for your genre, then export the mix.' },
]

/** Home: what Riffmancer is, and three ways to start. */
export function Landing() {
  return (
    <div className="space-y-12 pb-16">
      <section className="relative overflow-hidden rounded-[2rem] border border-primary/20 bg-surface px-6 py-10 sm:px-12 sm:py-14">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)]">
          <div>
            <h1 className="font-display text-4xl font-black uppercase leading-[1.05] text-foreground sm:text-6xl">
              Raise riffs<br />from the <span className="text-primary">dead.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-foreground/70">Make songs, riffs and vocals by just asking. No production skills needed.</p>
          </div>
          <img src="/riffmancer-emblem.webp" width={480} height={480} alt="Riffmancer skull emblem made of musical notation" className="emblem order-first mx-auto w-full max-w-[480px] rounded-3xl lg:order-none shadow-[0_0_80px_color-mix(in_oklab,var(--color-primary)_18%,transparent)]" />
        </div>
        <div className="relative mt-8 grid gap-3 md:grid-cols-3">
          {STARTS.map((start, index) => (
            <a key={start.route} href={hrefFor(start.route)} className={`group rounded-3xl border p-5 transition ${index === 0 ? 'border-primary bg-primary text-background hover:bg-secondary hover:border-secondary' : 'border-primary/40 bg-background/60 text-foreground hover:border-primary hover:bg-primary/10'}`}>
              <span className="text-3xl" aria-hidden="true">{start.icon}</span>
              <span className="mt-2 block font-display text-xl font-black uppercase">{start.title} →</span>
              <span className={`mt-1 block text-sm leading-6 ${index === 0 ? 'text-background/80' : 'text-foreground/60'}`}>{start.body}</span>
            </a>
          ))}
        </div>
      </section>

      <section aria-labelledby="genres-title">
        <h2 id="genres-title" className="text-xs font-black uppercase tracking-[0.3em] text-foreground/50">Start from a genre</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {GENRES.map((genre) => (
            <a key={genre.id} href={hrefFor('create')} onClick={() => dispatchSongPrompt(`Make a ${genre.name.toLowerCase()} song`)} title={genre.tagline} className={`rounded-full border px-4 py-2 text-sm font-black transition hover:border-primary hover:bg-primary hover:text-background ${genre.primary ? 'border-primary/40 text-foreground' : 'border-foreground/15 text-foreground/70'}`}>
              {genre.name}
            </a>
          ))}
        </div>
      </section>

      <section aria-labelledby="meet-fret" className="grid items-center gap-6 rounded-[2rem] border border-foreground/10 bg-surface px-6 py-8 sm:px-10 md:grid-cols-[minmax(0,1fr)_220px]">
        <div>
          <h2 id="meet-fret" className="font-display text-2xl font-black uppercase text-foreground">Fret does the knob-turning</h2>
          <p className="mt-3 max-w-xl text-base leading-7 text-foreground/70">Fret is on every page and remembers your conversation. Say "make a dark post punk song", "tab my riff in drop D" or "make my vocals sound like this song". Got audio? Hit <strong className="text-foreground">+ Add audio</strong> and Fret asks what to do with it.</p>
          <button type="button" onClick={openAssistant} className="mt-4 rounded-full border border-primary/60 px-5 py-2 text-xs font-black uppercase tracking-wider text-primary hover:bg-primary hover:text-background">Ask Fret</button>
        </div>
        <FretBot pose="full" mood="rocking" size={200} title="Fret, Riffmancer's skull-bot roadie, headbanging and throwing the horns" className="mx-auto drop-shadow-[0_24px_40px_rgba(0,0,0,0.55)]" />
      </section>

      <footer className="flex flex-col items-center gap-3 border-t border-foreground/10 pt-8 text-center text-xs text-foreground/40">
        <img src="/riffmancer-emblem.webp" width={160} height={160} alt="" className="emblem w-32 rounded-2xl sm:w-40" />
        <span>Riffmancer · Runs in your browser · Best in Chrome or Edge for MIDI keyboards.</span>
      </footer>
    </div>
  )
}
