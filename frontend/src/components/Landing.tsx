import type { ComponentType } from 'react'
import { BandShow } from './art/BandShow'
import { GenrePoster, hasPoster } from './art/GenrePoster'
import { Logo3D } from './art/Logo3D'
import { CrowdArt, LearnArt, MakeArt, RecordArt, SingArt, StemsArt } from './art/Scenes'
import { UseYourAi } from './ui/AskAi'
import { DawCards } from './ui/Daws'
import { openMixCheck } from '../mix/tracks'
import { SampleButton } from './ui/SampleButton'
import { SUNO_PRICING_URL, SunoLinks } from './ui/SunoLinks'
import { dispatchSongPrompt, dispatchStudio, openAssistant } from '../assistant/bus'
import { GENRES } from '../beatmaker/genres'
import { tilt } from '../lib/motion'
import { hrefFor, type Route } from '../lib/route'
import { AiNotice, useFretLive } from './assistant/AiNotice'
import { FretBot } from './assistant/FretBot'

const STARTS: { route: Route; title: string; body: string; Art: ComponentType; sing?: boolean }[] = [
  { route: 'studio', title: 'Sing it', body: 'Your voice instead of the AI singer, with the words and melody on screen. Fret matches the original sound and cleans you up.', Art: SingArt, sing: true },
  { route: 'learn', title: 'Learn it', body: 'Tab, notes and drums for each of you, following the real track. Slow it down, loop it, then take the player’s place.', Art: LearnArt },
  { route: 'create', title: 'Make one', body: 'No song yet? Tell Fret a genre and a feeling, and he writes one your band can play.', Art: MakeArt },
]

