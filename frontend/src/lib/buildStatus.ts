/**
 * The honest "still being built" list, shown on the status page (#/status),
 * in the banner, and by Fret when someone asks what isn't done.
 * Keep it plain and current: when something gets tested or built, move it or remove it.
 */

export const STATUS_UPDATED = '2026-12-14'
/** Bump when the list changes in a way people should see, so the banner shows again for those who closed it. */
export const STATUS_VERSION = '2026-12-23g'

/** Optional services the live site can check for itself. */
export type ServiceCheck = 'liveAi' | 'freesound' | 'firecrawl' | 'stemServer'

export interface StatusItem {
  title: string
  detail: string
  /** When set, the status page shows whether this is switched on right now. */
  check?: ServiceCheck
}

export interface StatusSection {
  id: string
  heading: string
  intro: string
  tone: 'warn' | 'off' | 'info' | 'todo'
  items: StatusItem[]
}

export const STATUS_SECTIONS: StatusSection[] = [
  {
    id: 'untested',
    heading: 'Not tried with real gear or real songs yet',
    intro: 'These work in automated tests with simulated input. Nobody has used them with the real thing yet, so expect rough edges.',
    tone: 'warn',
    items: [
      { title: 'MIDI keyboards', detail: 'Built on Web MIDI and tested only with simulated key presses. Needs Chrome or Edge; Safari and Firefox do not support MIDI.' },
      { title: 'Microphones', detail: 'Studio vocal recording, the latency fix and Riff Lab recording were tested only with a fake mic.' },
      { title: 'Sing a Suno song', detail: 'A guided path from an idea to a finished song: it writes the prompt for your AI, sorts the reply into Suno\'s boxes, sets up the files by itself, then tells you the next step. It can\'t press Suno\'s buttons; you do that, or Claude can in your browser. Fret listens to every take and measures level, noise, timing and pitch against the original singer, then fixes what you tap; he measures sound, he doesn\'t judge feeling, and he can\'t repair a take that distorted going in. Tried with one real Suno song and a fake mic. Line times and the melody lane are estimates from the AI singer (octaves are the least certain, so scoring ignores them), and the copied vocal sound is a starting point, not a match. Fetching lyrics reads the song\'s public Suno page and stops working if Suno changes it; pasting them always works.' },
      { title: 'Real instruments', detail: 'Riff Lab note and tab detection was tested on computer-made audio, not a real guitar, bass or voice.' },
      { title: 'Real songs', detail: '"Make one like a song you love", copying a song\'s vocal or instrument sound, muting a song\'s vocals and stems to MIDI were tested on computer-made audio. Tempo, key and sound are estimates and can be off.' },
      { title: 'Rock kinds, new metal kinds, acoustic guitar', detail: 'Classic, hard, blues, grunge, stoner, alt, garage and southern rock, five more metal kinds (melodic death, deathcore, grindcore, sludge, industrial) and the strummed or fingerpicked acoustic guitar were checked in a headless browser for levels and errors, but nobody has listened to them yet.' },
      { title: 'Learn the bass', detail: 'The fretboard, tab and finger numbers follow the song, but nobody has played along on a real bass yet. It does not listen to you play yet, and the easier difficulties are shown but the band still plays the full line.' },
      { title: 'Pitch correction (autotune)', detail: 'Subtle, Natural and Hard tuning in the Studio were tested on computer-made tones, not a real voice. It tunes after you stop recording, not live while you sing.' },
      { title: 'Jam with Fret', detail: 'In the Riff Lab, Fret listens to your bass, guitar or keys through the mic, finds your tempo, key and riff, and brings in drums and a second part that follow you. Tested only with a recorded test bass riff played through a fake mic, not with a real instrument, and the timing has not been checked by ear. Use headphones so the band doesn\'t feed back into the mic.' },
      { title: '3D band view', detail: 'The drums, bass, guitar and keys on Create and Keys move with the notes. On Create it is behind "Show the band", and a guitar lead now plays on the guitar instead of the keys. Checked only in a headless browser with software 3D, not on real screens or phones.' },
      { title: 'Sing over a song (Suno)', detail: 'On Practice, bring in a song with vocals (for example a Suno download): it splits the singer out on your computer, mutes them, and lines up lyrics you paste so they light up as it plays, then you record your own vocal. Needs the local server with Demucs. The words are lined up one line per sung phrase from how loud the vocal stem is, not by recognizing the words, so lines can land early or late when the singer holds notes, pauses mid-line or sings ad-libs. Tested on a computer-made 20-second song, not a real Suno song or a real singer.' },
      { title: 'Fret sees the whole song', detail: 'Fret now reads chord names, what each part plays on, notes written by hand, guitar riffs, swing, the mix and which section you have open. "This section" and "here" mean the open one, "what\'s in the chorus?" gets a plain answer, and the Parts lanes jump to a section Fret changes. Swing and guitar riffs per section can be set by asking. Offline Fret understands a fixed set of phrasings; anything else needs the live AI (ANTHROPIC_API_KEY), which has not been tried with these new song details.' },
      { title: 'Parts lanes on Create', detail: 'Under the song, one lane per instrument for the section you pick: mute it there, try another sound, set its volume, pick a chord per bar by name, and open the drum grid. The section can change kind, length and energy, or be duplicated, moved or removed. The bass and melody can be written note by note: a grid of notes with tab under it, and a bass or guitar neck (or keys) you tap to drop a note in. Fret makes the same edits ("move the bass in the chorus up an octave", "put the written bass back"). Hand-written notes stay put when the chords change. Checked in a headless browser on desktop and phone sizes, not by a player; dragging notes to stretch them is not built yet.' },
      { title: 'Follow along on Create', detail: 'Under the song, pick Bass, the chords or the lead to watch it on the instrument that plays it: a bass or guitar neck that slides to where the hand is, or a keys strip that scrolls to the notes. Which neck position it picks is a guess at an easy way to play it, not a real transcription, and synth parts always show on keys. Checked in a headless browser, not by a player.' },
      { title: 'Volume automation', detail: 'Drawing volume points in a track\'s A lane, and asking Fret to fade the song out or duck the beat, were tested with a fake mic and silent audio only, not checked by ear.' },
      { title: 'Editing takes', detail: 'Splitting clips to comp takes, trimming and fades were tested with a fake mic only.' },
      { title: 'Attachments', detail: 'Attaching audio, video and lyric sheets (TXT, DOCX, PDF) in Fret\'s chat was tested with small test files only. Getting audio from YouTube and other sites was tested against a stand-in, not the real sites.' },
      { title: 'Electric guitar amps', detail: 'The nine amps (clean to doom) and the tunings were checked in tests, not by ear. The guitar is a recorded General MIDI guitar through a distortion and cabinet model, not a real amp capture.' },
      { title: 'Ten metal kinds', detail: 'Thrash, death, black, doom, metalcore, djent, nu, groove, heavy and power metal each have their own riffs, drums, tuning and amp, with the bass doubling the riff and a shredding solo (ask Fret "I need to hear shredding", or pick a kind with the metal-kind pills on Create). On Create the riffs play on a recorded distorted guitar through the amp and tuning picked for each kind (drop C, C# standard, 7-string drop A and so on), with palm mutes, a recorded bass doubling the riff and a recorded lead guitar for the solo. Levels, palm-mute feel and solo bends have not been checked by ear.' },
      { title: 'Next song', detail: 'The Next button (or ask Fret for the next song) makes a completely different song: metal tours the ten kinds one per press, other genres get a new take and sometimes a sister style. It works in tests; nobody has judged the results by ear.' },
      { title: 'Studio sing-along', detail: 'The Rock Band-style sing-along view shows the current lyric line big with the next one queued and a delivery tip. Line timing is estimated from the song length and sections, not detected from the audio, so the karaoke fill can drift from a real take.' },
      { title: 'Library sound effects', detail: 'The Library holds project snapshots, recording takes, synthesized sound effects and your imported samples. The effects are made from oscillators and noise, not recordings, and have not been checked by ear.' },
      { title: 'DAW export pack', detail: 'Create and Studio can download a zip (mix WAV, aligned stem WAVs, MIDI parts, lyrics and a README) for Ableton Live, FL Studio, Audacity, GarageBand, Reaper, Logic Pro, Cubase, Studio One, Bitwig, Cakewalk and BandLab. It has not been imported into a real DAW yet, so stem alignment and MIDI drum mapping are unverified there.' },
      { title: 'Fret\'s record button', detail: 'The red button in Fret\'s bar records up to 3 minutes, guesses what you recorded (a full song, a hum, a riff or bass line, a short sound) from loudness, low end, brightness and busyness, and offers one-tap jobs. The guess was tuned on six computer-made test files and a fake mic, not real recordings through a real mic, so expect it to be wrong sometimes; every job is still offered.' },
      { title: 'How did I do? (vocal coach)', detail: 'Each take on Practice, and the ★ take of a Studio vocal clip, has a How did I do? button. It listens in the browser and gives a few tips (too loud or quiet, a little flat or sharp, boxy, sharp S sounds, long lines without a breath) and a suggested sound you can apply. Tested only with computer-made audio in automated tests, not a real voice; the numbers behind the tips are rough guides.' },
      { title: 'Tab on Practice', detail: 'Practice → Tab writes out the bass or guitar from a song as tab that follows playback; click a note to jump there, edit frets, loop a stretch and download MIDI. It uses the bass stem (or the rest of the band for guitar) when the song was split, and Basic Pitch when installed; otherwise a simpler one-note-at-a-time listener, which misses chords. Needs the local server. Tested only with a computer-made bass line.' },
      { title: 'Hummed guide melody', detail: 'Hear it on Create\'s lyric lane can sing the guide melody as Ooh, Aah or Hum instead of a plain tone. The vowel sound is a rough filter imitation of a voice and has not been checked by ear.' },
      { title: 'Bring your own song to Live', detail: 'Live → My setlist uploads any song, live recording or phone video (MP4, MOV), splits it into vocals, drums, bass and the rest, mutes the parts you pick and adds it to the setlist with a guessed tempo and key. Splitting needs Riffmancer running on your computer (the local server), so it does not work on the website. A 20-second test song took about a minute to split in the cloud test; real songs take a few minutes. The tempo guess can be double or half speed. Not tried with a real live recording yet.' },
      { title: "Live with Fret's band", detail: 'Play → Live → Fret\'s band plays your latest Create song in the background, drops the parts you pick (drums, bass, guitar, keys) so you can play them, counts you in, loops a part, and shows the 3D band. Picking Vocals opens a scrolling vocal viewer: the guide melody for your lyrics, the words, your sung pitch from the mic, and a score (any octave counts). Checked only in a headless browser with a fake mic playing a steady test tone, not with a real voice or instrument. The timing of the notes against what you hear may drift by a fraction of a beat, and the score is a rough guide.' },
      { title: 'Practice page', detail: 'Play → Practice loops part of a song, changes its speed and pitch, mutes or solos stems, has a tuner, metronome, song map, lyrics pulled from the vocals, a vocal pitch guide and vocal overdubs, and Fret understands "karaoke", "slow it to 75%" or "drop it 2 semitones" there. It needs Riffmancer running on your computer (the local server). It was ported from another branch, checked only in a headless browser with a computer-made test song, and not tried with a real song, instrument or voice. The transport bar still shows a Band mode that does nothing on this page.' },
      { title: 'Drum machine', detail: 'A standalone drum machine (pattern grid, genre beats, MIDI export, your instrument through the interface) sits on Instruments → Drums. Not checked by ear.' },
      { title: 'Change one instrument\'s sound', detail: 'Say "different drums" (or bass, guitar, lead) and only that sound changes, with buttons to try other options or go back. Talk to one drum ("deeper kick", "808 kick, live snare", "gunshot snare", "trashy hats"), beatbox a beat into Fret\'s record button to get a kit and pattern, record a sound and use it as a drum, copy a recording\'s drum tone and bass rig, and save sounds to use in other songs (saved only in this browser). Beatbox was tested only with a computer-made beat through a fake mic, not a real voice, and none of the drum shaping has been checked by ear.' },
      { title: 'Instruments page and bass rigs', detail: 'Make → Instruments has Keys, Guitar, Bass, Drums and Synth, each with its sound, Play along, and next steps. Bass rigs are 8 basses described by how they are built (P-style, J-style, active 5-string and more) and 5 amps (clean DI, tube head, grind with a clean blend, fuzz, chorus). They are approximations made from General MIDI bass samples, a filter and the effect rack, not models of real gear, and have not been checked by ear.' },
      { title: 'Lyric writing in Fret\'s chat', detail: 'Ask Fret to write a section, fix a line (darker, plainer or stranger), find the hook, map the story or check your lyrics, and save the answers to the lyric sheet, which you can finalize and download as a Word or text file. Offline, Fret only writes rough starter lines from image banks and swaps words; real writing needs the live AI key. The Word file has not been opened in Word yet. Spanish lines are counted with sinalefa and checked for consonante or asonante rhyme by rule, and have not been checked by a native speaker.' },
      { title: 'Sing it back', detail: 'Sing your words over the guide and see which ones landed early, late or not at all. Tested only with a fake mic playing computer-made audio, not a real voice. Use headphones so the guide does not leak into the mic.' },
      { title: 'Lyrics on the song card', detail: 'Write lyrics per section on Create. Each line shows its syllables against the beats it has, stress problems and rhyme letters. Hear it plays a guide melody for the words, and Mumble it turns a hummed take into a da-DA rhythm and word ideas. Tested with a fake mic and computer-made audio, not a real voice, and the guide melody has not been checked by ear.' },
      { title: 'New layout', detail: 'The nav is now four tabs (Make, Play, Record, Listen), the Studio has tabs and four big vocal knobs, and Keys hides its extra controls. Checked in a headless browser only.' },
      { title: 'Phones and tablets', detail: 'Pages fit small screens, but sound, recording and MIDI have not been checked on phones.' },
    ],
  },
  {
    id: 'sound',
    heading: 'Sound and mixing',
    intro: 'The music is made from patterns and recorded instruments, and the levels have not been set by ear yet.',
    tone: 'warn',
    items: [
      { title: 'Instrument levels', detail: '"Fix my mix" (Create → Parts → Whole song, or ask Fret) now measures every part and balances the levels and EQ, but nobody has checked the results by ear yet, and songs start unmixed until you use it.' },
      { title: 'Instruments from the web', detail: '30 recorded instruments come built in. Others load from a free online library the first time you pick them, and those have not been checked.' },
      { title: 'Not AI audio', detail: 'Fret generates whole songs as notes you can edit, perform and own, played by built-in instruments. It is not an AI audio generator like Suno, so it will not sound like a finished record. Bringing in a song from Suno or elsewhere is optional, for stem splitting and rehearsal.' },
      { title: 'Fret lyric edits', detail: 'Offline lyric edits ("make the lyrics darker", "shorten the lyrics") are rule-based word swaps and tightening, not creative writing, and Fret says so. Real lyric coaching needs the live AI key (see below).' },
    ],
  },
  {
    id: 'setup',
    heading: 'Needs setup before it works here',
    intro: 'Some features need an outside service or a server on your own computer. Each one shows whether it is on right now.',
    tone: 'off',
    items: [
      { title: 'Fret\'s live AI', detail: 'Without it, Fret uses a built-in brain that understands a fixed set of requests. With it, Fret can answer anything, take the wheel and coach your lyrics. Needs an Anthropic API key on the server.', check: 'liveAi' },
      { title: 'Sample search', detail: 'Finding real drum sounds on Freesound needs a Freesound API key on the server.', check: 'freesound' },
      { title: 'Lyric inspiration from artists', detail: 'Studying an artist, album or song list needs a Firecrawl API key on the server. It has not been tried on real lyrics pages yet. It only returns themes and prompts and never shows the lyrics.', check: 'firecrawl' },
      { title: 'Stem splitting', detail: 'Splitting a song into vocals, drums, bass and other (and the best-quality vocal mute) needs the Python server running on your own computer. It does not work on riffmancer.vercel.app.', check: 'stemServer' },
    ],
  },
  {
    id: 'limits',
    heading: 'Limits to know about',
    intro: 'These are how it works today, not bugs.',
    tone: 'info',
    items: [
      { title: 'Saved only in this browser', detail: 'Songs, takes, projects, Library snapshots and samples, and your sampler sounds live in this browser on this device. There are no accounts and nothing syncs. Clearing site data deletes them, so export anything you want to keep.' },
      { title: 'DAW export is a download, for every DAW', detail: 'Ableton Live, FL Studio, Audacity, GarageBand, Reaper, Logic Pro, Cubase, Studio One, Bitwig, Cakewalk and BandLab all read WAV and MIDI, so Riffmancer downloads a zip of stems and MIDI that you drag into your DAW yourself. There are no proprietary project files (no .als or .flp), and making the zip can take a minute or two.' },
      { title: 'New pages', detail: 'Live mode and Keys are the newest pages and have had the least testing.' },
      { title: 'Audio from links', detail: 'Pasting a YouTube, SoundCloud or Bandcamp link in Fret\'s chat needs the Riffmancer server on your computer with yt-dlp. On the website, download the audio and attach the file. Spotify and Apple Music links can\'t be used. Only use audio you have the rights to.' },
      { title: 'Desktop Chrome or Edge works best', detail: 'Other browsers may play sound, but MIDI and some recording features need Chrome or Edge.' },
    ],
  },
  {
    id: 'missing',
    heading: 'Not built yet',
    intro: 'Planned, but not in the app today.',
    tone: 'todo',
    items: [
      { title: 'Pan and effect automation', detail: 'Volume can be automated, but pan and effect settings can\'t change over time yet.' },
      { title: 'Mastering and an arrangement view', detail: 'There is a master bus with presets, but no real mastering or full arrangement timeline yet.' },
      { title: 'Accounts and cloud saves', detail: 'No sign-in, sharing or saving across devices.' },
      { title: 'AI-generated audio', detail: 'Outside services like ElevenLabs are planned but not connected.' },
    ],
  },
]

