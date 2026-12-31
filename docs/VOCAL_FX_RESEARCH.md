# Section vocal FX analysis

The browser analyzes the guide locally. Section analysis runs in a module worker,
with transferred copies of the audio. Original takes and guide buffers remain intact.
The worker downsamples high-rate audio to 24 kHz, uses Pitchy clarity to select
representative windows, and limits the expensive short-delay FFT search to four
chunks. Long echoes are checked first. Unpitched sections retain an energy-based
selection path. These are estimates, and octave layers still require manual adjustment.

## Sources and choices

- [Pitchy](https://github.com/ianprime0509/pitchy) supplies the McLeod pitch detector.
  The installed 4.1.0 package includes a permissive license and depends on fft.js.
  See the installed package license and lockfile for notices and exact versions.
- [ST-ITO](https://github.com/csteinmetz1/st-ito) demonstrates inference-time
  audio-effect matching. Its repository has an Apache 2.0 license. The Python
  optimization and model dependencies are not included in the browser.
- [PEACE](https://github.com/DBraun/PEACE) explores effect-chain retrieval.
  Its code is MIT and its published weights are noncommercial. No weights are bundled.
- [DeepAFx-ST](https://github.com/adobe-research/DeepAFx-ST) uses an Adobe
  noncommercial research license. [Pedalboard](https://github.com/spotify/pedalboard)
  is GPLv3 and is a Python/native effects library. Neither is bundled.

The fast path is an approximation. Evaluate it on authorized dry/guide pairs before
claiming a quality or speed improvement on real songs. The existing full analysis
remains available for reference comparisons.

## Measurement

A local five-run measurement on a synthetic 48-second mono guide at 48 kHz,
split into four sections, gave median times of 192 ms for full analysis and
101 ms for the fast path. This measures computation, including downsampling,
in the same process. It excludes worker startup and transfer. Results vary by
device and content, and this does not establish accuracy on real vocals.

Run the reproducible benchmark from `frontend` with
`RIFFMANCER_BENCH=1 npm test -- --run src/studio/analysis/sectionBenchmark.test.ts`.
Bundled dependency notices are in `frontend/public/licenses`.
