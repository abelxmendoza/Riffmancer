import { SunoLinks } from './ui/SunoLinks'
import { dispatchSongPrompt, dispatchStudio, openAssistant } from '../assistant/bus'
import { GENRES } from '../beatmaker/genres'
import { hrefFor, type Route } from '../lib/route'
import { FretBot } from './assistant/FretBot'

const STARTS: { route: Route; icon: string; title: string; body: string }[] = [
  { route: 'create', icon: '🎛️', title: 'Make a song', body: 'Tell Fret a genre or a vibe. You get a whole band, then change anything by asking.' },
  { route: 'riff', icon: '🎸', title: 'Record a riff', body: 'Play guitar, bass, keys or hum it. Get notes and tabs, a cleaner take and ideas for what comes next.' },
  { route: 'studio', icon: '🎤', title: 'Record vocals', body: 'Sing over your instrumental with vocal presets for your genre, then export the mix.' },
]

interface Tool { name: string; does: string; route: Route; prompt?: string; sing?: boolean }

/** What's inside, under the same four words as the nav. A few words each: the pages explain themselves. */
const TOOLS: { verb: string; tools: Tool[] }[] = [
  { verb: 'Make', tools: [
    { name: 'A whole song', does: 'Ask Fret, then change anything', route: 'create' },
    { name: 'Lyrics', does: 'Rhymes, syllables, a hook', route: 'lyrics' },
    { name: 'A beat from your mouth', does: 'Beatbox it, get a drum kit', route: 'instruments' },
    { name: 'Your own sound', does: 'Guitars, amps, basses, drums, synths', route: 'instruments' },
  ] },
  { verb: 'Play', tools: [
    { name: 'Riff Lab', does: 'Play a riff, get notes and tabs', route: 'riff' },
    { name: 'Live', does: 'You play your part, the band plays the rest', route: 'live' },
    { name: 'Learn', does: 'The bass line, slowed down', route: 'learn' },
    { name: 'Practice*', does: 'Loop, slow down or shift any song', route: 'practice' },
  ] },
  { verb: 'Record', tools: [
    { name: 'Sing a Suno song', does: 'Your voice instead of the AI singer', route: 'studio', sing: true },
    { name: 'Vocal studio', does: 'Takes, effects, tuning and mixing', route: 'studio' },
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

/** What the lyric tools do, for the landing page's lyrics strip. */
const LYRIC_POINTS: { title: string; body: string }[] = [
  { title: 'Every syllable on the beat', body: 'Each line shows its syllables against the beats it has, and where the stress lands wrong.' },
  { title: 'Rhymes that resolve, or hang', body: 'Perfect, family, add/drop, assonance and consonance, marked settled or open, with rhyme chips one tap away.' },
  { title: 'Cliché alarm', body: 'Worn-out phrases get flagged so you reach for a fresher image.' },
  { title: 'Hum the ghost of a melody', body: 'Mumble the tune and get the rhythm as da-DA patterns plus words that fit, or hear a guide melody for what you wrote.' },
  { title: 'Bring your notebook', body: 'Attach a lyric sheet (TXT, DOCX or PDF) and it lands on the song. Hit Next or change genre and your words stay put.' },
  { title: 'Sing it, ship it', body: 'A sing-along view with the next line queued and a delivery tip, then lyrics.txt in every DAW export.' },
]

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
            <p className="mt-5 font-display text-lg font-black uppercase tracking-wide text-foreground/80 sm:text-xl">It knows the theory. You bring the taste.</p>
            <p className="mt-4 max-w-xl text-base leading-7 text-foreground/65">A music workstation with the theory built in: keys and modes, chord voicings for your tuning, bass lines that follow the chords, riffs and rhythms, and lyrics checked for meter and rhyme. Ask Fret, Riffmancer's own AI, for a whole song in plain words, or take the wheel and write every note yourself. Either way the song is yours to play, edit and take to any DAW. Local-first, in your browser, no uploads.</p>
            <dl className="mt-5 grid max-w-xl gap-3 sm:grid-cols-2" data-testid="two-ways-in">
              <div className="rounded-2xl border border-primary/25 bg-background/50 p-4">
                <dt className="font-display text-sm font-black uppercase tracking-wide text-primary">Just ask</dt>
                <dd className="mt-1 text-sm leading-6 text-foreground/65">"Dark post punk, big chorus." Hum a riff, mumble a melody, pick a mood. Riffmancer handles the scales.</dd>
              </div>
              <div className="rounded-2xl border border-primary/25 bg-background/50 p-4">
                <dt className="font-display text-sm font-black uppercase tracking-wide text-primary">Go deep</dt>
                <dd className="mt-1 text-sm leading-6 text-foreground/65">Set key, mode and tempo, see the chords, write riffs in tab, edit the MIDI, pick tunings and amps.</dd>
              </div>
              <div className="rounded-2xl border border-primary/25 bg-background/50 p-4 sm:col-span-2">
                <dt className="font-display text-sm font-black uppercase tracking-wide text-primary">Write the words</dt>
                <dd className="mt-1 text-sm leading-6 text-foreground/65">Lyrics live on the song, section by section. Every line shows if it fits its bars, where the stress falls and what it rhymes with. Hear a guide melody for your words, or mumble the tune and get the rhythm and words that fit.</dd>
              </div>
            </dl>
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

      <section aria-labelledby="meet-fret" className="grid items-center gap-6 rounded-[2rem] border border-foreground/10 bg-surface px-6 py-8 sm:px-10 md:grid-cols-[minmax(0,1fr)_220px]">
        <div>
          <h2 id="meet-fret" className="font-display text-2xl font-black uppercase text-foreground">Fret does the knob-turning</h2>
          <p className="mt-3 max-w-xl text-base leading-7 text-foreground/70">Fret is on every page and remembers your conversation. Say "make a dark post punk song", "tab my riff in drop D", "check my stresses", "lyric inspiration from Joy Division" or "send it to BandLab". Fret can even take the wheel and drive the app while you watch. Got audio? Hit <strong className="text-foreground">+ Add audio</strong> and Fret asks what to do with it.</p>
          <button type="button" onClick={openAssistant} className="btn-outline mt-4">Ask Fret</button>
        </div>
        <FretBot pose="full" mood="rocking" size={200} title="Fret, Riffmancer's skull-bot roadie, headbanging and throwing the horns" className="mx-auto drop-shadow-[0_24px_40px_rgba(0,0,0,0.55)]" />
      </section>

      <section aria-labelledby="lyrics-title" className="rounded-[2rem] border border-primary/20 bg-surface px-6 py-8 sm:px-10">
        <h2 id="lyrics-title" className="font-display text-2xl font-black uppercase text-foreground sm:text-3xl">Dig up the <span className="text-primary">words.</span></h2>
        <p className="mt-2 max-w-2xl font-display text-lg font-black uppercase tracking-wide text-foreground/80">Bleed on the page. We'll count the syllables.</p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LYRIC_POINTS.map((point) => (
            <li key={point.title} className="rounded-2xl border border-foreground/10 bg-background/50 p-4">
              <span className="block font-black text-foreground">{point.title}</span>
              <span className="mt-1 block text-sm leading-6 text-foreground/60">{point.body}</span>
            </li>
          ))}
        </ul>
        <a href={hrefFor('create')} className="btn-primary mt-5 inline-block">Start writing →</a>
      </section>

      <section aria-labelledby="suno-title" className="grid items-center gap-6 rounded-[2rem] border border-primary/20 bg-surface px-6 py-8 sm:px-10 md:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <h2 id="suno-title" className="font-display text-2xl font-black uppercase text-foreground sm:text-3xl">Sing your Suno songs yourself</h2>
          <p className="mt-3 max-w-xl text-base leading-7 text-foreground/70">Drop in the stems and the AI singer steps aside. The words and melody scroll by, you sing, and Fret listens and helps you clean it up.</p>
          <SunoLinks className="mt-3" />
        </div>
        <a href={hrefFor('studio')} onClick={() => dispatchStudio({ type: 'sing' })} className="btn-primary justify-self-start px-8 py-4 md:justify-self-end">Sing a Suno song</a>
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
        <img src="/riffmancer-emblem.webp" width={220} height={220} alt="" className="mx-auto mb-6 w-44 rounded-2xl sm:w-56" />
        <p className="font-display text-3xl font-black uppercase text-foreground">Plug in. Press play. Riff.</p>
        <a href={hrefFor('create')} className="mt-6 inline-block rounded-full bg-primary px-6 py-3 text-sm font-black uppercase tracking-wider text-background hover:bg-secondary">Make a song</a>
        <p className="mt-6 text-sm text-foreground/60">Got an instrumental? <a className="font-bold text-primary underline" href={hrefFor('studio')}>Record your vocals over it in the Studio</a>, with genre vocal presets and WAV export.</p>
        <p className="mt-6 text-xs text-foreground/45">No song yet? Fret can generate one for you in Create — you don't need Suno. Got a finished song from elsewhere — Suno, Udio, anywhere? <a className="font-bold text-secondary underline" href={hrefFor('player')}>Split it into stems in the Player</a>, rehearse it in Live Mode, then export it to any DAW. Only import songs you have the rights to use.</p>
      </section>

      <footer className="flex flex-col items-center gap-3 border-t border-foreground/10 pt-8 text-center text-xs text-foreground/40">
        <img src="/riffmancer-emblem.webp" width={160} height={160} alt="" className="emblem w-32 rounded-2xl sm:w-40" />
        <span>Riffmancer · Runs in your browser · Best in Chrome or Edge for MIDI keyboards.</span>
        <a href={hrefFor('status')} className="font-black text-amber-300 underline underline-offset-4">Still being built: see what's not done yet</a>
      </footer>
    </div>
  )
}
