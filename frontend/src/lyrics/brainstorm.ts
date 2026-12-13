/**
 * Offline songwriting helpers: turn a feeling into concrete images, build metaphors, shape hooks,
 * and suggest song shapes and techniques. Everything here is written for Riffmancer; it teaches
 * the craft (imagery, repetition, rhyme, structure) without quoting anyone's lyrics.
 */

export interface FeelingBank {
  id: string
  label: string
  /** Words that point to it when someone describes how they feel. */
  cues: RegExp
  images: string[]
  places: string[]
  objects: string[]
  verbs: string[]
  questions: string[]
}

export const FEELINGS: FeelingBank[] = [
  {
    id: 'heartbreak', label: 'Heartbreak', cues: /heart ?break|broke up|breakup|dumped|left me|she left|he left|ex\b|cheat/,
    images: ['your toothbrush still in the cup', 'two coffee mugs, one never washed', 'the dent you left in the pillow', 'your name lighting up a phone I won’t answer', 'a hoodie that still smells like your cigarettes'],
    places: ['the parking lot where we said it', 'a kitchen at 3 a.m.', 'the back seat of a borrowed car', 'the bus stop outside your old place'],
    objects: ['a spare key', 'a cracked phone screen', 'a mixtape', 'a ring in a drawer', 'a polaroid'],
    verbs: ['unravel', 'rewind', 'scrape', 'peel', 'fade', 'echo'],
    questions: ['What is the last thing they said to you, word for word?', 'What object in your room still belongs to them?', 'What do you do now at the time you used to call?'],
  },
  {
    id: 'anger', label: 'Anger', cues: /angry|anger|rage|mad\b|pissed|furious|hate|sick of|fed up/,
    images: ['knuckles white on the steering wheel', 'a slammed door still shaking on its hinges', 'teeth grinding down to chalk', 'a fuse burning down a wire', 'red light pulsing behind my eyes'],
    places: ['a boss’s glass office', 'a packed train at rush hour', 'a courtroom', 'the dinner table'],
    objects: ['a lit match', 'a brick', 'a megaphone', 'a broken bottle', 'a fist-sized hole in drywall'],
    verbs: ['snap', 'burn', 'shatter', 'grind', 'tear', 'erupt'],
    questions: ['Who exactly are you angry at, and what did they do?', 'What would you say if they couldn’t answer back?', 'Where in your body do you feel it?'],
  },
  {
    id: 'loneliness', label: 'Loneliness', cues: /lonely|alone|isolat|no one|nobody|empty|by myself/,
    images: ['one plate in the sink', 'a TV talking to an empty couch', 'a phone with no new messages', 'streetlights buzzing for nobody', 'my breath fogging a window no one looks through'],
    places: ['a 24-hour laundromat', 'an empty bus at the last stop', 'a motel off the highway', 'a crowded party where no one knows your name'],
    objects: ['a table set for one', 'a dead houseplant', 'an unread group chat', 'a ceiling fan', 'a dial tone'],
    verbs: ['drift', 'echo', 'hollow', 'wait', 'hum', 'flicker'],
    questions: ['What is the loudest sound in your room when you are alone?', 'Who do you almost call?', 'What do you do to fill the quiet?'],
  },
  {
    id: 'longing', label: 'Longing', cues: /miss|longing|wish|yearn|want you|crave|far away|distance/,
    images: ['your number typed out and never sent', 'a plane crossing the moon', 'counting the hours on a different time zone', 'a song playing in a store that stops me cold', 'your voice in an old voicemail'],
    places: ['an airport departure gate', 'the edge of a pier', 'a train window at night', 'the town you grew up in'],
    objects: ['a postcard', 'a ticket stub', 'a jacket you forgot', 'a compass', 'a radio between stations'],
    verbs: ['reach', 'ache', 'pull', 'drift', 'circle', 'wait'],
    questions: ['If they walked in right now, what would you do first?', 'What place makes you think of them?', 'What do you miss that nobody else would notice?'],
  },
  {
    id: 'anxiety', label: 'Anxiety', cues: /anxious|anxiety|panic|nervous|worry|overthink|can'?t sleep|insomnia|stress/,
    images: ['a ceiling I know every crack of', 'my heartbeat in my ears at 4 a.m.', 'twelve tabs open in my head', 'a clock ticking louder than it should', 'hands that won’t stop shaking'],
    places: ['a waiting room', 'a hallway with too many doors', 'a crowded elevator', 'my bed at dawn'],
    objects: ['a dripping faucet', 'a phone face down', 'a pill bottle', 'a tangled cord', 'a smoke alarm chirp'],
    verbs: ['spin', 'tighten', 'race', 'buzz', 'crawl', 'spiral'],
    questions: ['What thought keeps coming back at night?', 'What does the room sound like when you can’t sleep?', 'What would calm feel like, physically?'],
  },
  {
    id: 'rebellion', label: 'Rebellion', cues: /rebel|fight back|system|rules|authority|riot|revolt|burn it down|resist|government|cops/,
    images: ['spray paint dripping down a bank wall', 'a crowd stomping in time', 'cuffs that don’t fit', 'a flag on fire in the rain', 'a fist through the static'],
    places: ['a basement show', 'the steps of city hall', 'a skate park at midnight', 'a factory floor'],
    objects: ['a megaphone', 'a brick', 'a safety pin', 'a cracked badge', 'a stolen mic'],
    verbs: ['riot', 'break', 'refuse', 'scream', 'tear down', 'march'],
    questions: ['What rule makes you angriest?', 'Who is the “they” in your song?', 'What would you change tomorrow if you could?'],
  },
  {
    id: 'grief', label: 'Grief', cues: /grief|griev|died|death|passed away|funeral|gone forever|loss|lost (him|her|them)/,
    images: ['their handwriting on a grocery list', 'a voicemail I can’t delete', 'their coat still on the hook', 'setting one too many places at the table', 'flowers wilting on a fresh grave'],
    places: ['a hospital hallway', 'their empty chair', 'a cemetery in the rain', 'the house after everyone leaves'],
    objects: ['a watch that still ticks', 'a funeral program', 'an old photo', 'a recipe card', 'a phone number I still have'],
    verbs: ['carry', 'hold', 'sink', 'fade', 'keep', 'bury'],
    questions: ['What small habit of theirs do you notice everywhere?', 'What did you never get to say?', 'What do you still keep of theirs?'],
  },
  {
    id: 'desire', label: 'Desire', cues: /desire|want|lust|crush|attraction|tonight|kiss|body|dance with/,
    images: ['your lipstick on my glass', 'bass shaking the floor under us', 'sweat and neon on your skin', 'your hand finding mine in the dark', 'the heat of the room after midnight'],
    places: ['a packed dance floor', 'a rooftop at 2 a.m.', 'a car with the windows fogged', 'the back of the club'],
    objects: ['a strobe light', 'a cigarette shared', 'a room key', 'gold hoops', 'a cold drink sweating'],
    verbs: ['pull', 'move', 'melt', 'burn', 'chase', 'grind'],
    questions: ['What is the first thing you noticed about them?', 'Where are you, and what song is playing?', 'What do you want to happen next?'],
  },
  {
    id: 'numbness', label: 'Numbness', cues: /numb|nothing|don'?t feel|empty|void|dead inside|zombie|autopilot/,
    images: ['static on a TV no one is watching', 'scrolling until the sun comes up', 'the same gray morning on repeat', 'a cigarette burning down untouched', 'a mirror that looks back without me'],
    places: ['a fluorescent office', 'a gas station at dawn', 'a gray suburb', 'a hospital waiting room'],
    objects: ['a flat soda', 'an alarm I snooze', 'a dead battery', 'a blank page', 'a dial tone'],
    verbs: ['drift', 'freeze', 'stall', 'fade', 'blur', 'sleepwalk'],
    questions: ['When did you last feel something strongly?', 'What does an ordinary day look like right now?', 'What do you do on autopilot?'],
  },
  {
    id: 'hope', label: 'Hope', cues: /hope|better|healing|heal|someday|tomorrow|start over|new start|rise/,
    images: ['first light cracking through blinds', 'a seed splitting the concrete', 'the engine finally turning over', 'windows down on an open highway', 'my own voice getting louder'],
    places: ['a rooftop at sunrise', 'an empty highway', 'a new apartment with no furniture', 'a field after the storm'],
    objects: ['a fresh notebook', 'a train ticket', 'a key to a new door', 'a candle', 'a guitar with new strings'],
    verbs: ['rise', 'bloom', 'break through', 'climb', 'wake', 'run'],
    questions: ['What is one small thing that is better than last year?', 'Who or what got you through?', 'What will you do the day it is over?'],
  },
  {
    id: 'regret', label: 'Regret', cues: /regret|sorry|my fault|should have|shouldn'?t have|mistake|apolog|guilt/,
    images: ['words I can’t pull back out of the air', 'a bridge I watched burn from the car', 'a text I deleted before sending', 'an apology rehearsed to the mirror', 'the look on your face when I said it'],
    places: ['the porch where I said it', 'a courtroom of my own head', 'the road out of town', 'an empty church'],
    objects: ['a returned letter', 'a broken promise ring', 'a rearview mirror', 'a confession booth', 'a stopped clock'],
    verbs: ['undo', 'rewind', 'carry', 'confess', 'haunt', 'replay'],
    questions: ['What exactly would you do differently?', 'Who do you owe an apology?', 'What do you tell yourself to sleep at night?'],
  },
  {
    id: 'joy', label: 'Joy', cues: /happy|joy|alive|celebrat|party|free|summer|good times|euphor/,
    images: ['laughing so hard the car swerves', 'sunburnt shoulders and cheap beer', 'everyone screaming the chorus back', 'a dance floor that won’t let go', 'the bass hitting right as the lights drop'],
    places: ['a summer block party', 'the front row', 'a beach at night', 'a friend’s couch at 4 a.m.'],
    objects: ['a speaker on the windowsill', 'confetti', 'sparklers', 'a skateboard', 'a cooler of ice'],
    verbs: ['jump', 'shine', 'spin', 'shout', 'fly', 'bounce'],
    questions: ['Who is with you?', 'What song is playing?', 'What do you want to remember about tonight?'],
  },
]

