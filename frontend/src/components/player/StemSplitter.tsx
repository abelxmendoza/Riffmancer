import { useEffect, useRef, useState } from 'react'
import { listProjects, uploadProject } from '../../services/api'
import type { Project } from '../../types'
import { ProjectLibrary } from '../ProjectLibrary'
import { SeparationWorkspace } from '../SeparationWorkspace'
import { UploadPanel } from '../UploadPanel'
import { openAddAudio, registerAudioHandler } from '../audio/addAudioBus'

/**
 * "Split into stems": the old Stem Lab, now part of the Player. It needs the Riffmancer server
 * running on this computer (Demucs), so it only shows when that server answers.
 */
export function StemSplitter() {
  const [server, setServer] = useState<'checking' | 'up' | 'down'>('checking')
  const [projects, setProjects] = useState<Project[]>([])
  const [selected, setSelected] = useState<Project>()
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState(false)
  /** The song that came in through Add audio, which starts splitting by itself. */
  const [autoId, setAutoId] = useState<string>()
  const section = useRef<HTMLElement>(null)

  useEffect(() => {
    listProjects()
      .then((items) => { setProjects(items); setSelected(items[0]); setServer('up') })
      .catch(() => setServer('down'))
  }, [])

  const upload = async (file: File, auto = false) => {
    setOpen(true)
    setUploading(true)
    setProgress(0)
    setError(undefined)
    try {
      const project = await uploadProject(file, setProgress)
      setProjects((current) => [project, ...current])
      setSelected(project)
      if (auto) setAutoId(project.id)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }
  const uploadRef = useRef(upload)
  uploadRef.current = upload

  useEffect(() => {
    if (server !== 'up') return undefined
    return registerAudioHandler('stems', (handOff) => {
      const type = handOff.audio.type || 'audio/wav'
      const name = handOff.fileName ?? `recording.${type.includes('webm') ? 'webm' : type.includes('ogg') ? 'ogg' : type.includes('mp4') ? 'm4a' : 'wav'}`
      void uploadRef.current(handOff.audio instanceof File ? handOff.audio : new File([handOff.audio], name, { type }), true)
      requestAnimationFrame(() => section.current?.scrollIntoView({ behavior: 'smooth' }))
    })
  }, [server])

  if (server !== 'up') return null

  return (
    <section ref={section} aria-labelledby="stems-heading" className="rounded-[1.5rem] border border-foreground/10 bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="stems-heading" className="text-[11px] font-black uppercase tracking-[0.2em] text-primary">Split into stems</h2>
          <p className="mt-1 text-sm text-foreground/65">Pull a finished song apart into vocals, drums, bass and the rest, then mix or download each one.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => openAddAudio('stems')} className="rounded-full bg-primary px-4 py-2 text-xs font-black text-background hover:bg-secondary">Add a song</button>
          {projects.length > 0 && <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="rounded-full border border-foreground/15 px-4 py-2 text-xs font-bold text-foreground/70 hover:text-foreground">{open ? 'Hide' : `Your splits (${projects.length})`}</button>}
        </div>
      </div>
      {error && <div role="alert" className="mt-3 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200"><strong className="mr-2">Import failed.</strong>{error}</div>}
      {(open || uploading) && (
        <div className="mt-4 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
          <ProjectLibrary projects={projects} selectedId={selected?.id} onSelect={setSelected} />
          <div className="min-w-0 space-y-6">
            <UploadPanel busy={uploading} progress={progress} onFile={(file) => upload(file)} />
            {selected && <SeparationWorkspace key={selected.id} project={selected} autoStart={selected.id === autoId} />}
          </div>
        </div>
      )}
    </section>
  )
}
