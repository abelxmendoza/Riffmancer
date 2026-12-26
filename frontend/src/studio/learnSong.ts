import { rehearse } from '../rehearse/open'
import { loadRehearsal, type RehearsalSong } from '../rehearse/store'
import { findSources } from './sources'
import { loadProject } from './storage'

const NOT = 'riffmancer.learnOwnSong'
/** Learn shows the song that's open in the Studio, until someone adds another one on Learn itself. */
export function followStudio(on: boolean) { try { if (on) window.localStorage.removeItem(NOT); else window.localStorage.setItem(NOT, '1') } catch { /* Learn then shows the Studio's song */ } }
const follows = () => { try { return window.localStorage.getItem(NOT) !== '1' } catch { return true } }

/** The song to learn: the one being sung, or else the last one learned. */
export async function songToLearn(): Promise<RehearsalSong | undefined> {
  const last = await loadRehearsal()
  if (!follows()) return last
  const open = await loadProject()
  if (!open?.sing || (last && (open.sing.rehearsalId ? last.id === open.sing.rehearsalId : last.title === open.name && (last.key ?? 0) === (open.sing.key ?? 0)))) return last
  const files = await findSources(open)
  if (!files.length) return last
  const guide = open.lyrics?.guide
  return rehearse(files, open.lyrics?.text ?? '', open.name, { bpm: open.bpm, root: guide?.root, scale: guide?.scale, key: open.sing.key, times: (open.lyrics?.times ?? []).map((time) => time ?? NaN) })
}
