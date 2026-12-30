# Vocal Suite, Song Dissection & Artist Memory

Studio → vocal track → **🧬 Vocal suite**. Upload your own song or vocal stem
(lyrics optional, your own words), then optionally your take.

## The ten vocal tools (`studio/analysis/vocalSuite.ts`, pure, tested)

1. **Vocal DNA card** — range, tessitura, breath map, vibrato, rasp, pitch drift,
   per-line production (reverb/echo/chop/grit estimates), shareable fingerprint card.
2. **Sing-it-like-them coach** — upload a take; pitch/timing/breath/energy scores
   vs the reference with specific fixes ("enter 80 ms late — breathe on the count").
3. **Range translator** — best semitone shift into the singer's range, singable %,
   formant-ish chain tweaks so effects keep their character.
4. **Harmony extractor** — steady extra intervals (thirds/fifths/octaves) above the
   lead become recordable/keepable parts.
5. **Ad-lib map** — whisper/shout/laugh/chant/ad-lib layers classified per region.
6. **Breath & stamina plan** — phrase load, breathe points, song-specific warmup.
7. **Preset packs** — per-line chains exported/imported as JSON. Settings only:
   packs containing audio data are rejected on import.
8. **Live garage mode** — mic through delay + voice-triggered chop gate (chop
   spacing read from the song), latency readout. Headphones required.
9. **Take director** — syllable-level comp picks with reasons.
10. **Voice health** — session load from rasp/high-note/loud share, rest guidance.
    Load guidance only, not medical advice.

## Rehearsal timing & delivery

Count-in clicks, cue, and a loop of the line until median syllable offset is under
45 ms. Per-syllable/word early-late ms, delivery score (diction, stress pattern,
attack/release), plain tips.

## Keep the AI backups (default)

Parts are labelled lead / backup / harmony / ad-lib. **Lead defaults to replace
with your voice; backups default to KEEP** — the exact AI backup parts stay in the
final song. Per part: keep toggle, mute, solo, level, "record mine instead".
Download the kept-backups WAV layer; export recipe is your lead + kept backups +
instrumental. Honest limits: kept regions are exact slices of your upload, but from
one mixed stem lead bleed can remain where voices overlap (a separate backup stem
is perfectly clean). Keep only parts from songs you hold rights to — your own AI
song is the intended use.

## Song Dissection / Artist Assessment (`studio/analysis/songDissection.ts`)

Structure/sections, tempo, key, energy curve, vocal DNA, production, and lyric
craft (themes, rhyme, meter, repetition, hooks) from your upload + your lyrics.
Timestamped strengths/weaknesses with specific tips, genre-fit estimate,
originality as an **internal novelty estimate only** (not a plagiarism check),
catalog-evolution comparison, shareable assessment card, next-song brief.
No copyrighted lyric scraping — lyrics are what the artist pastes.

## Artist Memory / World + catalog importers (`studio/artistMemory.ts`)

Catalog of the artist's own songs/lyrics/artwork palette/themes/eras/motifs →
style profile → Fret next-song/lyrics/arrangement/artwork direction that is
consistent but evolving, with a repetition guard and album sequencing gaps.
Importers parse guided exports / legal API responses the artist provides:

- **Spotify** Web API JSON — metadata + artwork only, never lyrics.
- **BandLab** project export JSON/CSV.
- **DistroKid** release CSV — title/ISRC/date/artwork.

No credentials are asked for or stored; OAuth/guided export happens on the
platform, the artist pastes the result, previews, and approves. Same song across
platforms dedupes by ISRC, else title + duration. Memory is local to the browser,
exportable and deletable. **It is memory, not training** — copy must never claim
the artist's catalog trains a model.

## Limits

Every reading is an estimate with confidence; full mixes colour pitch/production
readings, harmony/backup classification from one stem is low-confidence, and
musicality is Abel's headphone gate. Synthetic fixtures only in tests
(Morra-Mala/Bottomless-Pit-shaped, no real songs committed).
