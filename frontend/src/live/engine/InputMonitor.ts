import * as Tone from 'tone'
import { AcidLadder, DriveStage, GatedReverb } from '../../fx/engine/nodes'
import { ACID_LIVE_BASS, DRIVE_INDUSTRIAL_BASS, GATED_REVERB_BATCAVE } from '../../fx/params'
import { getBassPreset, inputErrorMessage, latencyEstimateMs, type InputSettings } from '../input'
import { getPedalPreset } from '../pedalboard'
import { PedalboardNode } from './PedalboardNode'

export interface InputDevice {
  deviceId: string
  label: string
}

/**
 * Live input monitoring: real bass/mic through an audio interface, processed
 * in Riffmancer while the band plays. Vocal path reuses the Studio chain
 * builder, so monitoring sounds like Studio playback/export. Bass path is a
 * small Tone chain (high-pass → drive blend → cab-style low-pass → mid bell →
 * compressor). Loaded lazily on first use, like the other engines.
 *
 * Latency: we report the browser's output/base latency as an estimate only —
 * input latency is not exposed to web pages.
 */
export class InputMonitor {
  private stream: MediaStream | undefined
  private source: MediaStreamAudioSourceNode | undefined
  private inputGain = new Tone.Gain(1)
  private muteGain = new Tone.Gain(1)
  private bassNodes: Tone.ToneAudioNode[] = []
  private fxNodes: { dispose(): void }[] = []
  private pedalboard: PedalboardNode | undefined
  private analyser = new Tone.Analyser('waveform', 256)
  private settings: InputSettings | undefined
  private bpm = 120

  constructor() {
    this.muteGain.connect(this.analyser)
    this.analyser.toDestination()
  }

  get monitoring(): boolean {
    return Boolean(this.stream)
  }

  /** Input devices, labels filled in once mic permission has been granted. */
  static async listDevices(): Promise<InputDevice[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return []
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices
      .filter((device) => device.kind === 'audioinput')
      .map((device, index) => ({ deviceId: device.deviceId, label: device.label || `Audio input ${index + 1}` }))
  }

  async start(settings: InputSettings, bpm: number, deviceId?: string): Promise<{ latencyMs?: number }> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('This browser can\'t open an audio input. Try Chrome, Edge, Firefox or Safari on https or localhost.')
    }
    await Tone.start()
    // Monitoring wants the smallest scheduling lookahead the context allows.
    Tone.getContext().lookAhead = 0.01
    this.stopStream()
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      })
    } catch (error) {
      throw new Error(inputErrorMessage(error))
    }
    this.stream = stream
    const raw = Tone.getContext().rawContext as AudioContext
    this.source = raw.createMediaStreamSource(stream)
    Tone.connect(this.source, this.inputGain)
    this.bpm = bpm
    this.applySettings(settings, bpm)
    return { latencyMs: latencyEstimateMs(raw) }
  }

  /** Rebuilds the effect path for the chosen kind/preset; gain/mute update in place. */
  applySettings(settings: InputSettings, bpm: number) {
    this.settings = settings
    this.bpm = bpm
    this.inputGain.gain.value = settings.gain
    this.muteGain.gain.value = settings.muted ? 0 : 1
    if (!this.stream) return
    this.teardownChain()
    if (settings.kind === 'vocal') {
      const gated = new GatedReverb({ ...GATED_REVERB_BATCAVE, amount: settings.gatedReverb })
      gated.setBypass(settings.fxBypass || settings.pedalBypass)
      this.fxNodes = [gated]
      if (settings.pedalBypass || settings.fxBypass) {
        // A/B bypass: dry voice straight through, limiter-free but muted-safe.
        this.inputGain.connect(gated.input)
      } else {
        this.pedalboard = new PedalboardNode(getPedalPreset(settings.pedalPresetId), settings.pedalParams, bpm)
        this.inputGain.connect(this.pedalboard.input)
        this.pedalboard.output.connect(gated.input)
      }
      gated.output.connect(this.muteGain)
    } else {
      const preset = getBassPreset(settings.bassPresetId)
      const highPass = new Tone.Filter({ type: 'highpass', frequency: preset.highPass, rolloff: -24 })
      const drive = new Tone.Distortion({ distortion: preset.drive, wet: preset.drive > 0 ? preset.driveMix : 0, oversample: '2x' })
      const cab = new Tone.Filter({ type: 'lowpass', frequency: preset.cabLowPass, rolloff: -24 })
      const mid = new Tone.Filter({ type: 'peaking', frequency: preset.midFreq, Q: 0.9, gain: preset.midGain })
      const comp = new Tone.Compressor({ threshold: preset.compThreshold, ratio: preset.compRatio, attack: 0.01, release: 0.18, knee: 6 })
      const trim = new Tone.Volume(preset.output)
      if (preset.fx === 'industrial') {
        const driveStage = new DriveStage(DRIVE_INDUSTRIAL_BASS)
        const acid = new AcidLadder(ACID_LIVE_BASS)
        driveStage.setBypass(settings.fxBypass)
        acid.setBypass(settings.fxBypass)
        this.fxNodes = [driveStage, acid]
        this.inputGain.chain(highPass, driveStage.input)
        driveStage.output.connect(acid.input)
        acid.output.chain(cab, mid, comp, trim, this.muteGain)
        this.bassNodes = [highPass, drive, cab, mid, comp, trim]
      } else {
        this.inputGain.chain(highPass, drive, cab, mid, comp, trim, this.muteGain)
        this.bassNodes = [highPass, drive, cab, mid, comp, trim]
      }
    }
  }

  /** Peak level 0–1 for the meter, from the analyser tap after the mute. */
  level(): number {
    if (!this.stream) return 0
    const values = this.analyser.getValue() as Float32Array
    let peak = 0
    for (const value of values) peak = Math.max(peak, Math.abs(value))
    return Math.min(1, peak)
  }

  stop() {
    this.stopStream()
    this.teardownChain()
  }

  dispose() {
    this.stop()
    for (const node of [this.inputGain, this.muteGain, this.analyser]) node.dispose()
  }

  private teardownChain() {
    this.inputGain.disconnect()
    this.pedalboard?.dispose()
    this.pedalboard = undefined
    for (const node of this.bassNodes) node.dispose()
    this.bassNodes = []
    for (const node of this.fxNodes) node.dispose()
    this.fxNodes = []
    // Reconnect the analyser tap: muteGain → analyser → destination stays wired.
    this.muteGain.disconnect()
    this.muteGain.connect(this.analyser)
  }

  private stopStream() {
    this.source?.disconnect()
    this.source = undefined
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = undefined
  }
}
