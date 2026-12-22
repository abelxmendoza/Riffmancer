import { openAddAudio } from '../components/audio/addAudioBus'
import { editSheetSong, sheetSong } from '../lyrics/sheet'
import { applyEdits } from '../song/edit'
import { addBot } from './fretChat'
import { soundOptionActions, soundReply } from './soundChat'

/**
 * Sound talk on pages other than Create (Instruments, Learn, the Studio…): the edit goes into the
 * same song and undo history through the sheet editor. True when the message was a sound ask.
 */
export function handleSoundChat(text: string): boolean {
  const song = sheetSong()
  const reply = soundReply(text, song)
  if (!reply) return false
  if (reply.listenFx) { addBot(reply.text); openAddAudio('fx'); return true }
  if (!reply.edits.length) { addBot(reply.text); return true }
  if (!song) return false
  const outcome = applyEdits(song, reply.edits)
  if (!outcome.summaries.length) { addBot(outcome.errors.join(' ') || "That didn't change anything."); return true }
  editSheetSong(outcome.song, outcome.summaries[0])
  const said = outcome.summaries.map((line) => line.charAt(0).toUpperCase() + line.slice(1)).join('. ')
  addBot(`🎛️ ${reply.text ? `${reply.text} ` : ''}${said}.${outcome.errors.length ? ` (${outcome.errors.join(' ')})` : ''}`, reply.options && reply.part ? { actions: soundOptionActions(outcome.song, reply.part) } : {})
  return true
}
