import { parseLyrics } from './lyrics'

/**
 * Offline lyric edits. These are honest rule-based transforms (word swaps,
 * tightening, structure) — not an LLM pretending. Fret says so when it uses
 * them. The optional live AI can do fancier rewrites when configured.
 */

export type LyricOp = 'darker' | 'brighter' | 'shorter' | 'rhyme' | 'metal' | 'goth' | 'hook'

const SWAPS: Record<'darker' | 'brighter' | 'metal' | 'goth', [RegExp, string][]> = {
  darker: [
    [/\blight\b/gi, 'dark'], [/\bday\b/gi, 'night'], [/\bsun\b/gi, 'moon'], [/\bhappy\b/gi, 'hollow'],
    [/\blove\b/gi, 'hunger'], [/\bheart\b/gi, 'wound'], [/\bdream(s)?\b/gi, 'nightmare$1'], [/\bfree\b/gi, 'buried'],
    [/\balive\b/gi, 'numb'], [/\bhome\b/gi, 'grave'], [/\bsmile\b/gi, 'scar'], [/\bhope\b/gi, 'ash'],
  ],
  brighter: [
    [/\bdark(ness)?\b/gi, 'light'], [/\bnight\b/gi, 'morning'], [/\bpain\b/gi, 'fire'], [/\bcold\b/gi, 'warm'],
    [/\balone\b/gi, 'together'], [/\bdead\b/gi, 'alive'], [/\bgrave\b/gi, 'garden'], [/\bash(es)?\b/gi, 'embers'],
  ],
  metal: [
    [/\bheart\b/gi, 'iron heart'], [/\bfight\b/gi, 'war'], [/\bfire\b/gi, 'hellfire'], [/\bstrong\b/gi, 'unbroken'],
    [/\bking\b/gi, 'warlord'], [/\bnight\b/gi, 'midnight'], [/\bblood\b/gi, 'steel and blood'],
  ],
  goth: [
    [/\blove\b/gi, 'velvet hunger'], [/\bnight\b/gi, 'midnight'], [/\bdance\b/gi, 'sway in the dark'],
    [/\bheart\b/gi, 'black heart'], [/\beyes\b/gi, 'painted eyes'], [/\broom\b/gi, 'cathedral'],
  ],
}

const FILLER = /\b(just|really|very|so|well|oh|yeah|like|kinda|sorta|actually|basically)\s+/gi

function mapLines(lyrics: string, transform: (line: string) => string): string {
  return lyrics.split('\n').map((line) => (/^\s*\[/.test(line) || !line.trim() ? line : transform(line))).join('\n')
}

export function editLyrics(lyrics: string, op: LyricOp): { lyrics: string; summary: string } {
  if (!lyrics.trim()) return { lyrics, summary: 'no lyrics yet — write some in the sing-along view first' }
  switch (op) {
    case 'darker':
    case 'brighter':
    case 'metal':
    case 'goth': {
      let changed = 0
      const next = mapLines(lyrics, (line) => SWAPS[op].reduce((acc, [pattern, replacement]) => {
        const swapped = acc.replace(pattern, replacement)
        if (swapped !== acc) changed += 1
        return swapped
      }, line))
      return { lyrics: next, summary: changed ? `made the lyrics ${op} (${changed} word swap${changed === 1 ? '' : 's'}, rule-based)` : `no obvious words to swap for ${op} — try editing a line by hand` }
    }
    case 'shorter': {
      const next = mapLines(lyrics, (line) => line.replace(FILLER, '').replace(/\s{2,}/g, ' ').trim())
      return { lyrics: next, summary: next === lyrics ? 'already tight — no filler words found' : 'tightened the lyrics (cut filler words)' }
    }
    case 'rhyme': {
      const sections = parseLyrics(lyrics)
      const endings = sections.flatMap((section) => section.lines.map((line) => line.split(/\s+/).at(-1)?.toLowerCase().replace(/[^a-z']/g, '') ?? ''))
      const pairs = endings.filter((word, index) => index % 2 === 1 && word && endings[index - 1] && !rhymes(endings[index - 1], word))
      return {
        lyrics,
        summary: pairs.length
          ? `rhyme check: ${pairs.length} line ending${pairs.length === 1 ? '' : 's'} don't rhyme with the line before (${pairs.slice(0, 4).join(', ')}). End couplets on the same vowel sound.`
          : 'rhyme check: couplet endings line up. Nice.',
      }
    }
    case 'hook': {
      const sections = parseLyrics(lyrics)
      const chorus = sections.find((section) => /chorus|hook/i.test(section.name))
      const hookLine = chorus?.lines[0] ?? sections[0]?.lines[0]
      if (!hookLine) return { lyrics, summary: 'no lines to build a hook from yet' }
      const next = `${lyrics.trim()}\n\n[Chorus]\n${hookLine}\n${hookLine}\nSing it like you mean it\n${hookLine}`
      return { lyrics: next, summary: `built a repeat-hook chorus from "${hookLine}"` }
    }
  }
}

function rhymes(a: string, b: string): boolean {
  if (a === b) return true
  const tail = (word: string) => word.slice(-3)
  return tail(a) === tail(b) || a.slice(-2) === b.slice(-2)
}

/** Template draft about a topic — a starting scaffold, labeled as such. */
export function draftLyrics(topic: string, genre: string): string {
  const subject = topic.trim() || 'the night'
  const dark = genre.includes('metal') || genre.includes('dark') || genre === 'ebm' || genre === 'post-punk'
  return `[Verse]
I keep coming back to ${subject}
Like a song I can't unhear
Every road I take at midnight
Somehow ends up here

[Chorus]
${dark ? 'Sing it in the dark' : 'Sing it out loud'} — ${subject}
Louder than the doubt
${dark ? 'Sing it in the dark' : 'Sing it out loud'} — ${subject}
That's what it's about`
}

export const SINGING_TIPS = [
  'Warm up 5 minutes: hums, lip trills, then scales. Cold screams tear voices.',
  'Breathe low: belly out on the inhale, steady stream on the line. Shrug-breathing runs out mid-phrase.',
  'Mic distance: a fist away for loud parts, closer for whispers. Back off on screams instead of turning down.',
  'Open vowels on high notes (ah, oh) carry; tight vowels (ee) pinch. Swap the vowel, keep the word readable.',
  'Record doubles for choruses and pan them apart — instant width, no plugin needed.',
  'Hydrate, and stop if it hurts. Pain is not a technique.',
  'Sing the line to one person across the room, not to the mic. Projection beats volume.',
]

export function singingTip(seed = Math.random()): string {
  return SINGING_TIPS[Math.floor(seed * SINGING_TIPS.length) % SINGING_TIPS.length]
}
