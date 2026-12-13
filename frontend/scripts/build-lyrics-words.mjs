// Builds public/lyrics/words.txt: the most common English words with their CMU pronunciations,
// most common first, for offline rhymes, syllable counts and stress. Run: node scripts/build-lyrics-words.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dictionary } from 'cmu-pronouncing-dictionary'

const KEEP = 30000
const frequencies = JSON.parse(readFileSync(new URL('../node_modules/subtlex-word-frequencies/index.json', import.meta.url), 'utf8'))
const seen = new Set()
const lines = []
for (const { word } of frequencies) {
  const lower = word.toLowerCase()
  if (seen.has(lower) || !/^[a-z']+$/.test(lower) || (lower.length === 1 && lower !== 'a' && lower !== 'i')) continue
  const pron = dictionary[lower]
  if (!pron) continue
  seen.add(lower)
  lines.push(`${lower} ${pron.replace(/\s+/g, ' ').trim()}`)
  if (lines.length >= KEEP) break
}
writeFileSync(new URL('../public/lyrics/words.txt', import.meta.url), lines.join('\n') + '\n')
writeFileSync(new URL('../public/lyrics/CREDITS.txt', import.meta.url), `words.txt: the ${KEEP} most common words from SUBTLEX-US word frequencies (npm subtlex-word-frequencies, ISC) with pronunciations from the CMU Pronouncing Dictionary (npm cmu-pronouncing-dictionary, ISC; CMUdict is BSD-licensed by Carnegie Mellon University).\n`)
console.log(lines.length, 'words')
