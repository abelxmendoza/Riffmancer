/** Build metadata is public and contains no project or recording data. */
export interface BuildInfo {
  buildId: string
  revision: string
  builtAt: string
}

export function parseBuildInfo(value: unknown): BuildInfo | undefined {
  if (!value || typeof value !== 'object') return undefined
  const info = value as Partial<BuildInfo>
  if (typeof info.buildId !== 'string' || !info.buildId.trim() || info.buildId.length > 128) return undefined
  if (typeof info.revision !== 'string' || typeof info.builtAt !== 'string' || !Number.isFinite(Date.parse(info.builtAt))) return undefined
  return { buildId: info.buildId, revision: info.revision.slice(0, 40), builtAt: info.builtAt }
}

export const updateAvailable = (runningId: string, latest: BuildInfo) => Boolean(runningId && runningId !== latest.buildId)

/** Screens with in-memory work can save or block a reload while an operation is in progress. */
type UpdateGuard = () => void | Promise<void>
const guards = new Set<UpdateGuard>()

export function registerUpdateGuard(guard: UpdateGuard): () => void {
  guards.add(guard)
  return () => { guards.delete(guard) }
}

export async function prepareForUpdate(): Promise<void> {
  for (const guard of [...guards]) await guard()
}

/** Preserve the current hash route while bypassing a cached HTML shell. */
export function updateLocation(href: string, buildId: string): string {
  const url = new URL(href)
  url.searchParams.set('riffmancer-update', buildId)
  return url.toString()
}
