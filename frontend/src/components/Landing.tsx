import { SECTION_LABEL } from './ui/PlayButton'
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

/** Everything it does, grouped the way the nav is (Make, Play, Record, Listen), each with where it lives (and an optional ask for Fret). */
const FEATURES: { route: Route; icon: string; title: string; body: string; prompt?: string }[] = [
  // Make
  { route: 'create', icon: '🤖', title: 'Make your own music with our AI', body: "You don't need Suno. Fret, Riffmancer's own producer AI, writes whole songs in 20+ genres (10 kinds of metal, post-punk, darkwave, drum and bass, reggaeton and more) that you perform, edit and own. Local-first, no account." },
  { route: 'create', icon: '💬', title: 'Change anything by asking', body: 'Hit Next for a new take in the same genre, or say "darker chorus", "faster", "tresillo kick", "fix my mix". Mood buttons, Pick one A/B versions and undo for every change.' },
  { route: 'create', icon: '🎧', title: 'Make one like a song you love', body: 'Upload or record a song. Fret hears its tempo, key and sound and writes a brand-new one in that spirit. Nothing gets copied.' },
  { route: 'instruments', icon: '🎸', title: 'Every instrument, its own page', body: 'Guitar with 14 tunings and 9 amps, bass rigs by build (8 basses, 5 amps), a drum machine that works on its own, synths, and the Keys workstation.' },
  { route: 'instruments', icon: '🥁', title: 'Talk to one instrument', body: '"Different drums", "deeper kick", "808 kick, live snare", "go back to the old bass". The notes stay, only the sound changes, and the sounds you like get saved.', prompt: 'give me different drums' },
  { route: 'instruments', icon: '👄', title: 'Beatbox a beat', body: 'Beatbox into the mic and get a drum pattern and a kit made from your own mouth. Or record any sound and use it as a drum voice.' },
  { route: 'create', icon: '🎚️', title: 'Copy a sound you love', body: "Fret estimates a song's distortion, chorus, echo and room per instrument, and its vocal effects as a preset for your own voice." },
  { route: 'create', icon: '🔁', title: 'Rhythm with math in it', body: '"Even spread" places hits as evenly as possible (Euclidean rhythms), the same trick behind tresillo, clave and a lot of drum and bass.' },
  { route: 'lyrics', icon: '✍️', title: 'Write the words with Fret', body: 'Ask in chat for a verse, a hook or a story. Fret checks syllables and stress against the beat, finds rhymes from perfect to slant, rewrites weak lines, and handles Spanish. Save to the lyric sheet, then finalize and download it for Word.' },
  // Play
  { route: 'learn', icon: '🎓', title: 'Learn to play it', body: "The song's bass line on a fretboard with finger numbers, tab and a piano roll. Slow it down, loop a section, pick Easy or Medium, and play with the band minus bass." },
  { route: 'riff', icon: '🎛️', title: 'Riff Lab and Jam with Fret', body: 'Record a riff and get notes, tabs, a cleaner take and what comes next. Or just play: Fret listens, finds your tempo and key, and a band comes in on your next downbeat.' },
  { route: 'practice', icon: '🔂', title: 'Practice room', body: 'Loop any part, slow it without changing pitch, shift the key, solo or mute stems, tuner and metronome, lyrics pulled from the vocals, and a vocal pitch guide. Needs the local Riffmancer server.' },
  { route: 'create', icon: '🎹', title: 'MIDI keyboard, no wrong notes', body: "Plug in any USB or Bluetooth MIDI keyboard (or use computer keys). Scale lock snaps every note into the song's key, and the drums and bass follow your chords." },
  { route: 'live', icon: '🤘', title: 'Live with the band', body: 'Your song plays as a band while you play your part, with a count-in, a 3D band and a scrolling vocal viewer that scores your singing. Or run a setlist of your own songs.' },
  // Record
  { route: 'studio', icon: '⏺️', title: 'One record button, on every page', body: "Fret's red record button takes anything: a riff, a hum, a vocal, the radio. Fret guesses what it is and offers the next step." },
  { route: 'studio', icon: '🎤', title: 'A studio for your vocals', body: 'Multitrack recording with genre vocal presets, pitch correction from subtle to hard, comping, trims, fades, volume automation, karaoke with a singing guide and a Master tab.' },
  { route: 'create', icon: '💿', title: 'Works with every DAW', body: 'Export the mix WAV, stems that line up at bar 1, MIDI and lyrics for Ableton, FL Studio, Logic, Reaper, GarageBand and more, or zip a song kit straight to BandLab.', prompt: 'Make a song kit' },
  // Listen
  { route: 'player', icon: '🔪', title: 'Split songs into stems', body: 'Vocals, drums, bass and the rest, with the local Riffmancer server running. Only import songs you have the rights to use.' },
  { route: 'player', icon: '🌀', title: 'Play it back with visuals', body: 'A music player with MilkDrop, and genre-colored visualizers. On Create, a 3D band plays your song.' },
  { route: 'library', icon: '🗄️', title: 'Your Library', body: 'Projects, recordings, saved sounds, SFX presets and your own samples, kept on this device. Nothing uploads.' },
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
        <h2 id="features-title" className={SECTION_LABEL}>Everything it does</h2>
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

      <footer className="flex flex-col items-center gap-3 border-t border-foreground/10 pt-8 text-center text-xs text-foreground/40">
        <img src="/riffmancer-emblem.webp" width={160} height={160} alt="" className="emblem w-32 rounded-2xl sm:w-40" />
        <span>Riffmancer · Runs in your browser · Best in Chrome or Edge for MIDI keyboards.</span>
        <a href={hrefFor('status')} className="font-black text-amber-300 underline underline-offset-4">Still being built: see what's not done yet</a>
      </footer>
    </div>
  )
}
