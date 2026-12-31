/**
 * Where to finish a song. Riffmancer isn't a DAW, so it hands over stems and MIDI and points people
 * at one. Links, prices and platforms checked in December 2026; prices are left out because they move.
 */
export interface Daw {
  name: string
  /** Two letters for its tile. These apps' logos are their trademarks, so they aren't used. */
  short: string
  url: string
  runsOn: string
  cost: 'Free' | 'Free trial'
  goodFor: string
  /** How to bring Riffmancer's files in. */
  bringIn: string
}

export const DAWS: Daw[] = [
  { name: 'GarageBand', short: 'Gb', url: 'https://www.apple.com/mac/garageband/', runsOn: 'Mac, iPhone, iPad', cost: 'Free', goodFor: 'Your first DAW, if you have a Mac', bringIn: 'Set the tempo, then drag the stems in at bar 1.' },
  { name: 'BandLab', short: 'Bl', url: 'https://www.bandlab.com/', runsOn: 'any browser, phones', cost: 'Free', goodFor: 'Nothing to install, easy to share with your band', bringIn: 'Start a project at your tempo, then drag the stems in.' },
  { name: 'Audacity', short: 'Au', url: 'https://www.audacityteam.org/', runsOn: 'Mac, Windows, Linux', cost: 'Free', goodFor: 'Quick recording and trimming', bringIn: 'Unzip the export pack, then File › Open “open-in-audacity.lof”: every stem opens on its own track. Import “audacity-labels.txt” for section markers.' },
  { name: 'Cakewalk Sonar', short: 'Cs', url: 'https://www.cakewalk.com/sonar', runsOn: 'Windows', cost: 'Free', goodFor: 'A full studio on Windows', bringIn: 'Set the tempo, then drag the stems into the Track View.' },
  { name: 'REAPER', short: 'Re', url: 'https://www.reaper.fm/', runsOn: 'Mac, Windows, Linux', cost: 'Free trial', goodFor: 'Recording a real band on any computer', bringIn: 'Drag all the stems in at bar 1 and pick “separate tracks”.' },
  { name: 'Ableton Live', short: 'Al', url: 'https://www.ableton.com/en/live/', runsOn: 'Mac, Windows', cost: 'Free trial', goodFor: 'Electronic music and playing live', bringIn: 'Set the tempo, then drag the stems into Arrangement View with Warp off.' },
  { name: 'FL Studio', short: 'Fl', url: 'https://www.image-line.com/fl-studio/', runsOn: 'Mac, Windows', cost: 'Free trial', goodFor: 'Beats and loops', bringIn: 'Set the tempo, then drag the stems into the Playlist at bar 1.' },
  { name: 'Logic Pro', short: 'Lp', url: 'https://www.apple.com/logic-pro/', runsOn: 'Mac, iPad', cost: 'Free trial', goodFor: 'The step up from GarageBand', bringIn: 'Set the tempo, then drag the stems in at bar 1.' },
]

const OPEN = 'riffmancer:daws'
/** Opens the guide to DAWs, from any export menu. */
export const openDaws = () => window.dispatchEvent(new Event(OPEN))
export const onOpenDaws = (open: () => void) => { window.addEventListener(OPEN, open); return () => window.removeEventListener(OPEN, open) }
