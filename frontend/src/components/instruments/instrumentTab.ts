/** Which instrument the Instruments page shows; other pages and Fret can open a tab. */

export type InstrumentTab = 'keys' | 'guitar' | 'bass' | 'drums' | 'synth'

export const INSTRUMENT_TABS: { id: InstrumentTab; label: string }[] = [
  { id: 'keys', label: 'Keys' },
  { id: 'guitar', label: 'Guitar' },
  { id: 'bass', label: 'Bass' },
  { id: 'drums', label: 'Drums' },
  { id: 'synth', label: 'Synth' },
]

const KEY = 'riffmancer.instrumentTab'
export const OPEN_INSTRUMENT_EVENT = 'riffmancer:open-instrument'

export function savedInstrumentTab(): InstrumentTab {
  try {
    const saved = localStorage.getItem(KEY)
    return INSTRUMENT_TABS.some((tab) => tab.id === saved) ? (saved as InstrumentTab) : 'keys'
  } catch { return 'keys' }
}

export function saveInstrumentTab(tab: InstrumentTab) {
  try { localStorage.setItem(KEY, tab) } catch { /* private mode */ }
}

/** Opens the Instruments page on a tab, from anywhere. */
export function openInstrument(tab: InstrumentTab) {
  saveInstrumentTab(tab)
  window.dispatchEvent(new CustomEvent(OPEN_INSTRUMENT_EVENT, { detail: tab }))
  if (window.location.hash !== '#/instruments') window.location.hash = '#/instruments'
}

/** The tab a chat message is about ("open the bass rigs", "guitar amps"), else undefined. */
export function instrumentTabFor(text: string): InstrumentTab | undefined {
  const lower = text.toLowerCase()
  if (/\bbass\b/.test(lower)) return 'bass'
  if (/\bguitars?\b/.test(lower)) return 'guitar'
  if (/\bdrums?\b|\bkits?\b/.test(lower)) return 'drums'
  if (/\bsynths?\b/.test(lower)) return 'synth'
  if (/\bkeys\b|\bkeyboard\b|\bpiano\b|\bworkstation\b/.test(lower)) return 'keys'
  return undefined
}
