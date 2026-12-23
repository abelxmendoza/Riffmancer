import type { PracticeAction } from './bus'

/**
 * Fret's words on the Practice page: stem focus ("karaoke", "vocals only", "mute the bass"), pitch
 * ("drop 2 semitones"), speed ("slow it to 75%"), lyrics, the vocal pitch guide, vocal overdubs,
 * "how did I do?" on your latest take and bass/guitar tab.
 * Pure: returns what to do and what to say; the Practice page carries it out.
 */
export function practiceCommand(input: string): { actions: PracticeAction[]; said: string } | undefined {
  const text = input.toLowerCase().trim()
  const actions: PracticeAction[] = []
  const said: string[] = []

  const singOver = /\b(sing over|replace|swap( out)?|my own vocals?)\b.*\b(suno|song|vocals?|singer|ai)\b|\bsuno\b.*\b(karaoke|sing|vocals?)\b/.test(text)
  if (singOver || /\b(split|separate|stem) (the |this |my )?(song|track|stems?)\b/.test(text)) {
    actions.push({ type: 'splitSong' }); said.push('started splitting the singer from the band (a few minutes on your computer)')
  }
  if (singOver) {
    actions.push({ type: 'stemPreset', presetId: 'mute-vocals' }); said.push('the original vocal gets muted when it is done. Paste the lyrics in "Get the words up" and hit record when you are ready')
  } else if (/\b(karaoke|mute (the )?vocals?|no vocals?|remove (the )?vocals?|instrumental( mix| mode)?)\b/.test(text)) {
    actions.push({ type: 'stemPreset', presetId: 'mute-vocals' }); said.push('muted the vocals (karaoke)')
  } else if (/\b(guide vocals?|vocals? down|lower (the )?vocals?|quieter vocals?|turn (the )?vocals? down)\b/.test(text)) {
    actions.push({ type: 'stemPreset', presetId: 'vocals-down' }); said.push('turned the vocals down to a guide so you can sing over them')
  } else if (/\b(solo (the )?vocals?|isolate (the )?vocals?|just (the )?vocals?|vocals? only)\b/.test(text)) {
    actions.push({ type: 'stemPreset', presetId: 'solo-vocals' }); said.push('soloed the vocals')
  } else if (/\b(vocal boost|boost (the )?vocals?|louder vocals?|bring (the )?vocals? up)\b/.test(text)) {
    actions.push({ type: 'stemPreset', presetId: 'vocal-boost' }); said.push('brought the vocals forward')
  } else if (/\b(mute|no|without|drop) (the |my )?bass\b/.test(text)) {
    actions.push({ type: 'stemPreset', presetId: 'mute-bass' }); said.push('muted the bass so you can play it')
  } else if (/\b(mute|no|without|drop) (the |my )?drums\b/.test(text)) {
    actions.push({ type: 'stemPreset', presetId: 'mute-drums' }); said.push('muted the drums so you can play them')
  } else if (/\b(full mix|everything back|all (the )?stems)\b/.test(text)) {
    actions.push({ type: 'stemPreset', presetId: 'full-mix' }); said.push('put the full mix back')
  } else if (/\b(help me sing|practice singing|sing along|vocal rehearsal)\b/.test(text)) {
    actions.push({ type: 'stemPreset', presetId: 'vocals-down' }, { type: 'openVocalTuner' }); said.push('turned the vocals down to a guide and opened the vocal pitch guide')
  }

  const pitch = text.match(/\b(drop|lower|down|raise|higher|up)\b.*?\b([1-6])\s*(semitones?|half[\s-]?steps?|st)\b/)
  if (pitch) {
    const down = /^(drop|lower|down)$/.test(pitch[1])
    const amount = Number(pitch[2])
    actions.push({ type: 'pitchShift', delta: down ? -amount : amount })
    said.push(`${down ? 'lowered' : 'raised'} the song ${amount} semitone${amount > 1 ? 's' : ''}`)
  } else if (/\b(reset|original) (the )?(pitch|key)\b/.test(text)) {
    actions.push({ type: 'pitchShift', semitones: 0 }); said.push('put the song back in its original key')
  }

  const speed = text.match(/\b(?:to|at)\s+(50|55|60|65|70|75|80|85|90|95|100|110|120|125)\s*%/)
  if (speed && /\b(slow|speed|practice|play|song|tempo)\b/.test(text)) {
    actions.push({ type: 'speed', rate: Number(speed[1]) / 100 }); said.push(`set the speed to ${speed[1]}%`)
  } else if (/\b(normal|full|original) speed\b/.test(text)) {
    actions.push({ type: 'speed', rate: 1 }); said.push('back to full speed')
  } else if (/\bslow (it |this |the song )?down\b/.test(text)) {
    actions.push({ type: 'speed', delta: -0.1 }); said.push('slowed it down 10%')
  }

  if (/\b(extract|transcribe|get|detect|find)\b.*\blyrics?\b/.test(text)) { actions.push({ type: 'extractLyrics' }); said.push('started pulling the lyrics out of the vocals on your computer') }
  if (/\b(vocal (tuner|pitch guide)|check my pitch|am i (in tune|on pitch))\b/.test(text)) { actions.push({ type: 'openVocalTuner' }); said.push('opened the vocal pitch guide') }
  if (/\boverdub\b|\brecord (my )?(vocals?|singing) over (it|this|the song)\b/.test(text)) { actions.push({ type: 'startVocalOverdub' }); said.push('started a vocal overdub in time with the song') }

  if (/\bhow (did|do) i (do|sound)\b|\bvocal coach\b|\b(check|analy[sz]e|rate|review|coach)\b.*\b(take|vocals?|singing)\b/.test(text)) {
    actions.push({ type: 'analyzeVocalTake' })
    said.push('listening to your latest take: tips and a suggested sound are in Your takes')
  }
  const tabFor = text.match(/\b(?:tab(?: out| it)?|transcribe|chart)\b.*\b(bass|guitar)\b|\b(bass|guitar) (?:tabs?|chart)\b/)
  if (tabFor) {
    const target = (tabFor[1] ?? tabFor[2]) as 'bass' | 'guitar'
    actions.push({ type: 'transcribeChart', target })
    said.push(`opened Tab and started writing out the ${target} from this song`)
  }

  if (!actions.length) return undefined
  const sentence = said.join(', ')
  return { actions, said: `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.` }
}
