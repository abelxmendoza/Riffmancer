import { SunoLinks } from './ui/SunoLinks'
import { dispatchSongPrompt, dispatchStudio, openAssistant } from '../assistant/bus'
import { GENRES } from '../beatmaker/genres'
import { hrefFor, type Route } from '../lib/route'
import { FretBot } from './assistant/FretBot'

const STARTS: { route: Route; title: string; body: string; sing?: boolean }[] = [
  { route: 'studio', title: 'Sing it', body: 'Your voice instead of the AI singer, with the words and melody on screen. Fret matches the original sound and cleans you up.', sing: true },
  { route: 'learn', title: 'Learn it', body: 'Tab, notes and drums for each of you, following the real track. Slow it down, loop it, then take the player’s place.' },
  { route: 'create', title: 'Make one', body: 'No song yet? Tell Fret a genre and a feeling, and he writes one your band can play.' },
]

interface Tool { name: string; does: string; route: Route; prompt?: string; sing?: boolean }

/** What's inside, under the same four words as the nav. A few words each: the pages explain themselves. */
const TOOLS: { verb: string; tools: Tool[] }[] = [
  { verb: 'Sing', tools: [
    { name: 'Sing a Suno song', does: 'The words scroll, you sing, Fret listens', route: 'studio', sing: true },
    { name: 'Vocal studio', does: 'Takes, effects, tuning and mixing', route: 'studio' },
  ] },
  { verb: 'Learn', tools: [
    { name: 'Your part', does: 'Bass, guitar, drums and keys from the real stems', route: 'learn' },
    { name: 'Riff Lab', does: 'Play a riff, get notes and tabs', route: 'riff' },
    { name: 'Live', does: 'You play your part, the band plays the rest', route: 'live' },
    { name: 'Practice*', does: 'Loop, slow down or shift any song', route: 'practice' },
  ] },
  { verb: 'Make', tools: [
    { name: 'A whole song', does: 'Ask Fret, then change anything', route: 'create' },
    { name: 'Lyrics', does: 'Rhymes, syllables, a hook', route: 'lyrics' },
    { name: 'A beat from your mouth', does: 'Beatbox it, get a drum kit', route: 'instruments' },
    { name: 'Your own sound', does: 'Guitars, amps, basses, drums, synths', route: 'instruments' },
  ] },
  { verb: 'Listen', tools: [
    { name: 'Player', does: 'Your songs, with visuals', route: 'player' },
    { name: 'Split a song*', does: 'Vocals, drums, bass and the rest', route: 'player' },
    { name: 'Library', does: 'Everything you’ve saved', route: 'library' },
  ] },
]

const MAIN_GENRES = GENRES.filter((genre) => genre.primary)
const MORE_GENRES = GENRES.filter((genre) => !genre.primary)

function GenreLinks({ genres }: { genres: typeof GENRES }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {genres.map((genre) => (
        <li key={genre.id}>
          <a href={hrefFor('create')} onClick={() => dispatchSongPrompt(`Make a ${genre.name.toLowerCase()} song`)} title={genre.tagline} className="inline-flex min-h-11 items-center rounded-full border border-foreground/20 px-5 font-bold text-foreground hover:border-primary hover:bg-primary hover:text-background">{genre.name}</a>
        </li>
      ))}
    </ul>
  )
}