export const SERVICE_LABELS: Record<ServiceCheck, string> = {
  liveAi: 'Live AI',
  freesound: 'Freesound',
  firecrawl: 'Firecrawl',
  stemServer: 'Local server',
}

/** One short paragraph for Fret when someone asks what isn't finished. */
export function statusSummary(): string {
  const missing = STATUS_SECTIONS.find((section) => section.id === 'missing')?.items.map((item) => item.title.replace(/ \(.*\)$/, '').toLowerCase()) ?? []
  return [
    'Honest answer: Riffmancer is still being built.',
    'Most of it has only been tested with simulated MIDI, a fake mic and computer-made audio, and the instrument levels haven\'t been mixed by ear yet.',
    'Live AI, sample search and lyric inspiration need API keys on the server, and stem splitting needs the local server.',
    `Not built yet: ${missing.join(', ')}.`,
    'Everything saves only in this browser. The full list is on the "What\'s not done yet" page.',
  ].join(' ')
}

export const STATUS_REQUEST = /\b(what('s| is| isn'?t)( not)? (done|finished|unfinished|missing from (riffmancer|the app|this app)|working yet)|still being built|work in progress|is (this|it|riffmancer|the app) (finished|done|ready|in beta|a beta)|known (issues|bugs|problems)|what (doesn'?t|does not|can'?t|cannot) (it|you|riffmancer|the app) do|(riffmancer|app)('s)? limitations|disclaimer)\b/
