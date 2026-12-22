import { SECTION_LABEL } from './ui/PlayButton'
import { dispatchSongPrompt, openAssistant } from '../assistant/bus'
import { GENRES } from '../beatmaker/genres'
import { hrefFor, type Route } from '../lib/route'
import { FretBot } from './assistant/FretBot'

const STARTS: { route: Route; icon: string; title: string; body: string }[] = [
  { route: 'create', icon: '🎛️', title: 'Make a song', body: 'Tell Fret a genre or a vibe. You get a whole band, then change anything by asking.' },
  { route: 'riff', icon: '🎸', title: 'Record a riff', body: 'Play guitar, bass, keys or hum it. Get notes and tabs, a cleaner take and ideas for what comes next.' },
  { route: 'studio', icon: '🎤', title: 'Record vocals', body: 'Sing over your instrumental with vocal presets for your genre, then export the mix.' },
]

/** What else it can do, each with where it lives (and an optional ask for Fret). */
const FEATURES: { route: Route; icon: string; title: string; body: string; prompt?: string }[] = [
  { route: 'create', icon: '🤖', title: 'Make your own music with our AI', body: "You don't need Suno. Fret, Riffmancer's own producer AI, generates whole songs in 20+ genres — including 10 kinds of metal — that you perform, edit and own. Local-first, no uploads, no account." },
  { route: 'create', icon: '🎧', title: 'Make one like a song you love', body: 'Upload or record a song. Fret hears its tempo, key and sound and writes a brand-new one in that spirit.' },
  { route: 'create', icon: '📦', title: 'Song kit to BandLab', body: 'A bass hook, drum patterns, a guitar answer and a 32-bar form. One click zips the MIDI and stems for BandLab.', prompt: 'Make a song kit' },
  { route: 'create', icon: '💿', title: 'Works with every DAW', body: 'DAW export pack: mix WAV, stems that line up at bar 1, MIDI and an import README for Ableton Live, FL Studio, Audacity, GarageBand, Reaper, Logic, Cubase, Studio One, Bitwig, Cakewalk and BandLab.' },
  { route: 'create', icon: '🎹', title: 'MIDI keyboard, no wrong notes', body: 'Play along in Create: plug in any USB or Bluetooth MIDI keyboard (or use computer keys). Scale lock snaps every note into the song\'s key, and the drums and bass follow your chords.' },
  { route: 'create', icon: '🥁', title: 'Any sound becomes an instrument', body: 'Record a clap, a loop or one note and play it as your drums, bass or lead.' },
  { route: 'create', icon: '🎚️', title: 'Copy a sound you love', body: 'Fret estimates a song\'s distortion, chorus, echo and room, and its vocal effects for your own voice.' },
  { route: 'create', icon: '✍️', title: 'Lyrics that land on the beat', body: 'Write on the song card: syllables against beats, a stress check for every line, rhymes from perfect to slant, a guide melody, mumble-to-words, and themes from any artist, album or song.' },
  { route: 'studio', icon: '🎤', title: 'Karaoke with a singing guide', body: 'Your lyrics follow the beat, with suggested notes, held words and effects for every line.' },
  { route: 'player', icon: '🔪', title: 'Split songs into stems', body: 'Vocals, drums, bass and the rest, with the local Riffmancer server running. Optional extra for songs from elsewhere (Suno, Udio, anywhere) — only import songs you have the rights to use.' },
  { route: 'player', icon: '🌀', title: 'Play it back with visuals', body: 'A music player with MilkDrop and genre-colored visualizers.' },
  { route: 'library', icon: '🗄️', title: 'Your Library', body: 'Project snapshots, recordings, synthesized SFX presets and your own samples, kept on this device. Nothing uploads.' },
]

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

      <section aria-labelledby="features-title">
        <h2 id="features-title" className={SECTION_LABEL}>What else it does</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feature) => (
            <a key={feature.title} href={hrefFor(feature.route)} onClick={feature.prompt ? () => dispatchSongPrompt(feature.prompt!) : undefined} className="rounded-3xl border border-foreground/10 bg-surface p-4 transition hover:border-primary hover:bg-primary/5">
              <span className="text-2xl" aria-hidden="true">{feature.icon}</span>
              <span className="mt-1 block font-black text-foreground">{feature.title}</span>
              <span className="mt-1 block text-sm leading-6 text-foreground/60">{feature.body}</span>
            </a>
          ))}
        </div>
      </section>

      <section aria-labelledby="genres-title">
        <h2 id="genres-title" className={SECTION_LABEL}>Start from a genre</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {GENRES.map((genre) => (
            <a key={genre.id} href={hrefFor('create')} onClick={() => dispatchSongPrompt(`Make a ${genre.name.toLowerCase()} song`)} title={genre.tuning || genre.amp ? `${genre.tagline} Tuning: ${genre.tuning?.label}. Amp: ${genre.amp}.` : genre.tagline} className={`rounded-full border px-4 py-2 text-sm font-black transition hover:border-primary hover:bg-primary hover:text-background ${genre.primary ? 'border-primary/40 text-foreground' : 'border-foreground/15 text-foreground/70'}`}>
              {genre.name}
            </a>
          ))}
        </div>
        <p className="mt-3 text-xs text-foreground/45">Metal comes in 10 kinds — thrash, death, black, doom, metalcore, djent, nu, groove, heavy and power — each with its own tuning, amp and solo style.</p>
      </section>

      <section className="rounded-[2rem] border border-primary/25 bg-primary/10 px-6 py-12 text-center">
        <img src="/riffmancer-emblem.webp" width={220} height={220} alt="" className="mx-auto mb-6 w-44 rounded-2xl sm:w-56" />
        <p className="font-display text-3xl font-black uppercase text-foreground">Plug in. Press play. Riff.</p>
        <a href={hrefFor('create')} className="mt-6 inline-block rounded-full bg-primary px-6 py-3 text-sm font-black uppercase tracking-wider text-background hover:bg-secondary">Make a song</a>
        <p className="mt-6 text-sm text-foreground/60">Got an instrumental? <a className="font-bold text-primary underline" href={hrefFor('studio')}>Record your vocals over it in the Studio</a>, with genre vocal presets and WAV export.</p>
        <p className="mt-6 text-xs text-foreground/45">No song yet? Fret can generate one for you in Create — you don't need Suno. Got a finished song from elsewhere — Suno, Udio, anywhere? <a className="font-bold text-secondary underline" href={hrefFor('player')}>Split it into stems in the Player</a>, rehearse it in Live Mode, then export it to any DAW. Only import songs you have the rights to use.</p>
      </section>

      <section aria-labelledby="meet-fret" className="grid items-center gap-6 rounded-[2rem] border border-foreground/10 bg-surface px-6 py-8 sm:px-10 md:grid-cols-[minmax(0,1fr)_220px]">
        <div>
          <h2 id="meet-fret" className="font-display text-2xl font-black uppercase text-foreground">Fret does the knob-turning</h2>
          <p className="mt-3 max-w-xl text-base leading-7 text-foreground/70">Fret is on every page and remembers your conversation. Say "make a dark post punk song", "tab my riff in drop D", "check my stresses", "lyric inspiration from Joy Division" or "send it to BandLab". Fret can even take the wheel and drive the app while you watch. Got audio? Hit <strong className="text-foreground">+ Add audio</strong> and Fret asks what to do with it.</p>
          <button type="button" onClick={openAssistant} className="btn-outline mt-4">Ask Fret</button>
        </div>
        <FretBot pose="full" mood="rocking" size={200} title="Fret, Riffmancer's skull-bot roadie, headbanging and throwing the horns" className="mx-auto drop-shadow-[0_24px_40px_rgba(0,0,0,0.55)]" />
      </section>

      <footer className="flex flex-col items-center gap-3 border-t border-foreground/10 pt-8 text-center text-xs text-foreground/40">
        <img src="/riffmancer-emblem.webp" width={160} height={160} alt="" className="emblem w-32 rounded-2xl sm:w-40" />
        <span>Riffmancer · Runs in your browser · Best in Chrome or Edge for MIDI keyboards.</span>
        <a href={hrefFor('status')} className="font-black text-amber-300 underline underline-offset-4">Still being built: see what's not done yet</a>
      </footer>
    </div>
  )
}
