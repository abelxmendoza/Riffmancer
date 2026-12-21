import { openRecorder } from '../../assistant/bus'
import { isFeatureEnabled } from '../../lib/features'
import type { Project } from '../../types'
import { ProjectLibrary } from '../ProjectLibrary'
import { SeparationWorkspace } from '../SeparationWorkspace'
import { UploadPanel } from '../UploadPanel'
import { StatusBadge } from './StatusBadge'

interface PracticeWorkspaceProps {
  projects: Project[]
  selected?: Project
  loading: boolean
  uploading: boolean
  progress: number
  error?: string
  onSelect: (project: Project) => void
  onUpload: (file: File) => void
}

export function PracticeWorkspace({
  projects,
  selected,
  loading,
  uploading,
  progress,
  error,
  onSelect,
  onUpload,
}: PracticeWorkspaceProps) {
  const tunerEnabled = isFeatureEnabled('micTuner')
  const chartsEnabled = isFeatureEnabled('charts')

  return (
    <div id="workspace-panel-practice" role="tabpanel" aria-labelledby="workspace-tab-practice" className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <ProjectLibrary projects={projects} selectedId={selected?.id} onSelect={onSelect} />

      <main className="min-w-0 space-y-6">
        <UploadPanel busy={uploading} progress={progress} onFile={onUpload} />

        {error && (
          <div role="alert" className="rounded-2xl border border-red-500/20 bg-red-500/10 px-5 py-4 text-sm text-red-200">
            <strong className="mr-2">Import failed.</strong>{error}
          </div>
        )}

        {loading && (
          <div className="rounded-3xl border border-foreground/10 bg-surface p-16 text-center text-sm text-foreground/50">
            Opening local library…
          </div>
        )}

        {!loading && selected && <SeparationWorkspace project={selected} />}

        {!loading && !selected && (
          <section className="grid min-h-72 place-items-center rounded-3xl border border-dashed border-foreground/10 bg-foreground/[0.015] p-8 text-center">
            <div>
              <img src="/riffmancer-emblem.webp" width={140} height={140} alt="" className="mx-auto mb-5 w-36 rounded-2xl" />
              <p className="text-2xl font-black text-foreground">Your rehearsal workspace starts here.</p>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-foreground/55">
                Import a song above (including audio downloaded from Suno or any local WAV/MP3/FLAC/M4A/WEBM). Riffmancer keeps the original immutable and opens a synchronized waveform and stem workspace.
              </p>
            </div>
          </section>
        )}

        <section aria-label="Practice modules" className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-foreground/10 bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-foreground">Charts &amp; Tab</h3>
              <StatusBadge status={chartsEnabled ? 'experimental' : 'optional-not-installed'} />
            </div>
            <p className="mt-2 text-xs leading-5 text-foreground/55">
              Synchronized note transcription, fretboard mapping, and editable bass/guitar tablature arrive in Slice 3 (Basic Pitch optional component).
            </p>
          </div>

          <div className="rounded-2xl border border-foreground/10 bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-foreground">Instrument Tuner</h3>
              <StatusBadge status={tunerEnabled ? 'ready-locally' : 'experimental'} />
            </div>
            <p className="mt-2 text-xs leading-5 text-foreground/55">
              Local microphone pitch detection engine is stabilized; the Practice tuner panel connects to your selected tuning in Slice 2.
            </p>
          </div>

          <div className="rounded-2xl border border-foreground/10 bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-foreground">Takes</h3>
              <StatusBadge status="ready-locally" />
            </div>
            <p className="mt-2 text-xs leading-5 text-foreground/55">
              Record microphone or band takes locally, rename them, and send them into the local Stem Lab pipeline.
            </p>
            <button
              type="button"
              onClick={openRecorder}
              className="mt-3 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-[11px] font-bold text-primary transition hover:bg-primary hover:text-background"
            >
              Open Recorder dock
            </button>
          </div>
        </section>
      </main>
    </div>
  )
}
