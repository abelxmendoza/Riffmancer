import type { AnalysisJob, ChartTarget, LyricLine, Project, ProjectAnalysis, ProjectChart, ProjectLyrics, SeparationJob, StemName, TranscribedNote, TranscriptionJob, WorkspaceManifestPayload, WorkspacePracticePayload } from '../types'

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: string }
    return body.detail ?? `Request failed (${response.status})`
  } catch {
    return `Request failed (${response.status})`
  }
}

export async function listProjects(): Promise<Project[]> {
  const response = await fetch('/api/projects')
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<Project[]>
}

export function uploadProject(file: File, onProgress: (progress: number) => void): Promise<Project> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    const body = new FormData()
    body.append('file', file)
    request.open('POST', '/api/projects')
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100))
    })
    request.addEventListener('load', () => {
      let payload: Project | { detail?: string }
      try {
        payload = JSON.parse(request.responseText) as Project | { detail?: string }
      } catch {
        reject(new Error(`Upload failed (${request.status || 'network error'})`))
        return
      }
      if (request.status >= 200 && request.status < 300) resolve(payload as Project)
      else reject(new Error(('detail' in payload && payload.detail) || `Upload failed (${request.status})`))
    })
    request.addEventListener('error', () => reject(new Error('Could not reach the local Riffmancer service.')))
    request.send(body)
  })
}

export const audioUrl = (projectId: string): string => `/api/projects/${projectId}/audio`

export async function getSeparation(projectId: string): Promise<SeparationJob | null> {
  const response = await fetch(`/api/projects/${projectId}/separation`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<SeparationJob>
}

export async function startSeparation(projectId: string): Promise<SeparationJob> {
  const response = await fetch(`/api/projects/${projectId}/separation`, { method: 'POST' })
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<SeparationJob>
}

export const stemAudioUrl = (projectId: string, stem: StemName): string =>
  `/api/projects/${projectId}/separation/stems/${stem}`

export const stemDownloadUrl = (projectId: string, stem: StemName): string =>
  `${stemAudioUrl(projectId, stem)}?download=true`

export const stemsZipUrl = (projectId: string): string =>
  `/api/projects/${projectId}/separation/download`

export async function getTranscription(projectId: string, stem: StemName): Promise<TranscriptionJob | null> {
  const response = await fetch(`/api/projects/${projectId}/transcription/${stem}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<TranscriptionJob>
}

export async function startTranscription(projectId: string, stem: StemName): Promise<TranscriptionJob> {
  const response = await fetch(`/api/projects/${projectId}/transcription/${stem}`, { method: 'POST' })
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<TranscriptionJob>
}

export const transcriptionMidiUrl = (projectId: string, stem: StemName): string =>
  `/api/projects/${projectId}/transcription/${stem}/midi`

/** External AI control queue (backend must run with RIFFMANCER_AI_CONTROL=1). */
export async function fetchPendingControlCommands(): Promise<unknown[]> {
  const response = await fetch('/api/control/pending')
  if (!response.ok) throw new Error(await readError(response))
  const body = (await response.json()) as { commands?: unknown[] }
  return body.commands ?? []
}

export async function fetchControlStatus(): Promise<{ enabled: boolean; queued: number }> {
  const response = await fetch('/api/control/status')
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<{ enabled: boolean; queued: number }>
}

export async function getAnalysis(projectId: string, signal?: AbortSignal): Promise<AnalysisJob | null> {
  const response = await fetch(`/api/projects/${projectId}/analysis`, { signal })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<AnalysisJob>
}

export async function runAnalysis(projectId: string): Promise<AnalysisJob> {
  const response = await fetch(`/api/projects/${projectId}/analysis`, { method: 'POST' })
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<AnalysisJob>
}

/** Starts local analysis and polls until completion (for one-shot callers like Live import). */
export async function waitForAnalysis(projectId: string, timeoutMs = 45_000): Promise<ProjectAnalysis | null> {
  let job: AnalysisJob | null = await runAnalysis(projectId).catch(async () => getAnalysis(projectId))
  const deadline = Date.now() + timeoutMs
  while (job && (job.status === 'queued' || job.status === 'running') && Date.now() < deadline) {
    await new Promise((resolve) => window.setTimeout(resolve, 400))
    job = await getAnalysis(projectId)
  }
  return job?.status === 'completed' ? job.result : null
}

export async function getWorkspacePayload(projectId: string, signal?: AbortSignal): Promise<WorkspaceManifestPayload> {
  const response = await fetch(`/api/projects/${projectId}/workspace`, { signal })
  if (!response.ok) {
    const error = new Error(await readError(response)) as Error & { status?: number }
    error.status = response.status
    throw error
  }
  return response.json() as Promise<WorkspaceManifestPayload>
}

export async function saveWorkspacePayload(
  projectId: string,
  payload: { expected_revision: number; practice: WorkspacePracticePayload },
  signal?: AbortSignal,
): Promise<WorkspaceManifestPayload> {
  const response = await fetch(`/api/projects/${projectId}/workspace`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  })
  if (!response.ok) {
    const error = new Error(await readError(response)) as Error & { status?: number }
    error.status = response.status
    throw error
  }
  return response.json() as Promise<WorkspaceManifestPayload>
}

export async function getLyrics(projectId: string): Promise<ProjectLyrics | null> {
  const response = await fetch(`/api/projects/${projectId}/lyrics`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<ProjectLyrics>
}

export async function extractLyrics(projectId: string, model: 'tiny' | 'base' | 'small' = 'base'): Promise<ProjectLyrics> {
  const response = await fetch(`/api/projects/${projectId}/lyrics?model=${model}`, { method: 'POST' })
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<ProjectLyrics>
}

export async function saveLyrics(projectId: string, lines: LyricLine[]): Promise<ProjectLyrics> {
  const response = await fetch(`/api/projects/${projectId}/lyrics`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lines }),
  })
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<ProjectLyrics>
}

export async function getChart(projectId: string, target: ChartTarget): Promise<ProjectChart | null> {
  const response = await fetch(`/api/projects/${projectId}/charts/${target}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<ProjectChart>
}

export async function transcribeChart(projectId: string, target: ChartTarget, tuningId?: string): Promise<ProjectChart> {
  const query = tuningId ? `?tuning_id=${encodeURIComponent(tuningId)}` : ''
  const response = await fetch(`/api/projects/${projectId}/charts/${target}${query}`, { method: 'POST' })
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<ProjectChart>
}

export async function saveChart(
  projectId: string,
  target: ChartTarget,
  notes: TranscribedNote[],
  tuningId?: string,
): Promise<ProjectChart> {
  const response = await fetch(`/api/projects/${projectId}/charts/${target}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tuning_id: tuningId, notes }),
  })
  if (!response.ok) throw new Error(await readError(response))
  return response.json() as Promise<ProjectChart>
}

export const chartMidiUrl = (projectId: string, target: ChartTarget, bpm = 120): string =>
  `/api/projects/${projectId}/charts/${target}/midi?bpm=${Math.round(bpm)}`
