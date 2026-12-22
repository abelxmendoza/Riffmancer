import type { CapabilityStatus } from '../../workstation/types'
import { StatusBadge } from './StatusBadge'

interface ToolsWorkspaceProps {
  separationStatus: CapabilityStatus
  onImportFromSuno: () => void
  onOpenMixExport: () => void
}

export function ToolsWorkspace({
  separationStatus,
  onImportFromSuno,
  onOpenMixExport,
}: ToolsWorkspaceProps) {
  return (
    <div id="workspace-panel-tools" role="tabpanel" aria-labelledby="workspace-tab-tools" className="space-y-6">
      <section className="rounded-3xl border border-foreground/10 bg-surface p-6 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">External creation &amp; DAW handoffs</p>
        <h2 className="mt-1 text-2xl font-black text-foreground">Move work cleanly — no silent uploads</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/55">
          Opening an external site sends zero Riffmancer project data. File handoffs use ordinary audio, stem, and take files that you control locally.
        </p>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <article className="flex flex-col justify-between rounded-2xl border border-foreground/10 bg-background/60 p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-foreground">Create with Suno</h3>
                <StatusBadge status="external-service" />
              </div>
              <p className="mt-2 text-xs leading-5 text-foreground/60">
                Opens Suno in a new browser tab so you can generate song ideas there. No Riffmancer audio or project data leaves your machine.
              </p>
            </div>
            <a
              href="https://suno.com/create"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary"
            >
              Open suno.com/create ↗
            </a>
          </article>

          <article className="flex flex-col justify-between rounded-2xl border border-foreground/10 bg-background/60 p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-foreground">Explore Suno Studio</h3>
                <StatusBadge status="external-service" />
              </div>
              <p className="mt-2 text-xs leading-5 text-foreground/60">
                Opens Suno Studio in a new tab. Studio access may require a paid Suno plan; no account connection is implied.
              </p>
            </div>
            <a
              href="https://suno.com/studio-welcome"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-full border border-foreground/20 px-4 py-2 text-xs font-black uppercase tracking-wider text-foreground/85 transition hover:border-primary hover:text-primary"
            >
              Open Suno Studio ↗
            </a>
          </article>

          <article className="flex flex-col justify-between rounded-2xl border border-foreground/10 bg-background/60 p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-foreground">Import from Suno</h3>
                <StatusBadge status="ready-locally" />
              </div>
              <p className="mt-2 text-xs leading-5 text-foreground/60">
                Download audio or stems from Suno, then import those local files into Riffmancer Practice. No API credentials or scraping required.
              </p>
            </div>
            <button
              type="button"
              onClick={onImportFromSuno}
              className="mt-4 inline-flex w-fit items-center rounded-full border border-primary/40 bg-primary/10 px-4 py-2 text-xs font-black uppercase tracking-wider text-primary transition hover:bg-primary hover:text-background"
            >
              Import audio files →
            </button>
          </article>

          <article className="flex flex-col justify-between rounded-2xl border border-foreground/10 bg-background/60 p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-black text-foreground">Continue in another DAW</h3>
                <StatusBadge status="ready-locally" />
              </div>
              <p className="mt-2 text-xs leading-5 text-foreground/60">
                Export original audio, separated WAV stems, and recorded WAV takes to continue editing in Ableton, Logic, Reaper, BandLab, or Soundtrap.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenMixExport}
              className="mt-4 inline-flex w-fit items-center rounded-full border border-foreground/20 px-4 py-2 text-xs font-black uppercase tracking-wider text-foreground/85 transition hover:border-primary hover:text-primary"
            >
              Open Mix &amp; Export →
            </button>
          </article>
        </div>
      </section>

      <section className="rounded-3xl border border-foreground/10 bg-surface p-6 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-foreground/50">Local engines &amp; optional components</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-foreground/10 bg-background/50 p-4">
            <p className="text-sm font-black text-foreground">Backing band audio</p>
            <div className="mt-2"><StatusBadge status="ready-locally" /></div>
            <p className="mt-2 text-xs text-foreground/55">Browser synthesis, drum kit, MIDI, and fretboard run completely offline.</p>
          </div>
          <div className="rounded-2xl border border-foreground/10 bg-background/50 p-4">
            <p className="text-sm font-black text-foreground">Stem separation</p>
            <div className="mt-2"><StatusBadge status={separationStatus} /></div>
            <p className="mt-2 text-xs text-foreground/55">Optional local Demucs worker (`pip install -e &apos;.[separation]&apos;`). Original audio stays immutable.</p>
          </div>
          <div className="rounded-2xl border border-foreground/10 bg-background/50 p-4">
            <p className="text-sm font-black text-foreground">Note transcription</p>
            <div className="mt-2"><StatusBadge status="optional-not-installed" /></div>
            <p className="mt-2 text-xs text-foreground/55">Local spectral bass/guitar tab &amp; MIDI export active in Practice; install optional Basic Pitch (`pip install -e &apos;.[transcription]&apos;`) for neural tracking.</p>
          </div>
          <div className="rounded-2xl border border-foreground/10 bg-background/50 p-4">
            <p className="text-sm font-black text-foreground">Time &amp; pitch stretch</p>
            <div className="mt-2"><StatusBadge status="experimental" /></div>
            <p className="mt-2 text-xs text-foreground/55">Local playback speed and semitone transpose active in Practice (Web Audio engine).</p>
          </div>
        </div>
      </section>
    </div>
  )
}
