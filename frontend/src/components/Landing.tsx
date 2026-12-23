import { openAssistant } from '../assistant/bus'
import { GENRES } from '../beatmaker/genres'
import { hrefFor } from '../lib/route'
import { FretBot } from './assistant/FretBot'

const WORKFLOWS = [
  { number: '01', title: 'Replace the singer', body: 'Bring in a complete song from Suno or anywhere else. Isolate the vocal, mute it, follow timed lyrics, and record your own performance over the instrumental.', href: hrefFor('practice'), action: 'Start vocal replacement' },
  { number: '02', title: 'Build a backing band', body: 'Choose a genre and start playing. Drums, bass, chords, synths, MIDI, scale lock, and section arrangements are ready without a theory lesson.', href: hrefFor('create'), action: 'Open Create' },
  { number: '03', title: 'Practice and record', body: 'Slow down, loop a section, tune through your microphone, mute a stem, follow the song map, and compare aligned vocal or instrument takes.', href: hrefFor('practice'), action: 'Open Practice' },
]

const SUNO_STEPS = [
  ['Create', 'Generate a complete song with vocals in Suno, then download audio you have the right to use.'],
  ['Isolate', 'Riffmancer runs Demucs locally and separates vocals, drums, bass, and the remaining instrumental.'],
  ['Rehearse', 'Mute the original singer, extract timed lyrics, loop hard phrases, and use the pitch guide.'],
  ['Record', 'Capture your own vocal over the instrumental, correct sync, compare takes, and keep the dry recording.'],
]

const FEATURES = [
  ['Local stem separation', 'Turn a finished mix into vocals, drums, bass, and other without uploading it to Riffmancer cloud.'],
  ['Karaoke vocal replacement', 'Mute the singer, keep the band synchronized, follow timed lyrics, and record your own aligned take.'],
  ['Fret assistant', 'Ask for a genre, tempo, fill, darker sound, vocal setup, or workstation action in plain language.'],
  ['Backing band + MIDI', 'Play with computer keys or a MIDI controller while scale lock keeps notes in key.'],
  ['Practice room', 'A/B loops, metronome, tuner, speed control, song sections, chords, tabs, and take comparison.'],
  ['DAW-ready exports', 'Download stems, MIDI, charts, lyrics, and audio for the production tools you already use.'],
]

