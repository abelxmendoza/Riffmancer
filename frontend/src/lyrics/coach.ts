const ENDPOINT = '/api/lyrics'

export async function probeCoach(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetcher(ENDPOINT, { headers: { accept: 'application/json' } })
    if (!response.ok) return false
    return ((await response.json()) as { live?: boolean }).live === true
  } catch {
    return false
  }
}

export async function askCoach(input: { ask: string; lyrics: string; genre?: string; bpm?: number; feeling?: string }, fetcher: typeof fetch = fetch): Promise<string> {
  const response = await fetcher(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })
  const body = (await response.json().catch(() => ({}))) as { answer?: string; error?: string }
  if (!response.ok || !body.answer) throw new Error(body.error ?? `The coach answered ${response.status}`)
  return body.answer
}

/** Ask the live coach for three rewrites of one line (darker, plainer, stranger) as JSON text. */
export async function askDoctor(input: { line: string; lyrics: string; genre?: string; bpm?: number; feeling?: string }, fetcher: typeof fetch = fetch): Promise<string> {
  const response = await fetcher(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...input, mode: 'doctor' }) })
  const body = (await response.json().catch(() => ({}))) as { answer?: string; error?: string }
  if (!response.ok || !body.answer) throw new Error(body.error ?? `The coach answered ${response.status}`)
  return body.answer
}
