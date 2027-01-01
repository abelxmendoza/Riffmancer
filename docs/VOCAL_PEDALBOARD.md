# Vocal pedalboard (Ángel Negr0 live garage)

Real-time vocal effects in Live Mode → Your instrument → Mic. The laptop is the pedalboard; do not buy a dedicated vocal pedal (BOSS VE-20, Roland VT-4, TC-Helicon) until this has been tested for latency with a real mic/interface/headphones.

## Signal chain

Shure SM58 → XLR cable → USB audio interface (XLR input, direct monitoring OFF) → Riffmancer pedalboard → powered PA speaker or wired headphones.

Chain inside Riffmancer: input gain → pitch/formant/robot colour → noise gate → EQ → compression → drive/saturation → doubler/chorus → delay → reverb → limiter (feedback guard) → output. A/B bypass sends the dry voice through for comparison. Keep AI backup singers in the backing track; this pedalboard is only for the live lead vocal you replace.

## Presets (keys 1–6)

1. Clean — bypass colour, gentle compression, a little room.
2. Phantom — haunting reverb + chorus.
3. Demon — pitch/formant down + saturation.
4. Cyberpunk — robotic distortion, filtered voice. Vocoder-style approximation, not a true vocoder.
5. Darkwave — doubling, compression, atmospheric delay.
6. Industrial — gritty distortion, filtered, gated.

Sliders tweak pitch, formant, robot, drive, chorus, doubler, delay, reverb; tweaks save with your input settings. Fret understands "demon preset", "phantom voice", etc. in Live Mode.

## MIDI foot controller

Plug in a USB MIDI foot controller, use MIDI learn in the panel (next / previous / bypass), then stomp. Mappings save locally. Web MIDI needs Chrome/Edge-class browser support.

## Latency, honestly

Set the interface to 48 kHz, 64–128 sample buffer, wired headphones. The latency readout is a browser estimate, not a measurement. Browser pitch shifting is granular and formant/robot are approximations; quality and real round-trip latency are unverified until tested with Abel's mic, interface and headphones. Feedback warning stays up until headphones are confirmed.