export function findFeeling(text: string): FeelingBank | undefined {
  const lower = text.toLowerCase()
  return FEELINGS.find((feeling) => feeling.id === lower || feeling.label.toLowerCase() === lower) ?? FEELINGS.find((feeling) => feeling.cues.test(lower))
}

type Random = () => number
const pick = <T,>(items: T[], random: Random): T => items[Math.floor(random() * items.length) % items.length]

/** A handful of fresh metaphors and similes for a feeling, built from its concrete images. */
export function metaphors(feeling: FeelingBank, random: Random = Math.random, count = 5): string[] {
  const name = feeling.label.toLowerCase()
  const templates = [
    () => `My ${name} is ${pick(feeling.objects, random)} nobody sees`,
    () => `You left like ${pick(feeling.images, random)}`,
    () => `I ${pick(feeling.verbs, random)} like ${pick(feeling.places, random)} after closing`,
    () => `This ${name} is ${pick(feeling.places, random)}, and I live there now`,
    () => `Every night is ${pick(feeling.images, random)}`,
    () => `I keep you like ${pick(feeling.objects, random)} in my pocket`,
    () => `${capital(pick(feeling.verbs, random))} me down to ${pick(feeling.objects, random)}`,
  ]
  const out = new Set<string>()
  let guard = 0
  while (out.size < count && guard++ < 40) out.add(pick(templates, random)())
  return [...out]
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Ways to turn a line into a hook through repetition. */
export function hookIdeas(line: string): string[] {
  const clean = line.trim().replace(/[.,!?]+$/, '')
  if (!clean) return []
  const words = clean.split(/\s+/)
  const last = words[words.length - 1]
  const short = words.slice(0, Math.min(4, words.length)).join(' ')
  return [
    `Say it twice, then answer it: "${clean}, ${clean.toLowerCase()} / (and I…)"`,
    `Cut it to the punch: "${short}" ×4, change the last word on the 4th`,
    `Title drop: end every chorus on "${clean}"`,
    `Call and response: you sing "${clean}", the double or crowd shouts "${last}!"`,
    `Turn it in the last chorus: keep the words, change one ("${words.slice(0, -1).join(' ')} …")`,
  ]
}

export const TECHNIQUES: { name: string; how: string; example: string }[] = [
  { name: 'Show, don’t tell', how: 'Swap a feeling word for something you can see, hear or touch.', example: '“I’m lonely” → “one plate in the sink, the TV talking to no one”' },
  { name: 'Anaphora', how: 'Start several lines the same way to build pressure.', example: '“I remember the… / I remember the… / I remember you…”' },
  { name: 'Epistrophe', how: 'End several lines with the same word, so it becomes the hook.', example: '“…in the dark / …lost in the dark / …you’re still in the dark”' },
  { name: 'Internal rhyme', how: 'Rhyme inside the line, not just at the end. Great for flow.', example: '“Cold steel, no deal, I don’t feel”' },
  { name: 'Near rhyme', how: 'Same vowel, different ending. Sounds less forced than perfect rhyme.', example: '“home / alone”, “fire / tired”, “heart / dark”' },
  { name: 'Settled vs open rhymes', how: 'Perfect rhymes close a thought. Family, add-or-drop, assonance and consonance feel more and more open. Put the settled rhyme where the song should land, the open ones where it should keep moving.', example: '“night / light” (settled), “night / like” (family), “night / time” (open), “back / rock” (unsettled)' },
  { name: 'Stress on the beat', how: 'Say the line out loud: the syllables you lean on (●) go on beats, the weak ones in between. Lines sung to the same melody need the same number of stresses.', example: '“be-CAUSE” starts on the “and” before the beat, so CAUSE lands on 1' },
  { name: 'Specific details', how: 'Names, numbers, brands and places make a line feel true.', example: '“Room 9 at the Starlite Motel” beats “a hotel”' },
  { name: 'Contrast', how: 'Put two opposite images side by side.', example: '“Summer outside, winter in this room”' },
  { name: 'Second person', how: 'Sing to someone (“you”). It turns a diary into a conversation.', example: '“You kept the keys, I kept the silence”' },
  { name: 'The turn', how: 'Change one word in the last chorus so the meaning flips.', example: '“I can’t let go” → “I just let go”' },
  { name: 'Prosody', how: 'Match the music to the meaning: short choppy lines for panic, long ones for longing. Stressed syllables on strong beats.', example: 'Put “BREAK” on the snare, not on the off-beat.' },
]

export const SHAPES: Record<string, { name: string; parts: string[]; note: string }> = {
  'post-punk': { name: 'Post punk', parts: ['Intro (riff)', 'Verse', 'Verse', 'Chorus', 'Verse', 'Chorus', 'Bridge (spoken or repeated line)', 'Chorus ×2'], note: 'Verses can be half-spoken. A one-line chorus repeated works great.' },
  metal: { name: 'Metal', parts: ['Intro', 'Verse (screams)', 'Pre-chorus', 'Chorus (cleans or gang vocals)', 'Verse', 'Chorus', 'Breakdown (one repeated line)', 'Chorus'], note: 'Write the breakdown line short and brutal, 2–5 words.' },
  punk: { name: 'Punk', parts: ['Count-in', 'Verse', 'Chorus', 'Verse', 'Chorus', 'Bridge (gang shout)', 'Chorus ×2'], note: 'Keep it under 3 minutes. The chorus should be shoutable on the first listen.' },
  'drum-and-bass': { name: 'Drum and bass', parts: ['Intro (atmospheric line)', 'Build', 'Drop (hook or MC)', 'Breakdown (sung)', 'Build', 'Drop 2'], note: 'Few words over the drop. Save the story for the breakdown.' },
  reggaeton: { name: 'Reggaeton', parts: ['Intro (ad-libs, tag)', 'Coro', 'Verso 1', 'Pre-coro', 'Coro', 'Verso 2', 'Coro', 'Outro'], note: 'Open with the coro. Short, repeated, melodic, with ad-libs answering it.' },
  'boom-bap': { name: 'Boom bap', parts: ['Intro', 'Verse (16 bars)', 'Hook (8 bars)', 'Verse (16 bars)', 'Hook', 'Verse', 'Hook'], note: '16-bar verses, 8-bar hooks. End bars on the snare.' },
  house: { name: 'House', parts: ['Intro', 'Vocal hook', 'Build', 'Drop (hook repeated)', 'Break (sung line)', 'Drop'], note: 'One great phrase repeated is enough.' },
}

export const shapeFor = (genreId: string | undefined) => SHAPES[genreId ?? ''] ?? SHAPES['post-punk']