export function Landing() {
  return (
    <div className="space-y-20 pb-16">
      <section className="relative overflow-hidden rounded-[2rem] border border-primary/25 bg-surface px-6 py-12 sm:px-12 sm:py-16">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-32 left-1/4 h-72 w-72 rounded-full bg-secondary/10 blur-3xl" />
        <div className="relative grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(360px,520px)]">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.3em] text-secondary">Local-first music workstation</p>
            <h1 aria-label="Make the song yours." className="mt-4 font-display text-4xl font-black uppercase leading-[1.02] text-foreground sm:text-6xl">Make the song<br /><span className="text-primary">yours.</span></h1>
            <p className="mt-5 max-w-xl font-display text-lg font-black uppercase tracking-wide text-foreground/80 sm:text-xl">Remove the singer. Learn the part. Record your version.</p>
            <p className="mt-4 max-w-xl text-base leading-7 text-foreground/65">Create a full song in Suno or bring your own audio. Riffmancer separates the parts locally, turns the instrumental into a karaoke backing track, guides you through the lyrics, and records your performance.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={hrefFor('practice')} aria-label="Replace the vocals in a song" className="rounded-full bg-primary px-6 py-3 text-sm font-black uppercase tracking-wider text-background shadow-[0_0_30px_rgba(163,230,53,0.3)] hover:bg-secondary">Replace the vocals</a>
              <a href={hrefFor('create')} className="rounded-full border border-foreground/20 px-6 py-3 text-sm font-black uppercase tracking-wider text-foreground/85 hover:border-primary hover:text-primary">Open the workstation</a>
              <a href="https://suno.com/create" target="_blank" rel="noreferrer" className="rounded-full border border-secondary/30 bg-secondary/5 px-6 py-3 text-sm font-black uppercase tracking-wider text-secondary hover:bg-secondary/10">Create in Suno ↗</a>
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs text-foreground/45">
              <span>Your audio stays on this device</span><span>No Riffmancer account</span><span>Chrome and Edge recommended</span>
            </div>
          </div>
          <div className="relative order-first mx-auto lg:order-none">
            <img src="/riffmancer-emblem.webp" width={520} height={520} alt="Riffmancer skull emblem made of musical notation" className="w-full max-w-[520px] rounded-3xl shadow-[0_0_80px_rgba(163,230,53,0.2)]" />
            <div className="absolute inset-x-5 bottom-5 rounded-2xl border border-primary/25 bg-background/90 px-4 py-3 shadow-2xl backdrop-blur">
              <p className="font-mono text-[10px] font-black uppercase tracking-[0.18em] text-primary">Suno → stems → karaoke → your take</p>
              <p className="mt-1 text-xs text-foreground/60">One guided path inside Practice.</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="choose-path">
        <p className="text-xs font-black uppercase tracking-[0.3em] text-foreground/45">Start with an outcome</p>
        <h2 id="choose-path" className="mt-3 max-w-3xl font-display text-3xl font-black uppercase text-foreground sm:text-4xl">Three clear ways into Riffmancer</h2>
        <div className="mt-7 grid gap-4 lg:grid-cols-3">
          {WORKFLOWS.map((workflow) => (
            <article key={workflow.title} className="group flex min-h-72 flex-col rounded-3xl border border-foreground/10 bg-surface p-6 transition hover:-translate-y-1 hover:border-primary/50">
              <span className="font-mono text-xs font-black text-primary">{workflow.number}</span>
              <h3 className="mt-6 text-xl font-black text-foreground">{workflow.title}</h3>
              <p className="mt-3 flex-1 text-sm leading-6 text-foreground/55">{workflow.body}</p>
              <a href={workflow.href} className="mt-6 text-xs font-black uppercase tracking-wider text-secondary group-hover:text-primary">{workflow.action} →</a>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="suno-flow" className="overflow-hidden rounded-[2rem] border border-primary/25 bg-primary/[0.045] p-6 sm:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.3em] text-secondary">Featured workflow</p>
            <h2 id="suno-flow" className="mt-3 font-display text-3xl font-black uppercase text-foreground">From a Suno song to your vocal</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-foreground/60">Suno stays external. After you download the song, the rehearsal and recording workflow runs through your local Riffmancer server.</p>
          </div>
          <a href={hrefFor('practice')} className="rounded-full bg-primary px-5 py-2.5 text-xs font-black uppercase tracking-wider text-background hover:bg-secondary">Open guided karaoke</a>
        </div>
        <ol className="mt-8 grid gap-3 md:grid-cols-4">
          {SUNO_STEPS.map(([title, body], index) => (
            <li key={title} className="rounded-2xl border border-foreground/10 bg-background/65 p-4">
              <span className="font-display text-3xl font-black text-primary">{index + 1}</span><h3 className="mt-3 font-black text-foreground">{title}</h3><p className="mt-2 text-xs leading-5 text-foreground/55">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="meet-fret" className="grid items-center gap-8 rounded-[2rem] border border-foreground/10 bg-surface px-6 py-10 sm:px-12 md:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.3em] text-secondary">One assistant across the studio</p>
          <h2 id="meet-fret" className="mt-3 font-display text-3xl font-black uppercase text-foreground">Tell Fret what you need</h2>
          <p className="mt-4 max-w-xl text-base leading-7 text-foreground/70">Ask for a backing band, a darker chorus, a vocal setup, different drums, slower practice playback, or help finding the next action. Fret controls the workstation in plain language.</p>
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-col items-center">
          <div className="mb-3 self-stretch rounded-2xl rounded-bl-sm border border-primary/30 bg-background/80 px-4 py-3 text-sm leading-6 text-foreground/85 shadow-[0_14px_40px_rgba(0,0,0,0.45)]">
            Import the song, isolate the singer, then say <strong className="text-primary">“set up karaoke.”</strong>
            <button type="button" onClick={openAssistant} className="mt-2 block text-xs font-black uppercase tracking-wider text-primary hover:text-secondary">Ask Fret →</button>
          </div>
          <FretBot pose="full" mood="rocking" size={250} title="Fret, Riffmancer's skull-bot roadie, headbanging and throwing the horns" className="drop-shadow-[0_24px_40px_rgba(0,0,0,0.55)]" />
        </div>
      </section>

      <section id="genres" aria-labelledby="genres-title" className="scroll-mt-24">
        <p className="text-xs font-black uppercase tracking-[0.3em] text-foreground/45">Create</p>
        <h2 id="genres-title" className="mt-3 text-2xl font-black text-foreground">Start a backing band by genre</h2>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {GENRES.map((genre) => (
            <a key={genre.id} href={hrefFor('create')} onClick={() => { try { window.localStorage.setItem('riffmancer.beatmaker.pendingGenre', genre.id) } catch { /* storage blocked */ } }} className={`group rounded-3xl border p-5 transition hover:border-primary ${genre.primary ? 'border-foreground/15 bg-surface' : 'border-foreground/10 bg-background'}`}>
              <div className="flex items-baseline justify-between gap-3"><h3 className="font-display text-lg font-black uppercase text-foreground group-hover:text-primary">{genre.name}</h3><span className="font-mono text-xs text-foreground/40">{genre.bpm.default} BPM</span></div>
              <p className="mt-2 text-sm leading-6 text-foreground/55">{genre.tagline}</p><span className="mt-4 inline-block text-xs font-black uppercase tracking-wider text-secondary">Start with {genre.name} →</span>
            </a>
          ))}
        </div>
      </section>

      <section aria-labelledby="features">
        <p className="text-xs font-black uppercase tracking-[0.3em] text-foreground/45">What is ready now</p>
        <h2 id="features" className="mt-3 text-2xl font-black text-foreground">A workstation built around musicians, not menus</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(([title, body]) => <div key={title} className="rounded-3xl border border-foreground/10 bg-surface p-6"><h3 className="text-base font-black text-primary">{title}</h3><p className="mt-2 text-sm leading-6 text-foreground/55">{body}</p></div>)}
        </div>
      </section>

      <section className="rounded-[2rem] border border-primary/25 bg-primary/10 px-6 py-12 text-center">
        <img src="/riffmancer-emblem.webp" width={180} height={180} alt="" className="mx-auto mb-6 w-40 rounded-2xl" />
        <p className="font-display text-3xl font-black uppercase text-foreground">Bring the song. Take the mic.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3"><a href={hrefFor('practice')} className="rounded-full bg-primary px-6 py-3 text-sm font-black uppercase tracking-wider text-background hover:bg-secondary">Replace the vocals</a><a href={hrefFor('create')} className="rounded-full border border-foreground/20 px-6 py-3 text-sm font-black uppercase tracking-wider text-foreground/80 hover:border-primary hover:text-primary">Build a backing band</a></div>
      </section>

      <footer className="flex items-center gap-3 border-t border-foreground/10 pt-6 text-xs text-foreground/35"><img src="/riffmancer-emblem.webp" width={40} height={40} alt="" className="h-10 w-10 rounded-lg" /><span>Riffmancer · Local-first rehearsal, creation, and vocal replacement.</span></footer>
    </div>
  )
}