/** Suno for people who have never heard of it. Checked against suno.com/pricing in December 2026. */
const SUNO_STEPS: { title: string; body: string; Art: ComponentType }[] = [
  { title: 'Describe a song', body: 'Type an idea, or paste your own lyrics. Suno makes the whole song: singer, band and all.', Art: RecordArt },
  { title: 'Download it in pieces', body: 'Suno can split a song into separate tracks called stems: vocals, drums, bass and so on.', Art: StemsArt },
  { title: 'Bring them here', body: 'Take the AI singer out and sing it yourself, or learn the parts and play it for real.', Art: SingArt },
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

const MAIN_GENRES = GENRES.filter((genre) => hasPoster(genre.id))
const MORE_GENRES = GENRES.filter((genre) => !MAIN_GENRES.includes(genre))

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
  const fretLive = useFretLive()
  return (
    <div className="space-y-12 pb-16">
      <section className="relative">
        <div className="grid items-center gap-x-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)]">
          <div className="lg:py-4">
            <h1 className="font-display text-4xl font-black uppercase leading-[1.03] text-foreground sm:text-6xl xl:text-7xl">
              Make the<br />AI song <span className="text-primary">yours.</span>
            </h1>
            <p className="mt-4 text-2xl font-black text-foreground sm:text-3xl">Sing it, play it, record it.</p>
            <p className="mt-2 max-w-xl text-lg leading-7 text-foreground/80 sm:text-xl sm:leading-8">Riffmancer is a sing-along studio for songs made with AI. Bring one from Suno, take the AI singer out, and put yourself and your band in.</p>
            <SampleButton where="home" className="mt-5" />
            <SunoLinks className="mt-4" />
          </div>
          <Logo3D className="order-first mx-auto max-w-[min(460px,85vw)] lg:order-none" />
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {STARTS.map(({ route, title, body, Art, sing }, index) => (
            <a key={route} href={hrefFor(route)} onClick={sing ? () => dispatchStudio({ type: 'sing' }) : undefined} {...tilt} className={`tilt flex flex-col overflow-hidden rounded-3xl ${index === 0 ? 'on-ink bg-primary text-background hover:bg-secondary' : 'border border-foreground/20 bg-surface text-foreground hover:border-primary'}`}>
              <span className="block h-52 overflow-hidden lg:h-60"><Art /></span>
              <span className="tilt-up block p-6">
                <span className="block font-display text-3xl font-black uppercase">{title}</span>
                <span className={`mt-2 block leading-7 ${index === 0 ? 'text-background/85' : 'text-foreground/70'}`}>{body}</span>
              </span>
            </a>
          ))}
        </div>
      </section>

      <section aria-labelledby="demo-title">
        <h2 id="demo-title" className="font-display text-2xl font-black uppercase text-foreground sm:text-3xl">One song. Every genre. Your take.</h2>
        <p id="demo-body" className="mt-3 max-w-3xl text-base leading-7 text-foreground/70">One hook, six genres. Watch a raw vocal take get cleaned up, then hear the same song as metal, post-punk, drum and bass, punk, reggaeton and darkwave. Turn the sound on. The song was made in Suno for this trailer.</p>
        <video controls playsInline preload="none" poster="/trailer/riffmancer-trailer-poster.jpg" width={1920} height={1080} className="mx-auto mt-6 w-full max-w-5xl rounded-3xl border border-primary/20 bg-black shadow-[0_0_60px_color-mix(in_oklab,var(--color-primary)_12%,transparent)]" aria-describedby="demo-body">
          <source src="/trailer/riffmancer-trailer.mp4" type="video/mp4" />
        </video>
      </section>


      <section aria-labelledby="suno-title" className="rounded-[2rem] bg-surface px-6 py-10 sm:px-10">
        <h2 id="suno-title" className="font-display text-2xl font-black uppercase text-foreground sm:text-3xl">New to Suno?</h2>
        <p className="mt-3 max-w-2xl text-lg leading-8 text-foreground/80">Suno is a website that makes songs with AI. It isn’t part of Riffmancer, but the two work well together: Suno writes it, and Riffmancer gets you performing it.</p>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {SUNO_STEPS.map(({ title, body, Art }, index) => (
            <li key={title} className="group">
              <span className="block h-28 w-36 overflow-hidden"><Art /></span>
              <h3 className="mt-4 text-xl font-black text-foreground">{index + 1}. {title}</h3>
              <p className="mt-1 max-w-sm leading-7 text-foreground/70">{body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 max-w-3xl leading-7 text-foreground/70">Suno is free to try, but downloading songs and stems takes one of its paid plans. <a href={SUNO_PRICING_URL} target="_blank" rel="noreferrer" className="font-bold text-primary underline underline-offset-4">See Suno’s plans<span className="sr-only"> (new tab)</span></a>. Don’t want Suno? <a href={hrefFor('create')} className="font-bold text-primary underline underline-offset-4">Fret can write you a song</a> for free, without a singer.</p>
      </section>

      <UseYourAi />

      <section aria-labelledby="band-title" className="grid items-center gap-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
        <div>
          <h2 id="band-title" className="font-display text-2xl font-black uppercase text-foreground sm:text-3xl">Everyone gets a part</h2>
          <p className="mt-3 text-base leading-7 text-foreground/70">Bass, guitar, drums and keys, each written out from the song’s own stems. Turn yours down and take its place.</p>
          <a href={hrefFor('learn')} className="btn-primary mt-5">Learn a song</a>
        </div>
        <BandShow />
      </section>

      <section aria-labelledby="meet-fret" className="grid items-center gap-6 rounded-[2rem] border border-foreground/10 bg-surface px-6 py-8 sm:px-10 md:grid-cols-[minmax(0,1fr)_220px]">
        <div>
          <h2 id="meet-fret" className="font-display text-2xl font-black uppercase text-foreground">Fret does the knob-turning</h2>
          <p className="mt-3 max-w-xl text-base leading-7 text-foreground/70">Ask in plain words, on any page: “how did that sound?”, “match the original singer”, “teach me the bass”, “make a dark post punk song”.</p>
          <AiNotice live={fretLive} className="mt-4 max-w-xl rounded-2xl bg-amber-400/10 px-4 py-3" />
          <button type="button" onClick={openAssistant} className="btn-outline mt-4">Ask Fret</button>
        </div>
        <FretBot pose="full" mood="rocking" size={200} title="Fret, Riffmancer's skull-bot roadie, headbanging and throwing the horns" className="mx-auto drop-shadow-[0_24px_40px_rgba(0,0,0,0.55)]" />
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
        <p className="mt-4 max-w-3xl text-sm leading-6 text-foreground/60">Works with USB and Bluetooth MIDI keyboards. Your audio stays on your device. *Needs the Riffmancer server running on your computer.</p>
      </section>

      <section aria-labelledby="genres-title">
        <h2 id="genres-title" className="font-display text-2xl font-black uppercase text-foreground sm:text-3xl">Pick a genre, get a song</h2>
        <ul className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
          {MAIN_GENRES.map((genre) => (
            <li key={genre.id}>
              <a href={hrefFor('create')} onClick={() => dispatchSongPrompt(`Make a ${genre.name.toLowerCase()} song`)} title={genre.tagline} {...tilt} className="tilt block rounded-lg"><GenrePoster id={genre.id} name={genre.name} /></a>
            </li>
          ))}
        </ul>
        <details className="mt-4">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-bold text-primary underline underline-offset-4">{MORE_GENRES.length} more kinds of metal, rock and beats</summary>
          <div className="mt-3"><GenreLinks genres={MORE_GENRES} /></div>
        </details>
      </section>

      <section aria-labelledby="mix-section" className="grid items-center gap-x-10 gap-y-5 rounded-[2rem] border border-foreground/15 bg-surface p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <h2 id="mix-section" className="font-display text-2xl font-black uppercase text-foreground sm:text-3xl">Find out what’s wrong with your mix</h2>
          <p className="mt-3 max-w-2xl text-lg leading-8 text-foreground/80">Drop in your stems. Riffmancer hears if the voice is buried, the low end is muddy or something’s distorted, and tells you in plain words. Then it writes the message that gets it fixed in Suno Studio’s chat.</p>
        </div>
        <button type="button" onClick={openMixCheck} className="btn-primary justify-self-start px-8 py-4">Check my mix</button>
      </section>

      <section aria-labelledby="daw-title">
        <h2 id="daw-title" className="font-display text-2xl font-black uppercase text-foreground sm:text-3xl">Finish it in a real DAW</h2>
        <p className="mb-6 mt-3 max-w-3xl text-lg leading-8 text-foreground/80">Suno writes it, Riffmancer gets you performing it, and a DAW finishes it. Riffmancer isn’t a DAW (yet): that’s the software people use to record, mix and polish a finished song, and there are already great ones. Export your stems and MIDI from here, then take them into one of these.</p>
        <DawCards />
        <p className="mt-4 max-w-3xl text-sm leading-6 text-foreground/70">Any other DAW works too. These are independent apps, not partners or sponsors.</p>
      </section>

      <section className="relative overflow-hidden rounded-[2rem] bg-primary/10 px-6 pt-14 text-center">
        <p className="font-display text-3xl font-black uppercase text-foreground sm:text-5xl">Plug in. Press play. Riff.</p>
        <a href={hrefFor('studio')} onClick={() => dispatchStudio({ type: 'sing' })} className="btn-primary mt-6">Sing a Suno song</a>
        <p className="mx-auto mt-5 max-w-xl text-sm text-foreground/70">Only use songs you have the rights to.</p>
        <div className="-mx-6 mt-6 h-44 sm:h-60"><CrowdArt /></div>
      </section>

      <footer className="flex flex-col items-center gap-3 border-t border-foreground/10 pt-8 text-center text-xs text-foreground/40">
        <img src="/riffmancer-emblem.webp" width={160} height={160} alt="" className="emblem w-32 rounded-2xl sm:w-40" />
        <span>Riffmancer · Runs in your browser · Best in Chrome or Edge for MIDI keyboards.</span>
        <a href={hrefFor('status')} className="font-black text-amber-300 underline underline-offset-4">Still being built: see what's not done yet</a>
      </footer>
    </div>
  )
}
