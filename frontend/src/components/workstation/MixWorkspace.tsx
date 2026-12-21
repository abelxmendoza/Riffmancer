import { openRecorder } from '../../assistant/bus'
import { audioUrl, stemsZipUrl } from '../../services/api'
import type { Project, SeparationJob } from '../../types'
import { DownloadIcon } from '../Icons'
import { StemMixer } from '../StemMixer'
import { StatusBadge } from './StatusBadge'

interface MixWorkspaceProps {
  project?: Project
  job: SeparationJob | null
  onGoToPractice: () => void
  onGoToCreate: () => void
}

export function MixWorkspace({ project, job, onGoToPractice, onGoToCreate }: MixWorkspaceProps) {
  const stemsReady = Boolean(project && job?.status === 'completed')

  return (
    <div id="workspace-panel-mix" role="tabpanel" aria-labelledby="workspace-tab-mix" className="space-y-6">
      <section className="rounded-3xl border border-foreground/10 bg-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Mix &amp; Export</p>
            <h2 className="mt-1 text-2xl font-black text-foreground">Channels, balance, and open-format export</h2>
            <p className="mt-1 max-w-2xl text-sm text-foreground/55">
              Mix owns channel volume, mute, solo, and export. Synth patch design stays under Create so controls are never duplicated.
            </p>
          </div>
          <StatusBadge status="ready-locally" />
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          {project && (
            <a
              href={audioUrl(project.id)}
              download={project.original_filename}
              className="inline-flex items-center gap-2 rounded-full border border-foreground/15 px-4 py-2 text-xs font-bold text-foreground/80 transition hover:border-primary hover:text-primary"
            >
              <DownloadIcon className="h-4 w-4" />
              Export original audio
            </a>
          )}
          {stemsReady && project && (
            <a
              href={stemsZipUrl(project.id)}
              download
              className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary"
            >
              <DownloadIcon className="h-4 w-4" />
              Export stems ZIP
            </a>
          )}
          <button
            type="button"
            onClick={openRecorder}
            className="rounded-full border border-primary/40 bg-primary/10 px-4 py-2 text-xs font-bold text-primary transition hover:bg-primary hover:text-background"
          >
            Export saved takes
          </button>
        </div>
      </section>

      {stemsReady && project && job ? (
        <StemMixer projectId={project.id} job={job} />
      ) : (
        <section className="rounded-3xl border border-dashed border-foreground/15 bg-surface/60 p-8 text-center">
          <p className="text-lg font-black text-foreground">
            {project ? `No separated stems for "${project.title}" yet` : 'No song selected for stem mixing yet'}
          </p>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-foreground/55">
            {project
              ? 'Run local Demucs separation in Practice to unlock individual vocal, drum, bass, and other mixer channels.'
              : 'Import a song in Practice to mix stems, or adjust live backing-band channel levels in Create.'}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onGoToPractice}
              className="rounded-full bg-primary px-5 py-2.5 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary"
            >
              Open Practice
            </button>
            <button
              type="button"
              onClick={onGoToCreate}
              className="rounded-full border border-foreground/15 px-5 py-2.5 text-xs font-black uppercase tracking-wider text-foreground/75 transition hover:border-primary hover:text-foreground"
            >
              Open Backing Band
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
