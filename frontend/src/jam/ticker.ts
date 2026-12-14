import type { GenreDefinition } from '../beatmaker/genres'
import type { Tick } from '../beatmaker/conductor'
import { eventsForStep, parseDrumPattern, STEPS, type DrumGrid } from '../beatmaker/pattern'
import type { ScaleName } from '../beatmaker/theory'
import { harmonyFor } from './groove'
import type { JamInstrument } from './listen'

/** Which band parts join you, from what you play. */
export function partsFor(instrument: JamInstrument, wants: { drums: boolean; harmony: boolean }) {
  const harmonyPart = instrument === 'bass' ? 'chords' : 'bass'
  return {
    drums: wants.drums,
    bass: harmonyPart === 'bass' ? wants.harmony : false,
    chords: harmonyPart === 'chords' ? wants.harmony : instrument === 'other' && wants.harmony,
  }
}

export interface JamPlan {
  genre: GenreDefinition
  key: { root: number; scale: ScaleName }
  /** Root pitch class per bar of the loop. */
  roots: number[]
  parts: { drums: boolean; bass: boolean; chords: boolean }
  /** 0 calm (main groove), 1 normal, 2 going for it (alt groove, fill into each loop). */
  energy: 0 | 1 | 2
}

/**
 * The jam band's brain: plays the genre's groove and answers your loop bar by bar with chords
 * (or a bass line) on the roots you played. Reads the plan fresh every step, so when you change
 * your riff or dig in harder the band follows from the next bar.
 */
export class JamTicker {
  step = 0
  bar = 0
  private grids = new Map<string, DrumGrid>()

  constructor(private readonly plan: () => JamPlan) {}

  reset() {
    this.step = 0
    this.bar = 0
  }

  private grid(pattern: GenreDefinition['drums']['main']) {
    const key = JSON.stringify(pattern)
    let grid = this.grids.get(key)
    if (!grid) {
      grid = parseDrumPattern(pattern)
      this.grids.set(key, grid)
    }
    return grid
  }

  tick(): Tick {
    const plan = this.plan()
    const loop = Math.max(1, plan.roots.length)
    const barInLoop = this.bar % loop
    const lastBarOfLoop = barInLoop === loop - 1
    // Fills only when you're going for it, and not on a one-bar loop every single bar.
    const fill = plan.energy === 2 && lastBarOfLoop && (loop > 1 || this.bar % 4 === 3)
    const drums = fill ? plan.genre.drums.fill : plan.energy === 2 ? plan.genre.drums.alt : plan.genre.drums.main
    const harmony = harmonyFor(plan.roots[barInLoop] ?? plan.key.root, plan.key)
    const events = eventsForStep({
      step: this.step,
      grid: this.grid(drums),
      bass: plan.genre.bass,
      chords: plan.genre.chords,
      voicing: plan.genre.voicing,
      harmony,
      parts: plan.parts,
    })
    if (plan.energy === 0) for (const event of events) event.velocity *= 0.8
    // A crash on the one after a fill, and at the very start.
    const afterFill = this.step === 0 && (this.bar === 0 || (plan.energy === 2 && barInLoop === 0))
    if (afterFill && plan.parts.drums && !events.some((event) => event.part === 'drums' && event.voice === 'crash')) events.push({ part: 'drums', voice: 'crash', velocity: 0.9 })
    const tick: Tick = { step: this.step, bar: this.bar, degree: 1, fill, events }
    this.step += 1
    if (this.step >= STEPS) {
      this.step = 0
      this.bar += 1
    }
    return tick
  }
}