/** Home: what Riffmancer is, three ways to start, and what else it does. */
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
            <p className="mt-6 max-w-xl text-xl leading-8 text-foreground/80">Take a song from Suno and make it yours. Sing it in your own voice, then teach it to your band.</p>
            <SunoLinks className="mt-4" />
          </div>
          <img src="/riffmancer-emblem.webp" width={480} height={480} alt="Riffmancer skull emblem made of musical notation" className="emblem order-first mx-auto w-full max-w-[480px] rounded-3xl lg:order-none shadow-[0_0_80px_color-mix(in_oklab,var(--color-primary)_18%,transparent)]" />
        </div>
        <div className="relative mt-8 grid gap-3 md:grid-cols-3">
          {STARTS.map((start, index) => (
            <a key={start.route} href={hrefFor(start.route)} onClick={start.sing ? () => dispatchStudio({ type: 'sing' }) : undefined} className={`rounded-3xl border p-6 ${index === 0 ? 'border-primary bg-primary text-background hover:border-secondary hover:bg-secondary' : 'border-foreground/20 bg-background/60 text-foreground hover:border-primary'}`}>
              <span className="block font-display text-2xl font-black uppercase">{start.title}</span>
              <span className={`mt-2 block leading-7 ${index === 0 ? 'text-background/80' : 'text-foreground/70'}`}>{start.body}</span>
            </a>
          ))}
        </div>
      </section>

      <section aria-labelledby="meet-fret" className="grid items-center gap-6 rounded-[2rem] border border-foreground/10 bg-surface px-6 py-8 sm:px-10 md:grid-cols-[minmax(0,1fr)_220px]">
        <div>
          <h2 id="meet-fret" className="font-display text-2xl font-black uppercase text-foreground">Fret does the knob-turning</h2>
          <p className="mt-3 max-w-xl text-base leading-7 text-foreground/70">Ask in plain words, on any page: “how did that sound?”, “match the original singer”, “teach me the bass”, “make a dark post punk song”.</p>
          <button type="button" onClick={openAssistant} className="btn-outline mt-4">Ask Fret</button>
        </div>
        <FretBot pose="full" mood="rocking" size={200} title="Fret, Riffmancer's skull-bot roadie, headbanging and throwing the horns" className="mx-auto drop-shadow-[0_24px_40px_rgba(0,0,0,0.55)]" />
      </section>

      <section aria-labelledby="demo-title" className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
        <video controls playsInline preload="none" poster="/demo/riffmancer-demo-poster.jpg" width={1280} height={800} className="w-full rounded-3xl border border-primary/20 bg-black shadow-[0_0_60px_color-mix(in_oklab,var(--color-primary)_12%,transparent)]" aria-describedby="demo-body">
          <source src="/demo/riffmancer-demo.mp4" type="video/mp4" />
        </video>
        <div>
          <h2 id="demo-title" className="font-display text-2xl font-black uppercase text-foreground">Watch a song get made</h2>
          <p id="demo-body" className="mt-3 text-sm leading-6 text-foreground/65">One sentence to Fret: "make me a dark driving post punk song with a big chorus". It writes the whole song and plays it, then swaps in a picked bass, a clean chorus guitar and a heavier sound, each one on request. 50 seconds, sound on.</p>
          <a href={hrefFor('create')} className="btn-primary mt-4 inline-block">Make your own →</a>
        </div>
      </section>

      <section aria-labelledby="features-title">
        <h2 id="features-title" className="sr-only">What you can do</h2>
        <div className="border-b border-foreground/15">
          {TOOLS.map((group) => (
            <div key={group.verb} className="grid gap-x-8 gap-y-3 border-t border-foreground/15 py-7 lg:grid-cols-[13rem_minmax(0,1fr)]">
              <h3 className="font-display text-4xl font-black uppercase leading-none text-foreground lg:text-5xl">{group.verb}</h3>
              <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
                {group.tools.map((tool) => (
                  <li key={tool.name}>
                    <a href={hrefFor(tool.route)} onClick={tool.sing ? () => dispatchStudio({ type: 'sing' }) : undefined} className="group block rounded-xl py-2">
                      <span className="block text-lg font-bold leading-6 text-foreground underline-offset-4 group-hover:text-primary group-hover:underline">{tool.name}</span>
                      <span className="block leading-6 text-foreground/65">{tool.does}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-4 max-w-3xl text-sm leading-6 text-foreground/60">Works with USB and Bluetooth MIDI keyboards. Exports WAV, stems and MIDI for any DAW. Your audio stays on your device. *Needs the Riffmancer server running on your computer.</p>
      </section>

      <section aria-labelledby="genres-title">
        <h2 id="genres-title" className="font-display text-2xl font-black uppercase text-foreground sm:text-3xl">Pick a genre, get a song</h2>
        <div className="mt-5"><GenreLinks genres={MAIN_GENRES} /></div>
        <details className="mt-4">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-bold text-primary underline underline-offset-4">{MORE_GENRES.length} more kinds of metal, rock and beats</summary>
          <div className="mt-3"><GenreLinks genres={MORE_GENRES} /></div>
        </details>
      </section>

      <section className="rounded-[2rem] border border-primary/25 bg-primary/10 px-6 py-12 text-center">
        <img src="/riffmancer-emblem.webp" width={220} height={220} alt="" className="emblem mx-auto mb-6 w-44 rounded-2xl sm:w-56" />
        <p className="font-display text-3xl font-black uppercase text-foreground">Plug in. Press play. Riff.</p>
        <a href={hrefFor('studio')} onClick={() => dispatchStudio({ type: 'sing' })} className="btn-primary mt-6 inline-block">Sing a Suno song</a>
        <p className="mx-auto mt-6 max-w-xl text-sm text-foreground/60">Only use songs you have the rights to.</p>
      </section>

      <footer className="flex flex-col items-center gap-3 border-t border-foreground/10 pt-8 text-center text-xs text-foreground/40">
        <img src="/riffmancer-emblem.webp" width={160} height={160} alt="" className="emblem w-32 rounded-2xl sm:w-40" />
        <span>Riffmancer · Runs in your browser · Best in Chrome or Edge for MIDI keyboards.</span>
        <a href={hrefFor('status')} className="font-black text-amber-300 underline underline-offset-4">Still being built: see what's not done yet</a>
      </footer>
    </div>
  )
}
