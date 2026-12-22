import { isFeatureEnabled } from '../../lib/features'
import type { CreateSubview } from '../../workstation/types'
import { BeatMaker } from '../beatmaker/BeatMaker'
import { ArrangementPanel } from './ArrangementPanel'
import { StatusBadge } from './StatusBadge'

interface CreateWorkspaceProps {
  subview: CreateSubview
  onSubviewChange: (subview: CreateSubview) => void
}

const SUBVIEWS: ReadonlyArray<{ id: CreateSubview; label: string }> = [
  { id: 'band', label: 'Backing Band' },
  { id: 'arrangement', label: 'Arrangement' },
  { id: 'tracks', label: 'Tracks' },
]

export function CreateWorkspace({ subview, onSubviewChange }: CreateWorkspaceProps) {
  const arrangementReady = isFeatureEnabled('sectionArrangements')
  const tracksReady = isFeatureEnabled('multitrackEditor')

  return (
    <div id="workspace-panel-create" role="tabpanel" aria-labelledby="workspace-tab-create" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border border-foreground/15 bg-surface p-1" role="group" aria-label="Create views">
          {SUBVIEWS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={subview === item.id}
              onClick={() => onSubviewChange(item.id)}
              className={`rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-wider transition ${
                subview === item.id
                  ? 'bg-primary text-background'
                  : 'text-foreground/60 hover:text-foreground'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <StatusBadge status="ready-locally" detail="Tone.js backing band runs locally in your browser" />
      </div>

      {subview === 'band' && <BeatMaker progressiveDisclosure />}

      {subview === 'arrangement' && arrangementReady && (
        <ArrangementPanel onBackToBand={() => onSubviewChange('band')} />
      )}

      {subview === 'arrangement' && !arrangementReady && (
        <section className="rounded-3xl border border-foreground/10 bg-surface p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Song sections &amp; variations</p>
              <h2 className="mt-1 text-2xl font-black text-foreground">Arrangement editor</h2>
            </div>
            <StatusBadge status={arrangementReady ? 'experimental' : 'optional-not-installed'} />
          </div>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-foreground/60">
            Section-aware arrangement generation (intro, verse, chorus, bridge, per-part variations, preview-before-apply, and undoable history) ships in Slice 4. Your Backing Band A/B grooves, fills, and chord progression continue working locally today.
          </p>
          <button
            type="button"
            onClick={() => onSubviewChange('band')}
            className="mt-5 rounded-full bg-primary px-5 py-2.5 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary"
          >
            Back to Backing Band
          </button>
        </section>
      )}

      {subview === 'tracks' && (
        <section className="rounded-3xl border border-foreground/10 bg-surface p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Focused multitrack timeline</p>
              <h2 className="mt-1 text-2xl font-black text-foreground">Tracks</h2>
            </div>
            <StatusBadge status={tracksReady ? 'experimental' : 'optional-not-installed'} />
          </div>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-foreground/60">
            The focused multitrack timeline for recorded takes, generated parts, imported audio, and stems (move, trim, split, duplicate, loop, fade, gain, mute, solo, pan) ships in Slice 5. Record takes right now with the collapsible Recorder dock.
          </p>
          <button
            type="button"
            onClick={() => onSubviewChange('band')}
            className="mt-5 rounded-full bg-primary px-5 py-2.5 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary"
          >
            Back to Backing Band
          </button>
        </section>
      )}
    </div>
  )
}
