/**
 * The genre you're working in, shared by every page: Create sets it with each song, and the
 * Studio, Riff Lab jam and Keys start from it. Changing it on any of those pages changes it here too.
 */
const KEY = 'riffmancer:genre'

export function getCurrentGenre(): string | undefined {
  try { return window.localStorage.getItem(KEY) ?? undefined } catch { return undefined }
}

export function setCurrentGenre(id: string | undefined) {
  if (!id) return
  try { window.localStorage.setItem(KEY, id) } catch { /* private mode: pages keep their own */ }
}

/** The shared genre if the page offers it, else the page's own fallback. */
export function startingGenre<T extends { id: string }>(options: readonly T[], fallback: string): string {
  const current = getCurrentGenre()
  return current && options.some((option) => option.id === current) ? current : fallback
}
