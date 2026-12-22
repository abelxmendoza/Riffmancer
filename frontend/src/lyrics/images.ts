/**
 * Image banks by genre family: concrete nouns, verbs and places a genre's lyrics tend to live in.
 * They are prompts for the writer's own lines, never finished lyrics.
 */

export type ImageFamily = 'goth' | 'metal' | 'punk' | 'rock' | 'night' | 'heat' | 'road' | 'plain'

export interface ImageBank {
  family: ImageFamily
  label: string
  /** One line on where this genre's words live. */
  world: string
  nouns: string[]
  verbs: string[]
  places: string[]
}

export const IMAGE_BANKS: Record<ImageFamily, ImageBank> = {
  goth: {
    family: 'goth', label: 'Cold city', world: 'Concrete, neon and cold: small objects under bad light, said flatly.',
    nouns: ['static', 'chrome', 'glass', 'smoke', 'ash', 'wire', 'frost', 'neon', 'ink', 'moth', 'rust', 'teeth', 'salt', 'mirror', 'velvet', 'siren', 'signal', 'shadow', 'tile', 'film', 'radio', 'cathode', 'ceiling', 'cigarette', 'streetlight'],
    verbs: ['flicker', 'hum', 'freeze', 'drown', 'fade', 'crack', 'dim', 'drift', 'stall', 'rust'],
    places: ['the underpass', 'a tower block', 'the last train', 'a basement club', 'the parking lot', 'an empty ward', 'the motorway', 'a bedsit'],
  },
  metal: {
    family: 'metal', label: 'Myth and ruin', world: 'Myth, war and ruin: big stakes, old stone, iron and fire.',
    nouns: ['iron', 'bone', 'throne', 'crown', 'blade', 'pyre', 'ash', 'tomb', 'serpent', 'storm', 'chain', 'altar', 'wolf', 'raven', 'steel', 'blood', 'skull', 'rune', 'hammer', 'ember', 'abyss', 'oath'],
    verbs: ['burn', 'crush', 'rise', 'bleed', 'devour', 'shatter', 'forge', 'summon', 'tear', 'reign'],
    places: ['the battlefield', 'a ruined keep', 'the frozen north', 'the void', 'a sunken temple', 'the gallows', 'the iron gate', 'the pit'],
  },
  punk: {
    family: 'punk', label: 'Street level', world: 'The street, the rent and the boss: blunt, fast and specific.',
    nouns: ['brick', 'boots', 'rent', 'riot', 'spit', 'graffiti', 'curfew', 'paycheck', 'flyer', 'cop', 'van', 'bottle', 'fence', 'sirens', 'patches', 'pavement'],
    verbs: ['smash', 'shout', 'run', 'kick', 'spit', 'break', 'burn', 'quit', 'march', 'scrawl'],
    places: ['the squat', 'the dole queue', 'a basement show', 'the high street', 'the back of the van', 'the bus stop', 'the precinct', 'the loading dock'],
  },
  rock: {
    family: 'rock', label: 'Bars and highways', world: 'Bars, cars and long nights: sweat, whiskey and a radio on.',
    nouns: ['whiskey', 'jukebox', 'engine', 'neon', 'gravel', 'dust', 'leather', 'smoke', 'thunder', 'diesel', 'denim', 'rain', 'amp', 'jacket', 'headlights'],
    verbs: ['roll', 'burn', 'drive', 'howl', 'shake', 'ride', 'drink', 'swing', 'growl', 'wander'],
    places: ['the county line', 'a roadside bar', 'the back seat', 'the last motel', 'the interstate', 'a gas station', 'the levee', 'the stage door'],
  },
  night: {
    family: 'night', label: 'After hours', world: 'Speed and night: lights streaking past, pulse, bass and the city at 3am.',
    nouns: ['pulse', 'strobe', 'signal', 'skyline', 'tunnel', 'concrete', 'rain', 'laser', 'subway', 'circuit', 'satellite', 'heartbeat', 'static', 'glow'],
    verbs: ['rush', 'blur', 'glide', 'pulse', 'race', 'spin', 'flash', 'fall', 'chase', 'surge'],
    places: ['the rooftop', 'the night bus', 'a warehouse', 'the overpass', 'the dance floor', 'the docks', 'the tunnel', 'the edge of town'],
  },
  heat: {
    family: 'heat', label: 'Heat and night', world: 'Heat, rhythm and the club: bodies, lights, money and the late drive home.',
    nouns: ['heat', 'perfume', 'gold', 'chain', 'sweat', 'skin', 'lights', 'bass', 'smoke', 'rum', 'hips', 'mirror', 'ice', 'roses', 'cash'],
    verbs: ['move', 'burn', 'shine', 'drip', 'pull', 'ride', 'spin', 'melt', 'tempt', 'glow'],
    places: ['the beach', 'the club', 'the back seat', 'the corner', 'the balcony', 'a rooftop pool', 'the boulevard', 'the after party'],
  },
  road: {
    family: 'road', label: 'Desert road', world: 'The road and the border: dust, trucks, family, pride and heartbreak.',
    nouns: ['dust', 'boots', 'truck', 'border', 'moon', 'cactus', 'tequila', 'accordion', 'saddle', 'horse', 'rosary', 'wind', 'river', 'hat', 'gravel'],
    verbs: ['ride', 'cross', 'drink', 'wait', 'pray', 'wander', 'cry', 'leave', 'return', 'burn'],
    places: ['the border', 'the ranch', 'the cantina', 'the highway', 'the river', 'the plaza', 'my old town', 'the sierra'],
  },
  plain: {
    family: 'plain', label: 'Everyday', world: 'Everyday things said exactly: a kitchen, a phone, a door, a morning.',
    nouns: ['coffee', 'keys', 'window', 'door', 'phone', 'kitchen', 'sheets', 'stairs', 'rain', 'jacket', 'radio', 'letter', 'photograph', 'porch', 'ceiling'],
    verbs: ['wait', 'call', 'leave', 'stay', 'drive', 'hold', 'wake', 'break', 'burn', 'fold'],
    places: ['the kitchen', 'the porch', 'the car', 'your street', 'the station', 'the front step', 'the hallway', 'the corner shop'],
  },
}

export function imageFamily(genreId: string | undefined): ImageFamily {
  const id = genreId ?? ''
  if (/^(post-punk|darkwave|darksynth|ebm|shoegaze)$/.test(id)) return 'goth'
  if (id === 'metal' || id.startsWith('metal-')) return 'metal'
  if (id === 'punk') return 'punk'
  if (id === 'rock' || id.startsWith('rock-')) return 'rock'
  if (/^(drum-and-bass|house)$/.test(id)) return 'night'
  if (/^(reggaeton|phonk|boom-bap)$/.test(id)) return 'heat'
  if (id === 'norteno') return 'road'
  return 'plain'
}

export const imageBankFor = (genreId: string | undefined) => IMAGE_BANKS[imageFamily(genreId)]

/** A few prompts mixing the bank's words, e.g. "Put static and a moth in the underpass." */
export function imagePrompts(genreId: string | undefined, seed = 0, count = 3): string[] {
  const bank = imageBankFor(genreId)
  const at = <T,>(list: T[], offset: number) => list[Math.abs(seed * 7 + offset * 13) % list.length]
  return Array.from({ length: count }, (_, index) => {
    const noun = at(bank.nouns, index * 3)
    let other = at(bank.nouns, index * 3 + 5)
    if (other === noun) other = at(bank.nouns, index * 3 + 6)
    return `Put ${noun} and ${other} in ${at(bank.places, index)}. Make something ${at(bank.verbs, index)}.`
  })
}
