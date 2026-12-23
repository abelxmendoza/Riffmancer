import type { Project, SeparationJob } from '../../types'
import { StatusBadge } from './StatusBadge'

interface SunoKaraokeGuideProps {
  project?: Project
  separationJob: SeparationJob | null
  uploading?: boolean
  onImport: (file: File) => void
  onPrepare: () => void
  onMuteVocals: () => void
  onExtractLyrics: () => void
  onRecord: () => void
}

export function SunoKaraokeGuide({
  project,
  separationJob,
  uploading = false,
  onImport,
  onPrepare,
  onMuteVocals,
  onExtractLyrics,
  onRecord,
}: SunoKaraokeGuideProps) {
  const separating = separationJob?.status === 'queued' || separationJob?.status === 'running'
  const stemsReady = separationJob?.status === 'completed'

  const setUpKaraoke = () => {
    onMuteVocals()
    onExtractLyrics()
  }

  return (
    <section aria-label="Suno vocal replacement" className="rounded-3xl border border-primary/25 bg-primary/[0.04] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-primary">Suno → your voice</p>
            <StatusBadge status="external-service" />
            <StatusBadge status={separating ? 'processing-locally' : stemsReady ? 'ready-locally' : 'optional-not-installed'} />
          </div>
          <h2 className="mt-2 text-xl font-black text-foreground">Replace an AI vocal with your own performance</h2>
          <p className="mt-2 text-sm leading-6 text-foreground/60">
            Create and download a song in Suno, import audio you have the right to use, then Riffmancer isolates the original singer locally and guides your replacement take.
          </p>
          <p className="mt-1 text-xs text-foreground/45">Suno is an external service. Riffmancer does not send your imported audio back to Suno.</p>
        </div>
        <a
          href="https://suno.com/create"
          target="_blank"
          rel="noreferrer"
          className="rounded-full border border-violet-400/40 bg-violet-400/10 px-4 py-2 text-xs font-black text-violet-200 hover:bg-violet-400/20"
        >
          Create a song in Suno ↗
        </a>
      </div>

      <ol className="mt-5 grid gap-3 md:grid-cols-4">
        <li className="rounded-2xl border border-foreground/10 bg-background/60 p-3">
          <span className="font-mono text-[10px] font-black text-primary">1 · IMPORT</span>
          <p className="mt-1 text-xs text-foreground/60">Download your finished Suno song, vocals included.</p>
          <label className="mt-3 inline-flex cursor-pointer rounded-full bg-primary px-3 py-1.5 text-[11px] font-black text-background hover:bg-secondary">
            {uploading ? 'Importing…' : project ? 'Import another song' : 'Import downloaded song'}
            <input
              type="file"
              className="sr-only"
              disabled={uploading}
              accept="audio/wav,audio/mpeg,audio/flac,audio/mp4,audio/aac,audio/ogg,audio/webm"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) onImport(file)
                event.target.value = ''
              }}
            />
          </label>
        </li>

        <li className="rounded-2xl border border-foreground/10 bg-background/60 p-3">
          <span className="font-mono text-[10px] font-black text-primary">2 · ISOLATE</span>
          <p className="mt-1 text-xs text-foreground/60">Split the singer from the instrumental with local Demucs.</p>
          <button type="button" disabled={!project || separating || stemsReady} onClick={onPrepare} className="mt-3 rounded-full border border-primary/40 px-3 py-1.5 text-[11px] font-black text-primary disabled:opacity-40">
            {separating ? separationJob?.stage || 'Processing locally…' : stemsReady ? 'Vocal isolated' : 'Isolate the original vocal'}
          </button>
        </li>

        <li className="rounded-2xl border border-foreground/10 bg-background/60 p-3">
          <span className="font-mono text-[10px] font-black text-primary">3 · KARAOKE</span>
          <p className="mt-1 text-xs text-foreground/60">Mute the original vocal and build a timed lyric guide.</p>
          <button type="button" disabled={!stemsReady} onClick={setUpKaraoke} className="mt-3 rounded-full border border-primary/40 px-3 py-1.5 text-[11px] font-black text-primary disabled:opacity-40">
            Set up karaoke
          </button>
        </li>

        <li className="rounded-2xl border border-foreground/10 bg-background/60 p-3">
          <span className="font-mono text-[10px] font-black text-primary">4 · RECORD</span>
          <p className="mt-1 text-xs text-foreground/60">Sing over the instrumental, then compare and refine takes.</p>
          <button type="button" disabled={!stemsReady} onClick={onRecord} className="mt-3 rounded-full bg-primary px-3 py-1.5 text-[11px] font-black text-background disabled:opacity-40">
            Record my vocal
          </button>
        </li>
      </ol>
    </section>
  )
}
