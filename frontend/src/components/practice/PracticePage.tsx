import { useEffect, useState } from 'react'
import { hrefFor } from '../../lib/route'
import { listProjects, uploadProject } from '../../services/api'
import { consumePendingProjectId, PROJECT_INGESTED_EVENT, SELECT_PROJECT_EVENT } from '../../takes/store'
import type { Project } from '../../types'
import { loadWorkstationPrefs, saveWorkstationPrefs } from '../../workstation/state'
import { projectTransport } from '../../workstation/transport'
import { EYEBROW, PAGE_TITLE } from '../ui/PlayButton'
import { GlobalTransport } from './GlobalTransport'
import { PracticeWorkspace } from './PracticeWorkspace'

/**
 * Play → Practice: rehearse a real song. Loop a part, slow it down or shift its pitch, focus a stem,
 * tune up, follow a song map and lyrics, and sing or play over it. Songs live in the local server's
 * library (the same one the Player splits into stems), so this page needs Riffmancer on your computer.
 */
export function PracticePage() {
  const [projects, setProjects] = useState<Project[]>([])
  const [selected, setSelected] = useState<Project>()
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string>()
  const [offline, setOffline] = useState(false)
  const [prefs, setPrefs] = useState(loadWorkstationPrefs)

  useEffect(() => {
    projectTransport.setLoopEnabled(prefs.loopEnabled)
    projectTransport.setCountInBars(prefs.countInBars)
    saveWorkstationPrefs({ ...prefs, selectedProjectId: selected?.id ?? prefs.selectedProjectId })
  }, [prefs, selected?.id])

  useEffect(() => {
    const preferred = consumePendingProjectId() ?? loadWorkstationPrefs().selectedProjectId
    listProjects()
      .then((items) => {
        setProjects(items)
        setSelected((preferred ? items.find((item) => item.id === preferred) : undefined) ?? items[0])
      })
      .catch(() => setOffline(true))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const onIngested = (event: Event) => {
      const project = (event as CustomEvent<Project>).detail
      if (!project) return
      setProjects((current) => [project, ...current.filter((item) => item.id !== project.id)])
      setSelected(project)
      setOffline(false)
    }
    const onSelect = (event: Event) => {
      const id = (event as CustomEvent<string>).detail
      setProjects((current) => {
        const match = current.find((item) => item.id === id)
        if (match) setSelected(match)
        return current
      })
    }
    window.addEventListener(PROJECT_INGESTED_EVENT, onIngested)
    window.addEventListener(SELECT_PROJECT_EVENT, onSelect)
    return () => {
      window.removeEventListener(PROJECT_INGESTED_EVENT, onIngested)
      window.removeEventListener(SELECT_PROJECT_EVENT, onSelect)
    }
  }, [])

  const upload = async (file: File) => {
    setUploading(true)
    setProgress(0)
    setError(undefined)
    try {
      const project = await uploadProject(file, setProgress)
      setProjects((current) => [project, ...current.filter((item) => item.id !== project.id)])
      setSelected(project)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not import that song.')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={EYEBROW}>Play</p>
          <h1 className={PAGE_TITLE}>Practice</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-foreground/60">
            Loop the hard part, slow it down, mute your instrument, tune up, and sing or play over a real song.
          </p>
        </div>
      </header>

      {offline ? (
        <section className="rounded-3xl border border-foreground/10 bg-surface p-5 text-sm leading-6 text-foreground/65">
          <p>Practice uses songs imported on your own computer, so it needs Riffmancer running there (the local server).</p>
          <p className="mt-2">On the website you can still <a href={hrefFor('learn')} className="font-bold text-primary underline underline-offset-4">play along to Fret's songs in Learn</a> or <a href={hrefFor('riff')} className="font-bold text-primary underline underline-offset-4">jam with Fret</a>.</p>
        </section>
      ) : (
        <>
          <GlobalTransport
            hasProject={Boolean(selected)}
            onLoopChange={(loopEnabled) => setPrefs((current) => ({ ...current, loopEnabled }))}
            onCountInChange={(countInBars) => setPrefs((current) => ({ ...current, countInBars }))}
          />
          <PracticeWorkspace
            projects={projects}
            selected={selected}
            loading={loading}
            uploading={uploading}
            progress={progress}
            error={error}
            onSelect={setSelected}
            onUpload={(file) => void upload(file)}
          />
        </>
      )}
    </div>
  )
}
