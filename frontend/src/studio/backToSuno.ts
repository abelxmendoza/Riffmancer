/**
 * How a finished vocal gets back into Suno Studio. The song and its stems are already there, so only
 * the vocal goes up: Suno checks every upload against known recordings, and can wrongly refuse a stem.
 * Studio may stretch one file added alone (help.suno.com/en/articles/14557057), so the last step checks for it.
 * Done by hand in Studio in December 2026 with a real vocal: Edit in Studio picked the other version; an empty project with stems from the library worked.
 */
export const BACK_TO_SUNO: readonly { do: string; why: string }[] = [
  { do: 'In Suno Studio, open the project menu at the top left, choose New Project, then Empty Project.', why: 'Edit in Studio can open a different version of the song from the one you sang over.' },
  { do: 'Open Library at the top right, find the song you sang over and turn on Stems.', why: 'Suno makes two versions of every song, and their stems don’t line up with each other. Use the one as long as your vocal. Not sure? Check a stem below.' },
  { do: 'Drag each stem into the empty space under the last track, so each gets its own track starting at bar 1.', why: 'Vocals is the AI singer and Backing Vocals the AI choir. On their own tracks you can mute or unmute them.' },
  { do: 'Mute the track called Vocals. That’s the AI singer.', why: 'Leave Backing Vocals on if you want the AI choir with you.' },
  { do: 'Drag your vocal file under the last track too.', why: 'If Suno asks about uploads, read it and agree if the vocal is yours.' },
  { do: 'Line up the left edge of every clip at bar 1, then check that the right edges line up too.', why: 'Studio snaps to a coarse grid, so zoom in to place a clip exactly. If your vocal looks longer or shorter, open its clip settings and turn stretch off. The file is exactly as long as the song.' },
]

/** For one finished song in the Suno library instead of a Studio project. */
export const AS_ONE_SONG = 'Want it as one song in your Suno library instead? Export the Mix, then in Suno choose Create and upload it.'

/** Suno's check can be wrong. It refused three of five test files made from plain tones. */
export const IF_REFUSED = 'If Suno says your vocal matches an existing recording and it’s your own singing, that can be a false alarm. Write to support@suno.com, or mix it in a DAW with “Vocal and Suno’s stems” from the Export menu.'

/** The format of the stems Suno gives you, as long as the song, so Studio has nothing to stretch. */
export const likeSunoStems = (seconds?: number) => ({ rate: 48000, seconds })
