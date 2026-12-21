import { findGenre } from '../assistant/engine'
import type { JamRequest } from './bus'
import type { JamInstrument } from './listen'

const JAM = /\bjam(s|ming)?\b|\bplay (along )?with me\b|\b(listen to|follow) (me|my (playing|bass|guitar|riff))\b|\bback me up\b|\baccompany me\b/

function instrumentIn(text: string): JamInstrument | undefined {
  const on = text.match(/\b(?:on|with) (?:the |my )?(bass|guitar|keys|piano|synth|keyboard)\b/)?.[1]
  if (on) return on === 'bass' ? 'bass' : on === 'guitar' ? 'guitar' : 'keys'
  if (/\b(i('ll| will| am|'m)? (play|playing|on)|my)\b.{0,12}\bbass\b|\bbass(ist| player)?\b.{0,20}\b(you|give me)\b/.test(text)) return 'bass'
  if (/\b(i('ll| will| am|'m)? (play|playing|on)|my)\b.{0,12}\bguitar\b/.test(text)) return 'guitar'
  if (/\b(i('ll| will| am|'m)? (play|playing|on)|my)\b.{0,12}\b(keys|piano|synth|keyboard)\b/.test(text)) return 'keys'
  return undefined
}

/**
 * "jam with me", "I'll play bass, give me drums", "jam metal with my guitar", "drums only",
 * "listen again", "stop the jam". Text is already normalized (lowercase, no punctuation).
 */
export function parseJamAsk(text: string, onJamPage = false): JamRequest | undefined {
  const jamWords = JAM.test(text)
  if (!jamWords && !onJamPage) return undefined
  if (/\b(stop|end|quit|enough)\b/.test(text) && (jamWords || /\bband\b/.test(text))) return { type: 'stop' }
  if (/\b(listen again|relearn|new riff|start over|i changed (the )?riff)\b/.test(text)) return { type: 'again' }
  if (!jamWords) return undefined
  const request: JamRequest = { type: 'start', instrument: instrumentIn(text), genre: findGenre(text) }
  const drumsOnly = /\b(just|only) drums\b|\bdrums only\b/.test(text)
  const noDrums = /\b(no|without) drums\b/.test(text)
  if (drumsOnly) Object.assign(request, { drums: true, harmony: false })
  else if (noDrums) Object.assign(request, { drums: false, harmony: true })
  return request
}

export function jamReplyText(request: JamRequest): string {
  if (request.type === 'stop') return 'Band out. Good jam.'
  if (request.type === 'again') return 'Listening again. Play the new riff a couple of times and the band will lock back in.'
  const who = request.instrument ? `your ${request.instrument === 'other' ? 'playing' : request.instrument}` : 'you'
  return `🎸 Let's jam. Play a riff of 2 to 4 bars and keep looping it. I'll listen to ${who}, find the tempo and key, and bring the band in on the one. Use headphones or plug in, so the mic doesn't hear the band.`
}
