# Stem Fission (optional separation provider)

Meta's Stem Fission can replace Demucs as the local stem-separation provider.
Code and weights are MIT-licensed; nothing is bundled with Riffmancer and no
audio leaves the machine. See `NOTICE` for the license notes.

- Code: https://github.com/facebookresearch/stem-fission
- Weights: https://huggingface.co/facebook/stem-fission (downloaded on first use)

| Model | Input | Output | Download | GPU memory (bf16) |
| --- | --- | --- | --- | --- |
| `v1-Small` (Riffmancer default) | song | vocals, drums, bass, other | 1.8 GB | ~4 GB |
| `v1-Large` | song | vocals, drums, bass, other | 4.1 GB | ~7 GB |
| `dereverb-v1-Large` | isolated vocals | dry vocals, reverb | 3.6 GB | ~7 GB |

A GPU is strongly recommended. WAV input works out of the box; MP3/FLAC need
the system libraries TorchCodec uses.

## Install and enable

```bash
cd backend
.venv/bin/pip install -e '.[dev,stem-fission]'
RIFFMANCER_SEPARATION_PROVIDER=stem-fission .venv/bin/uvicorn app.main:app --port 8000
```

Knobs:

- `RIFFMANCER_STEM_FISSION_MODEL=v1-Large` — bigger model, slower, more VRAM.
- `RIFFMANCER_STEM_FISSION_DEREVERB=1` — after separating, split the vocals
  stem into dry vocals + reverb and publish the dry vocal as the vocals stem.
  That dry stem is the cleanest input for "Copy a song's vocal sound" and the
  chop/stutter extractor, which otherwise read the room as part of the voice.
  The reverb stem is kept as `reverb.wav` beside the provider output.

Without the extra installed, jobs fail with an actionable install message;
Demucs stays the default provider and is unchanged.

## Not used: DeFormer

Meta's DeFormer separates 12 instrument-family stems, but it is CC-BY-NC 4.0
(non-commercial) and gated, so Riffmancer does not bundle or call it. If that
license ever changes, it would slot in as another `SeparationProvider`.
