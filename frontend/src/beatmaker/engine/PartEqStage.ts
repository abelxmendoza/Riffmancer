import * as Tone from 'tone'
import type { PartEq } from '../../mix/plan'

/**
 * A part's mix EQ: a low cut (high-pass) and one bell cut, set by the self-fixing mix.
 * With no EQ it is flat (the low cut sits at 10 Hz, the bell at 0 dB).
 */
export class PartEqStage {
  private readonly lowCut = new Tone.Filter({ type: 'highpass', frequency: 10, rolloff: -24 })
  private readonly bell = new Tone.Filter({ type: 'peaking', frequency: 1000, Q: 1, gain: 0 })
  readonly input = this.lowCut
  readonly output = this.bell

  constructor(eq?: PartEq) {
    this.lowCut.connect(this.bell)
    this.apply(eq)
  }

  apply(eq?: PartEq) {
    this.lowCut.frequency.value = Math.max(10, Math.min(400, eq?.lowCut ?? 10))
    this.bell.frequency.value = eq?.dip?.hz ?? 1000
    this.bell.Q.value = eq?.dip?.q ?? 1
    this.bell.gain.value = Math.max(-12, Math.min(0, eq?.dip?.db ?? 0))
  }

  dispose() {
    this.lowCut.dispose()
    this.bell.dispose()
  }
}
