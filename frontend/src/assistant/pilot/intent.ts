/** Spotting "take the wheel" requests in Fret's chat. Pure, so it can be tested. */

const TRIGGER = /\b(take (?:the )?(?:wheel|controls?|over)|drive (?:the app|it|for me)|(?:use|control|run) (?:the app|riffmancer)(?: for me| yourself)?|auto-?pilot|computer[- ]use|do it (?:for me|yourself)|click (?:around|through)(?: it)? for me|show me how(?: to)?|hands[- ]free|you drive)\b/i
const STOP = /^(?:stop|halt|hands off|let go|i'?ll drive|stop driving|take back control)\b/i

export const wantsPilot = (text: string) => TRIGGER.test(text)
export const wantsPilotStop = (text: string) => STOP.test(text.trim())

/** "Fret, take the wheel: make a metal song" → "make a metal song". */
export function goalFrom(text: string): string {
  return text
    .replace(/^\s*(?:hey |yo )?fret[,:!]?\s*/i, '')
    .replace(TRIGGER, ' ')
    .replace(/^\s*(?:and|to|please|then|,|:|-|–|—)+\s*/i, '')
    .replace(/\s+(?:and|to|please)\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,:;.!-]+|[\s,:;!-]+$/g, '')
    .trim()
}
