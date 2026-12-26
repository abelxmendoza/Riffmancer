/**
 * How a finished vocal gets back into Suno Studio. The song and its stems are already there, so only
 * the vocal goes up: Suno checks every upload against known recordings, and can wrongly refuse a stem.
 * Studio may stretch one file added alone (help.suno.com/en/articles/14557057), so the last step checks for it.
 * Tried in Studio in December 2026 with a full-length test file (not yet with a real voice).
 */
export const BACK_TO_SUNO: readonly { do: string; why: string }[] = [
  { do: 'In Suno Studio, open the project menu at the top left and choose New Project. Find the version you sang over and choose Edit in Studio, then Multi-track.', why: 'Multi-track uses the stems you already have.' },
  { do: 'Mute the track called Vocals. That’s the AI singer.', why: 'Leave Backing_Vocals on if you want them.' },
  { do: 'Drag your vocal file into the empty space under the last track.', why: 'If Suno asks about uploads, read it and agree if the vocal is yours.' },
  { do: 'Click your vocal once, then drag it until its left edge lines up with the other tracks at bar 1.', why: 'Studio can drop it later in the song.' },
  { do: 'Check that its right edge lines up too. If your vocal looks longer or shorter, open its clip settings, turn stretch off, and line it up again.', why: 'Studio can stretch a vocal added by itself to fit the tempo. The file is exactly as long as the song.' },
]

/** Suno's check can be wrong. It refused three of five test files made from plain tones. */
export const IF_REFUSED = 'If Suno says your vocal matches an existing recording and it’s your own singing, that can be a false alarm. Write to support@suno.com, or mix it in a DAW with “Vocal and Suno’s stems” from the Export menu.'

/** The format of the stems Suno gives you, as long as the song, so Studio has nothing to stretch. */
export const likeSunoStems = (seconds?: number) => ({ rate: 48000, seconds })
