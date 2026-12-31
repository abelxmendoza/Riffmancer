# Lyric alignment

Sing Along keeps the original lyrics and guide audio. **Fix lyric timing** can
run the local English Whisper model on the isolated guide. The first use
downloads model weights. Review the proposed times before applying them.
Repeated lines and lines without consecutive recognized words are flagged.
Use Tap along for lines the model cannot identify.

The worker also measures positive log-spectral flux in 32 ms windows at
10 ms hops on 16 kHz audio. A word start can move at most 60 ms to a nearby
unambiguous attack. An attack cannot identify a word. Alignment matches
recognized words in sequence using affine gap penalties and a bonus for
consecutive matches. These are estimates, including the interpolated lines.
The existing timing stays intact if matching fails or the proposal is discarded.

The acoustic method is informed by the
[librosa onset source](https://librosa.org/doc/latest/_modules/librosa/onset.html)
and the word-timestamp approach described by
[whisper-timestamped](https://github.com/linto-ai/whisper-timestamped).
The implementation here uses the existing project FFT and Transformers.js.
Word alignment uses the Xenova quantized Whisper export because it includes
the cross-attention outputs required for token timestamps. The segment
transcription path uses a separate export.

## Local benchmark

Keep all audio, lyrics, and word JSON outside the repository. Supply a timed
lyrics file with one `[mm:ss.s]` start per line, a JSON array of
`{ "text": "word", "timestamp": [start, end] }` recognizer chunks, and mono
16 kHz little-endian float32 PCM from the same guide. Times are seconds.
For example, convert an authorized local WAV with
`ffmpeg -i guide.wav -ac 1 -ar 16000 -f f32le guide.f32`.

From `frontend`, set the following environment variables and run the test.

```sh
RIFF_ALIGNMENT_REFERENCE=/path/to/timed.txt \
RIFF_ALIGNMENT_WORDS=/path/to/words.json \
RIFF_ALIGNMENT_PCM=/path/to/guide.f32 \
RIFF_ALIGNMENT_REPORT=/path/to/report.json \
npx vitest run src/studio/alignmentBenchmark.test.ts
```

The report compares word-only and acoustically refined results against the
supplied reference. It contains aggregate errors and counts, without lyrics.
Reference timestamps can themselves be imprecise. A different Whisper model
or decoding configuration can produce different results from the browser.
