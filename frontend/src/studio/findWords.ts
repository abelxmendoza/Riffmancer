import { fetchSunoSong } from './sunoImport'
import { stemKind, sunoIdFrom, sunoShareCode } from './sunoSong'

/** Finding a song's words: in a dropped text file, or on the Suno page of any song file that carries its id. */

export interface FoundWords { text: string; title?: string; from: string }

const latin = async (part: Blob) => new TextDecoder('latin1').decode(await part.arrayBuffer())

/** The Suno ids in a set of files, sung versions first: an instrumental has an id of its own, and no words. */
export async function sunoIdsIn(files: readonly File[]): Promise<string[]> {
  const sung: string[] = [], rest: string[] = []
  for (const file of files) {
    if (stemKind(file.name) === 'words' || /\.zip$/i.test(file.name)) continue
    const id = sunoIdFrom(await latin(file.slice(0, 65536))) ?? sunoIdFrom(await latin(file.slice(-65536)))
    if (id) (stemKind(file.name) === 'band' ? rest : sung).push(id)
  }
  return [...new Set([...sung, ...rest])]
}

/** Tries each id until one has words. Throws the plain reason when Suno couldn't be asked. */
export async function wordsFromIds(ids: readonly string[]): Promise<FoundWords | undefined> {
  let problem: unknown
  for (const id of ids) {
    try {
      const song = await fetchSunoSong({ id })
      if (song.lyrics.trim()) return { text: song.lyrics, title: song.title || undefined, from: 'Suno' }
    } catch (reason) { problem = reason }
  }
  if (problem) throw problem
  return undefined
}

export async function findWords(files: readonly File[]): Promise<FoundWords | undefined> {
  const note = files.find((file) => stemKind(file.name) === 'words')
  const text = note && (await note.text()).trim()
  return note && text ? { text, from: note.name } : wordsFromIds(await sunoIdsIn(files))
}

/** What someone typed in the lyrics box: the words themselves, or a link to the song on Suno. */
export async function wordsFromBox(typed: string): Promise<FoundWords> {
  const text = typed.trim()
  if (!/^\S*suno\.com\/\S+$/i.test(text)) return { text, from: 'you' }
  const id = sunoIdFrom(text), share = sunoShareCode(text)
  if (!id && !share) throw new Error("That isn't a link to one song. Open the song on Suno and copy its link.")
  const song = await fetchSunoSong(id ? { id } : { share })
  if (!song.lyrics.trim()) throw new Error('That version has no lyrics on Suno. Paste the words instead.')
  return { text: song.lyrics, title: song.title || undefined, from: 'Suno' }
}
