import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { practiceRepository, WorkspaceConflictError, type PracticeRepository } from './repository'
import {
  defaultPracticeState,
  loadLegacyPracticeState,
  normalizePracticeState,
  removeLegacyPracticeState,
} from './store'
import type { PracticeProjectState, PracticeSaveStatus } from './types'

interface UsePracticeProjectOptions {
  repository?: PracticeRepository
}

export interface PracticeProjectController {
  state: PracticeProjectState
  setState: Dispatch<SetStateAction<PracticeProjectState>>
  revision: number
  saveStatus: PracticeSaveStatus
  conflict: boolean
  reload: () => void
}

export function usePracticeProject(
  projectId: string | null | undefined,
  durationSeconds: number,
  options: UsePracticeProjectOptions = {},
): PracticeProjectController {
  const repository = options.repository ?? practiceRepository
  const safeProjectId = projectId || 'none'
  const [state, setRawState] = useState(() => defaultPracticeState(safeProjectId))
  const [revision, setRevision] = useState(0)
  const [saveStatus, setSaveStatus] = useState<PracticeSaveStatus>('idle')
  const [conflict, setConflict] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const generationRef = useRef(0)
  const revisionRef = useRef(0)
  const lastSavedRef = useRef('')
  const saveRequestRef = useRef(0)
  const saveControllersRef = useRef(new Set<AbortController>())

  const setState: Dispatch<SetStateAction<PracticeProjectState>> = useCallback((update) => {
    setRawState((current) => normalizePracticeState(
      typeof update === 'function' ? update(current) : update,
      safeProjectId,
      durationSeconds,
    ))
  }, [durationSeconds, safeProjectId])

  useEffect(() => {
    const generation = ++generationRef.current
    const controller = new AbortController()
    saveControllersRef.current.forEach((item) => item.abort())
    saveControllersRef.current.clear()
    setLoaded(false)
    setConflict(false)
    setSaveStatus('idle')
    revisionRef.current = 0
    setRevision(0)
    const fallback = defaultPracticeState(safeProjectId)
    setRawState(fallback)
    lastSavedRef.current = JSON.stringify(fallback)

    if (!projectId) {
      setLoaded(true)
      return () => controller.abort()
    }

    void repository.getWorkspace(projectId, controller.signal).then(async (manifest) => {
      if (controller.signal.aborted || generation !== generationRef.current) return
      const legacy = manifest.revision === 0
        ? loadLegacyPracticeState(projectId, durationSeconds)
        : null
      if (legacy) {
        const migrated = normalizePracticeState(legacy, projectId, durationSeconds)
        setRawState(migrated)
        lastSavedRef.current = JSON.stringify(migrated)
        try {
          const saved = await repository.saveWorkspace(projectId, {
            expectedRevision: manifest.revision,
            practice: migrated,
          }, controller.signal)
          if (controller.signal.aborted || generation !== generationRef.current) return
          revisionRef.current = saved.revision
          setRevision(saved.revision)
          setRawState(saved.practice)
          lastSavedRef.current = JSON.stringify(saved.practice)
          removeLegacyPracticeState(projectId)
          setSaveStatus('saved')
        } catch (error) {
          if (controller.signal.aborted || generation !== generationRef.current) return
          if (error instanceof WorkspaceConflictError) {
            setConflict(true)
            setSaveStatus('conflict')
          } else {
            setSaveStatus('error')
          }
        } finally {
          if (!controller.signal.aborted && generation === generationRef.current) setLoaded(true)
        }
        return
      }
      const normalized = normalizePracticeState(manifest.practice, projectId, durationSeconds)
      revisionRef.current = manifest.revision
      setRevision(manifest.revision)
      setRawState(normalized)
      lastSavedRef.current = JSON.stringify(normalized)
      setSaveStatus('saved')
      setLoaded(true)
    }).catch((error: unknown) => {
      if (controller.signal.aborted || generation !== generationRef.current) return
      setSaveStatus(error instanceof WorkspaceConflictError ? 'conflict' : 'error')
      setConflict(error instanceof WorkspaceConflictError)
      setLoaded(true)
    })

    return () => controller.abort()
  }, [durationSeconds, projectId, reloadToken, repository, safeProjectId])

  useEffect(() => {
    if (!projectId || !loaded || conflict || state.projectId !== projectId) return
    const serialized = JSON.stringify(state)
    if (serialized === lastSavedRef.current) return
    const generation = generationRef.current
    const timer = window.setTimeout(() => {
      const request = ++saveRequestRef.current
      const controller = new AbortController()
      saveControllersRef.current.add(controller)
      setSaveStatus('saving')
      void repository.saveWorkspace(projectId, {
        expectedRevision: revisionRef.current,
        practice: state,
      }, controller.signal).then((manifest) => {
        if (controller.signal.aborted || generation !== generationRef.current || request !== saveRequestRef.current) return
        revisionRef.current = manifest.revision
        setRevision(manifest.revision)
        setRawState(manifest.practice)
        lastSavedRef.current = JSON.stringify(manifest.practice)
        setSaveStatus('saved')
      }).catch((error: unknown) => {
        if (controller.signal.aborted || generation !== generationRef.current || request !== saveRequestRef.current) return
        if (error instanceof WorkspaceConflictError) {
          setConflict(true)
          setSaveStatus('conflict')
        } else {
          setSaveStatus('error')
        }
      }).finally(() => saveControllersRef.current.delete(controller))
    }, 300)
    return () => window.clearTimeout(timer)
  }, [conflict, loaded, projectId, repository, state])

  useEffect(() => () => {
    saveControllersRef.current.forEach((controller) => controller.abort())
    saveControllersRef.current.clear()
  }, [])

  const reload = useCallback(() => setReloadToken((value) => value + 1), [])

  return { state, setState, revision, saveStatus, conflict, reload }
}
