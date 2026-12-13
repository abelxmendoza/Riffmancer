import { describe, expect, it } from 'vitest'
import { convertXpf } from './xpfImport'

// Same hand-written fixture as tools/fixtures/sample-acid-bass.xpf; expected
// values are the Python converter's output, so the port stays in parity.
const FIXTURE = `<?xml version="1.0"?>
<lmms-project type="instrumenttracksettings" version="20">
  <instrumenttracksettings name="Sample Acid Bass">
    <instrumenttrack vol="100" basenote="69">
      <instrument name="tripleoscillator">
        <tripleoscillator vol0="80" wavetype0="2" coarse0="-12" finel0="-6" finer0="-6"
                          vol1="70" wavetype1="2" coarse1="-12" finel1="6" finer1="6"
                          vol2="0" wavetype2="2" coarse2="0" finel2="0" finer2="0"/>
      </instrument>
      <eldata fcut="600" fres="0.8" ftype="0" fwet="1"/>
      <elvol amt="1" att="0.002" dec="0.18" sustain="0.35" rel="0.1" hold="0"/>
      <elcut amt="0.9" att="0" dec="0.14" sustain="0.5" rel="0.1" hold="0"/>
      <fxchain>
        <effect name="distortion"/>
        <effect name="delay"/>
      </fxchain>
    </instrumenttrack>
  </instrumenttracksettings>
</lmms-project>`

describe('convertXpf', () => {
  it('matches the Python converter on the shared fixture', () => {
    const { patch, instrument, unmapped } = convertXpf(FIXTURE, 'sample-acid-bass.xpf')
    expect(instrument).toBe('tripleoscillator')
    expect(unmapped).toEqual([])
    expect(patch).toMatchObject({
      name: 'Sample Acid Bass',
      wave: 'fatsawtooth',
      spread: 6,
      octave: -1,
      attack: 0.002,
      decay: 0.18,
      sustain: 0.35,
      release: 0.1,
      cutoff: 600,
      resonance: 11.7,
      filterEnv: 3.6,
      filterDecay: 0.14,
      drive: 0.4,
      delay: 0.35,
      volume: -10,
    })
  })

  it('reports unmapped pieces as hand-tune notes', () => {
    const xml = FIXTURE.replace('name="tripleoscillator"', 'name="lb302"')
      .replace(/<tripleoscillator[^/]*\/>/, '')
      .replace('<effect name="delay"/>', '<effect name="ladspa: Calf Vintage Delay"/><effect name="bitcrusher"/>')
    const { unmapped } = convertXpf(xml)
    expect(unmapped.some((note) => note.includes("instrument 'lb302'"))).toBe(true)
    expect(unmapped.some((note) => note.includes('bitcrusher'))).toBe(true)
  })

  it('rejects non-LMMS files with an actionable error', () => {
    expect(() => convertXpf('<html><body>nope</body></html>', 'song.mp3')).toThrow(/not an LMMS preset/)
    expect(() => convertXpf('not xml at all', 'x.xpf')).toThrow(/not an LMMS preset/)
  })
})
