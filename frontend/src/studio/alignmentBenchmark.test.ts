import { it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { acousticOnsets } from './acousticTiming'
import { inspectAlignment } from './alignWords'
import { readTimedLyrics } from './lyrics'
import type { SpeechChunk } from './vocalTranscript'

// Opt-in local benchmark. Inputs may contain private lyrics or audio and must stay outside the repo.
const reference = process.env.RIFF_ALIGNMENT_REFERENCE
const words = process.env.RIFF_ALIGNMENT_WORDS
const pcm = process.env.RIFF_ALIGNMENT_PCM
it.skipIf(!reference || !words || !pcm)('reports local alignment error without including lyrics', () => {
  const ref = readTimedLyrics(readFileSync(reference!, 'utf8'))
  if (!ref) throw new Error('Reference must contain line timestamps.')
  const chunks = JSON.parse(readFileSync(words!, 'utf8')) as SpeechChunk[]
  const bytes = readFileSync(pcm!)
  if (bytes.byteLength % 4) throw new Error('PCM must be mono 16 kHz little-endian float32.')
  const audio = new Float32Array(bytes.byteLength / 4)
  for (let i = 0; i < audio.length; i++) audio[i] = bytes.readFloatLE(i * 4)
  const onsets = acousticOnsets(audio, 16000)
  const reports = [[], onsets].map(peaks => {
    const report = inspectAlignment(ref.text, chunks, 0, audio.length / 16000, peaks)
    if (!report.ok) return { error: report.reason, diagnostics: report.diagnostics }
    const errors = report.alignment.times.flatMap((at, i) => ref.times[i] === null || ref.times[i] === undefined ? [] : [Math.abs(at - ref.times[i]!)])
      .sort((a, b) => a - b)
    return { diagnostics: report.alignment.diagnostics, compared: errors.length,
      medianSeconds: errors[Math.floor(errors.length / 2)], p90Seconds: errors[Math.floor(errors.length * 0.9)],
      withinHalfSecond: errors.filter(error => error <= 0.5).length }
  })
  const output = JSON.stringify({ wordsOnly: reports[0], withAcoustics: reports[1] }, null, 2)
  if (process.env.RIFF_ALIGNMENT_REPORT) writeFileSync(process.env.RIFF_ALIGNMENT_REPORT, output)
  else process.stdout.write(output + '\n')
})
