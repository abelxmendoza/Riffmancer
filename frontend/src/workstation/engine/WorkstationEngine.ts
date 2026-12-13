import * as Tone from 'tone'
import { getGenre, type DrumVoice, type GenreDefinition, type SynthPatch } from '../../beatmaker/genres'
import { AudioEngine } from '../../beatmaker/engine/AudioEngine'
import { parseDrumPattern } from '../../beatmaker/pattern'
import { buildChord } from '../../beatmaker/theory'
import type { BandSong } from '../../beatmaker/conductor'
import { arpNoteAt, arpStepSeconds, clampArp, type ArpSettings } from '../arp'

/**
 * Workstation audio: reuses the Beat Maker AudioEngine (band conductor,
 * drum kit, synth channels) instead of duplicating it. The workstation
 * preset lives on the lead channel; left-hand chords set the conductor's
 * live degree so the style band follows; the arpeggiator schedules on
 * the same Tone Transport, so it is tempo- and phase-locked to the band.
 *
 * Transport runs while the band OR the arp is on; band off = parts muted.
 */
export class WorkstationEngine {
  private engine: AudioEngine | undefined
  private genre: GenreDefinition
  private bpm: number
  private bandOn = false
  private arp: ArpSettings
  private arpRepeatId: number | undefined
  private arpStep = 0
  private heldNotes = new Set<number>()
  private liveDegree: number | undefined
  private presetPatch: SynthPatch
  private onTick: (step: number, degree: number) => void

  constructor(genreId: string, presetPatch: SynthPatch, arp: ArpSettings, onTick: (step: number, degree: number) => void) {
    this.genre = getGenre(genreId)
    this.bpm = this.genre.bpm.default
    this.presetPatch = presetPatch
    this.arp = clampArp(arp)
    this.onTick = onTick
  }

  private bandSong = (): BandSong => ({
    genre: this.genre,
    grids: { main: parseDrumPattern(this.genre.drums.main), alt: parseDrumPattern(this.genre.drums.alt) },
    variation: 'main',
    progression: this.genre.progression,
    root: this.genre.key.root,
    scale: this.genre.key.scale,
    parts: { drums: this.bandOn, bass: this.bandOn, chords: this.bandOn },
  })

  /** Must be called from a user gesture. */
  async ensure(): Promise<void> {
    if (this.engine) return
    this.engine = await AudioEngine.create(
      this.bandSong,
      { bass: this.genre.sounds.bass, chords: this.genre.sounds.chords, lead: this.presetPatch },
      this.genre.sounds.kit,
      (tick) => this.onTick(tick.step, tick.degree),
    )
    this.engine.setTempo(this.bpm, this.genre.swing)
  }

  get ready() {
    return Boolean(this.engine)
  }

  get tempo() {
    return this.bpm
  }

  setGenre(genreId: string) {
    this.genre = getGenre(genreId)
    this.bpm = this.genre.bpm.default
    this.liveDegree = undefined
    if (this.engine) {
      this.engine.conductor.liveDegree = undefined
      this.engine.applyPatch('bass', this.genre.sounds.bass)
      this.engine.applyPatch('chords', this.genre.sounds.chords)
      this.engine.applyKit(this.genre.sounds.kit)
      this.engine.setTempo(this.bpm, this.genre.swing)
    }
  }

  setTempo(bpm: number) {
    this.bpm = Math.max(40, Math.min(240, Math.round(bpm)))
    this.engine?.setTempo(this.bpm, this.genre.swing)
  }

  setPreset(patch: SynthPatch) {
    this.presetPatch = patch
    this.engine?.applyPatch('lead', patch)
  }

  /** Knob tweaks ride on top of the loaded preset. */
  tweakPreset(changes: Partial<SynthPatch>) {
    this.setPreset({ ...this.presetPatch, ...changes })
  }

  private syncTransport() {
    if (!this.engine) return
    const wantTransport = this.bandOn || this.arp.on
    if (wantTransport && !this.engine.playing) this.engine.play()
    if (!wantTransport && this.engine.playing) this.engine.stop()
  }

  setBand(on: boolean) {
    this.bandOn = on
    this.syncTransport()
  }

  get bandPlaying() {
    return this.bandOn
  }

  queueFill() {
    this.engine?.conductor.queueFill()
  }

  /** Left-hand chord: band stays on this degree until cleared. */
  setLiveDegree(degree: number | undefined) {
    this.liveDegree = degree
    if (this.engine) this.engine.conductor.liveDegree = degree
  }

  get currentDegree() {
    return this.liveDegree
  }

  setArp(settings: ArpSettings) {
    this.arp = clampArp(settings)
    this.rescheduleArp()
    this.syncTransport()
  }

  private rescheduleArp() {
    const transport = Tone.getTransport()
    if (this.arpRepeatId !== undefined) {
      transport.clear(this.arpRepeatId)
      this.arpRepeatId = undefined
    }
    if (!this.arp.on || !this.engine) return
    this.arpStep = 0
    this.arpRepeatId = transport.scheduleRepeat((time) => {
      const note = arpNoteAt([...this.heldNotes], this.arp, this.arpStep)
      this.arpStep += 1
      if (note === undefined || !this.engine) return
      const seconds = arpStepSeconds(this.bpm, this.arp.division) * this.arp.gate
      // Schedule through the lead channel's timed play via press/release pair.
      Tone.getDraw().schedule(() => {
        this.engine?.pressLead(note, 0.85)
        window.setTimeout(() => this.engine?.releaseLead(note), Math.max(30, seconds * 1000))
      }, time)
    }, this.arp.division, 0)
  }

  /** Right-hand / full-range note on. With arp on, notes feed the arp instead. */
  noteOn(midi: number, velocity: number) {
    this.heldNotes.add(midi)
    if (!this.arp.on) this.engine?.pressLead(midi, velocity)
  }

  noteOff(midi: number) {
    this.heldNotes.delete(midi)
    if (!this.arp.on) this.engine?.releaseLead(midi)
  }

  /** One-shot note (external AI control). */
  playNote(midi: number, velocity: number, seconds: number) {
    if (!this.engine) return
    this.engine.pressLead(midi, velocity)
    window.setTimeout(() => this.engine?.releaseLead(midi), Math.max(40, seconds * 1000))
  }

  /** Chord pad: hear the chord and point the band at it. */
  chordPad(degree: number, velocity = 0.8) {
    this.setLiveDegree(degree)
    if (!this.engine) return
    const notes = buildChord(degree, this.genre.key.root, this.genre.key.scale, this.genre.voicing, 55)
    this.engine.pressChord(notes, velocity)
    window.setTimeout(() => this.engine?.releaseChord(notes), 900)
  }

  hitDrum(voice: DrumVoice, velocity = 0.9) {
    this.engine?.hitDrum(voice, velocity)
  }

  dispose() {
    if (this.arpRepeatId !== undefined) Tone.getTransport().clear(this.arpRepeatId)
    this.engine?.dispose()
    this.engine = undefined
  }
}
