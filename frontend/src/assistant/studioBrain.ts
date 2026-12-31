import { getGenre } from '../beatmaker/genres'
import { allVocalPresets, defaultPresetFor, getVocalPreset } from '../studio/presets'
import { suggestVocalPresets } from '../studio/presetPick'
import { describeVocal, vocalName } from '../studio/vocalSound'
import { readStudioView, type StudioAction } from './bus'
import { parseAutomationAsk } from '../studio/automation'
import { findGenre, findTempo, type EngineContext, type Reply } from './engine'
import { singingTip } from '../studio/lyricEdit'

type StudioReply = Pick<Reply, 'text'> & Partial<Reply>

const STUDIO_WORDS = /\b(studio|vocals?|voice|sing(ing)?|mic|microphone|takes?|acapella|a cappella|preset|auto-?tune|pitch correction)\b/

const ANSWERS: [RegExp, string][] = [
  [/\blatency\b|\bout of (time|sync)\b|\b(late|early|behind|ahead)\b|\boff ?beat\b|\bdrag(ging)?\b/, 'If your takes land late, open Settings in the Studio transport and raise "Latency fix" until a clap on the beat lines up with the grid. Bluetooth headphones add 150–250 ms, so wired headphones make life much easier.'],
  [/\bheadphones?\b|\bfeedback\b|\bbleed\b|\becho(es)? of the beat\b/, 'Wear headphones while recording, otherwise the mic picks up the instrumental and you get echoes and feedback. Wired is best: Bluetooth adds a lot of delay.'],
  [/\bhow\b.*\brecord\b|\brecord(ing)? (my )?vocals?\b|\bget started\b/, 'Import your instrumental, check the lead track has the red ● armed, put on headphones and hit Record. You get a one-bar count-in, then sing. Hit Stop when done. Record again at the same spot and the new take stacks on top; pick your favourite from the take list.'],
  [/\btakes?\b|\bcomp(ing)?\b|\btrim(ming)?\b|\bfades?\b|\bsplit\b/, 'Every time you record over the same spot, the new take stacks into the same clip. Click a clip to see its takes and pick the ★ one. To comp, put the playhead where you want to switch, hit "Split at playhead", and pick a different take for each part. Drag a selected clip\'s edges to trim it (hold Shift to snap to beats), or use "Start here" / "End here", and set fades with the Fade in and Fade out sliders. Or tell me: "split here", "fade out the vocal over 2 seconds". Turn on Loop to record take after take without stopping; each pass becomes its own take.'],
  [/\bautomat(e|ion|ing)\b|\bride\b.*\b(level|volume|fader)\b|\bvolume (changes?|over time)\b/, 'Each track has an A button that opens its volume lane. Click the lane to add a point, drag points up and down, double-click one to remove it. Or tell me: "fade the song out at the end", "duck the beat 6 dB from 0:40 to 0:55", "turn the vocal up 3 dB from 1:00 to 1:30", "clear the automation". Pan and effects can\'t be automated yet.'],
  [/\bauto ?tune\b|\bpitch (correction|fix)\b|\bmelodyne\b/, 'Pick a vocal track and set Pitch correction to Subtle (a light touch-up), Natural (in tune like a modern record) or Hard (the robotic autotune effect). It tunes to the song\'s key from the lyrics helper, or the key you sing in, and keeps your original takes. Or just say "autotune my vocals".'],
  [/\bstems?\b|\bexport\b|\bbounce\b|\bmix ?down\b|\bdownload\b|\bableton\b|\bfl studio\b|\bfruity ?loops\b|\baudacity\b|\bgarage ?band\b|\breaper\b|\blogic\b|\bcubase\b|\bstudio one\b|\bbitwig\b|\bcakewalk\b|\bband ?lab\b|\bdaw\b/, '"Export mix" renders the whole song through the master bus as a WAV. "Export stems" gives a zip with every track on its own, effects included, plus an all-vocals file. "DAW export pack" bundles mix + stems + lyrics + a README with tempo and per-DAW import steps for Ableton Live, FL Studio, Audacity, GarageBand, Reaper, Logic Pro, Cubase, Studio One, Bitwig, Cakewalk and BandLab — WAV stems line up at bar 1 in all of them, ready for any DAW or a mixing engineer. For Audacity, open open-in-audacity.lof from the unzipped pack and every stem lands on its own track, with section labels in audacity-labels.txt. Say "export for Ableton" (or any DAW) and I will build the pack.'],
  [/\b(import|suno|udio|instrumental|beat from)\b/, 'Hit "Import instrumental" and pick an MP3 or WAV — a song Fret generated in Create works great, as do Stem Lab stems, and Suno/Udio exports work too if you already have one (only import songs you have the rights to use). You can import several stems as separate tracks too, or send a take straight from the Beat Maker with "Send to Studio".'],
  [/\bpresets?\b|\bwhich (sound|effect)s?\b|\bvocal chain\b/, ''],
]

const PRESET_WORDS: [RegExp, string][] = [
  [/\bguttural\b|\bgrowl\b|\bdeathcore\b|\bdeath metal\b/, 'metal-guttural'],
  [/\bscream\b|\bfry\b|\bscreams\b/, 'metal-scream'],
  [/\btelephone\b|\bphone\b|\blo-?fi\b/, 'telephone'],
  [/\bmegaphone\b|\bbullhorn\b/, 'megaphone'],
  [/\bgang\b|\bcrowd\b/, 'punk-gang'],
  [/\b(delay )?throws?\b/, 'reggaeton-throw'],
  [/\bliquid\b|\bdiva\b/, 'dnb-liquid'],
  [/\bmc\b|\bhype\b|\bspitting\b/, 'dnb-mc'],
  [/\bbaritone\b|\bdeep\b/, 'post-punk-baritone'],
  [/\bbatcave\b|\bgoth\b/, 'darkwave-lead'],
  [/\bwhisper\b/, 'darkwave-whisper'],
  [/\bfactory\b|\bshout\b/, 'ebm-shout'],
  [/\brobot\b|\bmachine\b/, 'ebm-robot'],
  [/\bneon\b|\bdread\b/, 'darksynth-lead'],
  [/\bharmon(y|ies)\b/, 'harmony-pad'],
  [/\bnatural\b|\bno effects\b|\bplain\b/, 'natural'],
]

const ROLE_WORDS: [RegExp, Extract<StudioAction, { type: 'addTrack' }>['role']][] = [
  [/\bdoubles?\b/, 'double'],
  [/\bharmon(y|ies)\b/, 'harmony'],
  [/\bad-?libs?\b/, 'ad-lib'],
  [/\bscreams?\b/, 'scream'],
  [/\bgang\b/, 'gang'],
  [/\bfx\b|\beffects?\b/, 'fx'],
]

/**
 * "make my vocals dreamy with lots of reverb" → a new vocal preset built from those words, on top
 * of the genre's usual lead sound. Returns nothing when no sound words were understood.
 */
export function describedVocalAction(text: string, genre: string): { action: Extract<StudioAction, { type: 'customPreset' }>; text: string } | undefined {
  const described = describeVocal(text, defaultPresetFor(genre).chain)
  if (!described.words.length) {
    return undefined
  }
  const name = vocalName(described.words)
  const missing = described.missing.length ? ` The Studio can't do ${described.missing.join(' or ')} yet, so I left that out.` : ''
  return {
    action: { type: 'customPreset', name, chain: described.chain, description: `Made from: "${text.slice(0, 80)}"` },
    text: `Made a "${name}" preset (${described.words.join(', ')}) and saved it under Your presets.${missing} Every knob stays editable.`,
  }
}

/** "match my vocal effects to the AI guide", "make me sound like the AI singer": the song's own singer, already on its own track. */
export const MATCH_GUIDE = /\b(match|copy|clone|same as|sound like|like|closer to|similar to)\b.*\b(ai|guide|original|suno)\b ?(singer|guide|vocals?|voice|singer'?s)?|\b(ai|guide) (singer|vocals?)'?s? (effects?|sound|tone|reverb)\b/

/** "copy the vocal effects from a song I like", "match the singer's voice on this track". */
export const COPY_VOCAL = /\b(copy|match|steal|clone|grab|same|recreate|reuse|use)\b.*\b(vocals?|voice|singer|singing)\b.*\b(song|track|record|tune|radio|singer|artist|effects?|sound)\b|\b(vocals?|voice|singer)\b.*\b(like|from) (a|this|that|the|my|some) (song|track|record|tune)\b/

/** "extract the stutter from this vocal", "copy that ma-ma-ma chop onto my voice". */
export const SPLIT_LINES = /\b(split|cut|break)\b.*\b(lines?|takes?|phrases?|sections?)\b|\b(each|every) line\b.*\b(effects?|preset|sound|chain)\b|\bper[- ]line\b/

export const EXTRACT_CHOP = /\b(extract|copy|grab|steal|recreate|reuse|use|put|apply)\b.*\b(chop|stutter|glitch|repeat|ma[- ]?ma)\b|\b(chop|stutter)\b.*\b(vocals?|voice|singer|song|track)\b/

/** "mute the vocals", "remove the singer", "karaoke version of this song". */
export const MUTE_VOCALS = /\b(mute|remove|kill|take out|strip|cut out|get rid of|lose|drop)\b.*\b(vocals?|singer|singing|voice)\b.*?(song|track|it|this|original|$)|\b(karaoke|instrumental) version\b|\bsing over (a|this|the|my) song\b/

/** "pick my presets", "what preset should I use", "choose the best effects for me". */
export const PICK_PRESETS = /\b(pick|choose|find|select|set( up)?|give me|recommend|suggest)\b.*\b(best|perfect|right|good|my)?\s*(presets?|effects|fx|vocal chain|chains?)\b|\bwhat (presets?|effects) should i\b|\bwhich (presets?|effects) (should|would|fits?)\b/

const SAVE_PRESET = /\bsave (this|it|that|the (current )?(sound|chain|effects?)) as (a |my )?(new )?preset(?: called| named)?\s*["“]?([^"”]*)["”]?$/

/** "split here", "cut the clip at the playhead", "trim the start", "fade out over 2 seconds". */
export function clipEditFrom(text: string): Extract<StudioAction, { type: 'edit' }> | undefined {
  const seconds = Number(text.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)\b/)?.[1]) || undefined
  if (/\bfade[- ]?in\b|\bfade (it |the \w+ )?in\b/.test(text)) return { type: 'edit', op: 'fadeIn', seconds }
  if (/\bfade[- ]?out\b|\bfade (it |the \w+ )?out\b/.test(text)) return { type: 'edit', op: 'fadeOut', seconds }
  if (/\b(split|cut|chop)\b.*\b(clip|here|playhead|take|in two|in half)\b|^split( it)?$/.test(text)) return { type: 'edit', op: 'split' }
  if (/\b(trim|cut)\b.*\b(start|beginning|front|before)\b|\bstart (it |the clip )?here\b/.test(text)) return { type: 'edit', op: 'trimStart' }
  if (/\b(trim|cut)\b.*\b(end|tail|after)\b|\bend (it |the clip )?here\b/.test(text)) return { type: 'edit', op: 'trimEnd' }
  return undefined
}

/**
 * Song-level volume moves become automation; a plain "fade out" still fades the selected clip.
 * Automation wins when the words name the song or beat, a time range, dB, or "the end".
 */
export function automationFrom(text: string) {
  const ask = parseAutomationAsk(text)
  if (!ask) return undefined
  if (ask.kind === 'clear' || ask.kind === 'ride') return ask
  const songLevel = /\b(song|beat|instrumental|music|mix|everything|whole thing|backing|track \d+|at the end|the ending|outro|intro)\b|\bfrom \S+ to\b|\bdb\b/.test(text)
  return songLevel ? ask : undefined
}

/** "autotune my vocals", "hard autotune", "fix my pitch", "turn off autotune". */
export const TUNE_REQUEST = /\bauto-?tun(e|ed|ing)\b|\bpitch[- ]?correct(ion|ed)?\b|\b(fix|correct|tune)\b.*\b(pitch|my vocals?|my voice|my singing|the vocals?|notes)\b|\bt-?pain\b/

export function tuneAmountFrom(text: string): 'subtle' | 'natural' | 'hard' | undefined | 'off' {
  if (/\b(off|no|remove|disable|kill|without|stop)\b/.test(text)) return 'off'
  if (/\b(hard|robot(ic)?|t-?pain|heavy|extreme|strong|snap|trap)\b/.test(text)) return 'hard'
  if (/\b(subtle|light|little|touch|gentle|slight|bit)\b/.test(text)) return 'subtle'
  return 'natural'
}

const isQuestion = (text: string) => /\?$|^(how|what|why|where|when|can|does|do|is|which|who)\b/.test(text)

/** Studio part of Fret's built-in brain. Returns nothing when the message isn't about the Studio. */
export function respondStudio(text: string, context: EngineContext): StudioReply | undefined {
  const onStudio = context.route === 'studio'
  const aboutStudio = STUDIO_WORDS.test(text)

  // In a Sing song the AI singer is already on its own track, so matching it needs no upload: run it, even when asked as a question.
  const view = onStudio ? readStudioView() : undefined
  if (view?.song && MATCH_GUIDE.test(text) && /\b(vocals?|voice|singer|effects?|sound|takes?|me|my)\b/.test(text)) {
    if (!view.takes) return { text: 'Sing a few lines first. Then I can match your vocal to the AI singer: their pitch and timing, quieter breaths, softer S sounds, a double, and their reverb, echo and tone. Your takes stay as they are.', mood: 'ready' }
    return {
      text: 'Matching your vocal to the AI singer now: pitch and timing follow them, breaths get quieter, S sounds softer, a double is added, then their reverb, echo and tone. It takes a minute. Your takes stay as they are, and Undo puts it back.',
      studioActions: [{ type: 'vocal', ask: { kind: 'finish', amount: 'singer' } }],
      mood: 'ready',
    }
  }

  if (/\b(go|take me|open|show|switch)\b.*\b(studio|vocal booth)\b/.test(text) && !onStudio) {
    return { text: 'Opening the Studio. Import your instrumental, arm a vocal track and hit Record.', navigate: 'studio' }
  }
  if (!onStudio && /\b(export|bounce|render|download|send|open|take|put)\b/.test(text) && /\bableton\b|\bfl studio\b|\bfruity ?loops\b|\baudacity\b|\bgarage ?band\b|\breaper\b|\blogic\b|\bcubase\b|\bstudio one\b|\bbitwig\b|\bcakewalk\b|\bband ?lab\b|\bdaw pack\b/.test(text)) {
    return { text: 'Opening the Studio to build your DAW export pack — mix, stems, lyrics and an import README for Ableton, FL Studio, Audacity, GarageBand, Reaper and every other DAW.', navigate: 'studio', studioActions: [{ type: 'export', what: 'dawPack' }] }
  }
  if (/\b(suno|udio)\b/.test(text)) {
    return { text: 'Got a Suno song? Download it (WAV or MP3, vocals and all) and say "sing over my Suno song": Practice splits the AI singer out, mutes them, lines up the lyrics and records your own vocal over the band. You can also rehearse it in Live with your part muted or turn the stems into MIDI. No Suno song? Tell me a genre and I\'ll write one here. Only import songs you have the rights to use; your Suno plan terms govern commercial use.', navigate: 'practice' }
  }
  if (/\bsinging tips?\b|\bhow (do i|to) sing\b|\bvocal tips?\b/.test(text)) {
    return { text: `🎤 ${singingTip()} Ask again for another.`, navigate: onStudio ? undefined : 'studio' }
  }
  const draft = text.match(/\b(?:write|draft|make)(?: me)? (?:some )?lyrics(?: about (.+))?/)
  if (draft) {
    return { text: 'Drafting a starter lyric scaffold in the Studio sing-along view — edit it into yours. (Offline draft: structure, not magic.)', navigate: 'studio', studioActions: [{ type: 'draftLyrics', topic: (draft[1] ?? '').trim() }] }
  }
  if (/\blyrics?\b|\bsing-?along\b/.test(text)) {
    const op = /\bdarker\b|\bdark\b/.test(text) ? 'darker' as const
      : /\bbrighter\b|\bhappier\b/.test(text) ? 'brighter' as const
      : /\bshorter\b|\btighten\b|\btrim\b/.test(text) ? 'shorter' as const
      : /\brhyme\b/.test(text) ? 'rhyme' as const
      : /\bmetal\b/.test(text) ? 'metal' as const
      : /\bgoth\b/.test(text) ? 'goth' as const
      : /\bhook\b|\bchorus\b/.test(text) ? 'hook' as const
      : undefined
    if (op) return { text: `On it — ${op} lyrics (honest rule-based edit, check the sing-along view).`, navigate: 'studio', studioActions: [{ type: 'lyrics', op }] }
    return { text: 'Lyrics live in the Studio sing-along view. I can make them darker, brighter, shorter, more metal or goth, check rhymes, or build a hook chorus.', navigate: 'studio' }
  }
  if (!onStudio && /\b(record|track|cut) (my |some )?vocals\b/.test(text)) {
    return { text: 'Vocals happen in the Studio. Opening it now: import your instrumental, put on headphones and hit Record.', navigate: 'studio' }
  }
  if (!onStudio && !aboutStudio) return undefined

  if (SPLIT_LINES.test(text) && !isQuestion(text.replace(/^can you /, ''))) {
    return {
      text: `Line by line it is. Upload the song or vocal stem${onStudio ? '' : ' in the Studio'} under "Split a song into lines" and I'll cut it at the breaths, estimate each line's own reverb, echo, chop and grit, and let you put a line's chain on your track, record takes through it, swap or tweak per line, then comp the best take per line. Estimates, settings only.`,
      studioActions: [{ type: 'matchReference' }],
      navigate: onStudio ? undefined : 'studio',
      mood: 'ready',
    }
  }

  if (EXTRACT_CHOP.test(text) && !isQuestion(text.replace(/^can you /, ''))) {
    return {
      text: `Let's pull that chop out. Upload the song or vocal stem${onStudio ? '' : ' in the Studio'} and I'll spot the stutter pattern — how many repeats, how far apart — then you can hear it re-played on your own vocal, dry against chopped. Pattern only: no audio or words from that song are copied. It's an estimate, so trust your ears.`,
      studioActions: [{ type: 'matchReference' }],
      navigate: onStudio ? undefined : 'studio',
      mood: 'ready',
    }
  }

  if (COPY_VOCAL.test(text) && !isQuestion(text.replace(/^can you /, ''))) {
    return {
      text: `Let's copy it. Upload the song or play it near your mic${onStudio ? '' : ' in the Studio'}, and I'll estimate the reverb, echo, tone, grit and width on the voice and save it as a preset for yours. It's an estimate, so tweak to taste.`,
      studioActions: [{ type: 'matchReference' }],
      navigate: onStudio ? undefined : 'studio',
      mood: 'ready',
    }
  }

  if (TUNE_REQUEST.test(text) && !isQuestion(text.replace(/^can you /, ''))) {
    const amount = tuneAmountFrom(text)
    const what = amount === 'off' ? 'Turned pitch correction off; your original takes play again.' : amount === 'hard' ? 'Hard autotune on: every note snaps, the robotic effect.' : amount === 'subtle' ? 'Subtle pitch correction on: a light touch-up that keeps vibrato and slides.' : 'Natural pitch correction on: in tune like a modern record, still human.'
    return {
      text: `${what} It tunes to the song's key (or the key you sing in) and keeps your original takes.${onStudio ? '' : ' Opening the Studio.'}`,
      studioActions: [{ type: 'tune', amount: amount === 'off' ? undefined : amount }],
      navigate: onStudio ? undefined : 'studio',
      mood: 'ready',
    }
  }
  const automation = onStudio && !isQuestion(text) ? automationFrom(text) : undefined
  if (automation) {
    const say = { clear: 'Clearing the volume automation.', fadeOut: 'Fading it out with automation.', fadeIn: 'Fading it in with automation.', ride: 'Riding the level with automation.' }[automation.kind]
    return { text: `${say} Open the A lane on a track to see or drag the points.`, studioActions: [{ type: 'automate', ask: automation }], mood: 'ready' }
  }
  const edit = onStudio && !isQuestion(text) ? clipEditFrom(text) : undefined
  if (edit) {
    const say = { split: 'Splitting the clip at the playhead.', trimStart: 'Trimming the clip to start at the playhead.', trimEnd: 'Trimming the clip to end at the playhead.', fadeIn: 'Adding a fade in.', fadeOut: 'Adding a fade out.' }[edit.op]
    return { text: say, studioActions: [edit], mood: 'ready' }
  }

  // Recommendations leave the session unchanged until the singer chooses a sound.
  if (/\b(alternatives?|recommend|suggest|options|which|what)\b/.test(text) && /\b(presets?|vocal sounds?|vocal chains?|voice effects?)\b/.test(text)) {
    const genre = context.studio?.genre ?? 'post-punk'
    const picks = suggestVocalPresets(genre, 'lead')
    return { text: `Try these vocal sounds for ${getGenre(genre).name}: ${picks.map(preset => `${preset.name} — ${preset.description}`).join(' • ')}. Say “use [preset name]” to apply one in Studio.` }
  }

  // Described vocal sounds work from any page: the preset waits for the Studio to open.
  if (!isQuestion(text) && /\b(vocals?|voice|preset|singing)\b/.test(text) && !PRESET_WORDS.some(([pattern]) => pattern.test(text))) {
    const described = describedVocalAction(text, context.studio?.genre ?? 'post-punk')
    if (described) return { text: described.text, studioActions: [described.action], navigate: onStudio ? undefined : 'studio', mood: 'ready' }
  }
  const save = text.match(SAVE_PRESET)
  if (save && onStudio) {
    const name = (save[6]?.trim() || 'my vocal').replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    return { text: `Saved the selected track's effects as "${name}" under Your presets.`, studioActions: [{ type: 'savePreset', name }] }
  }

  if (isQuestion(text)) {
    for (const [pattern, answer] of ANSWERS) {
      if (!pattern.test(text)) continue
      if (answer) return { text: answer }
      const genre = context.studio?.genre ?? 'post-punk'
      const list = suggestVocalPresets(genre, 'lead').map((preset) => `${preset.name} (${preset.description})`).join('; ')
      return { text: `Vocal presets for ${getGenre(genre).name}: ${list}. Say "use the scream preset" or pick one on the track. Every knob stays editable.` }
    }
    return undefined
  }
  if (!onStudio) return undefined
  // A beat request on the Studio page belongs to the Beat Maker.
  if (/\bbeats?\b/.test(text) && findGenre(text)) return undefined

  const actions: StudioAction[] = []
  const said: string[] = []

  const addsTrack = /\b(add|new|another|create)\b.*\btracks?\b|\badd (a |an |another )?(doubles?|harmon(y|ies)|ad-?libs?|screams?|gang|lead|vocal)\b/.test(text)
  if (addsTrack) {
    const role = ROLE_WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? 'lead'
    actions.push({ type: 'addTrack', role })
    said.push(`added a ${role === 'lead' ? 'vocal' : role} track`)
  }

  const genre = findGenre(text)
  if (genre && !addsTrack) {
    actions.push({ type: 'genre', id: genre })
    said.push(`switched the vocal presets and master to ${getGenre(genre).name}`)
  }

  if (!addsTrack && /\b(preset|use|give|make|switch|set|sound|voice|vocals?|try)\b/.test(text)) {
    const named = [...allVocalPresets()].sort((a, b) => b.name.length - a.name.length).find(preset => text.includes(preset.name.toLowerCase()))
    const preset = named?.id ?? PRESET_WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? (/\bclean\b/.test(text) && /\bmetal\b/.test(text) ? 'metal-clean' : undefined)
    if (preset) {
      actions.push({ type: 'preset', id: preset })
      said.push(`put ${getVocalPreset(preset).name} on the selected track`)
    }
  }

  if (/\b(export|bounce|mix ?down|render|send|open|take|put)\b|\bdownload\b/.test(text) && /\bableton\b|\bfl studio\b|\bfruity ?loops\b|\baudacity\b|\bgarage ?band\b|\breaper\b|\blogic\b|\bcubase\b|\bstudio one\b|\bbitwig\b|\bcakewalk\b|\bband ?lab\b|\bdaw\b|\bpack\b/.test(text)) {
    actions.push({ type: 'export', what: 'dawPack' })
    said.push('building your DAW export pack (mix, stems, lyrics and import README — works in Ableton, FL Studio, Audacity, GarageBand, Reaper and every other DAW)')
  } else if (/\b(export|bounce|mix ?down|render)\b|\bdownload\b/.test(text)) {
    const what = /\bstems?\b|\bacapella\b|\bseparate\b/.test(text) ? 'stems' : 'mix'
    actions.push({ type: 'export', what })
    said.push(what === 'stems' ? 'exporting the stems' : 'exporting the mix')
  }

  const off = /\b(off|no|kill|mute|without|stop|disable|lose)\b/
  if (/\b(click|metronome)\b/.test(text)) {
    const on = !off.test(text)
    actions.push({ type: 'metronome', on })
    said.push(on ? 'click is on' : 'click is off')
  }
  if (/\bcount[- ]?in\b/.test(text)) {
    const bars = off.test(text) ? 0 : Number(text.match(/\b([1-4])\b/)?.[1] ?? (/\b(two|2)\b/.test(text) ? 2 : 1))
    actions.push({ type: 'countIn', bars })
    said.push(bars ? `count-in set to ${bars} bar${bars > 1 ? 's' : ''}` : 'count-in is off')
  }
  if (/\b(loop|cycle)\b/.test(text)) {
    const on = !off.test(text)
    actions.push({ type: 'loop', on })
    said.push(on ? 'loop recording is on, each pass becomes a take' : 'loop is off')
  }

  const tempo = findTempo(text)
  if (tempo) {
    actions.push({ type: 'tempo', ...tempo })
    said.push(tempo.bpm ? `project tempo set to ${tempo.bpm} BPM` : 'nudged the project tempo')
  }

  if (/\b(import|load|bring in|upload|open)\b.*\b(beat|instrumental|track|song|suno|file|mp3|wav)\b/.test(text)) {
    actions.push({ type: 'import' })
    said.push('pick your instrumental file')
  }

  const stopRecording = /\bstop recording\b|\bthat's (it|the take)\b/.test(text)
  const startRecording = !stopRecording && /\b(start )?record(ing)?\b|\b(cut|lay down|do) (a |another )?take\b|\bpunch in\b|\blet me sing\b/.test(text)
  if (stopRecording) { actions.push({ type: 'record', on: false }); said.push('stopped recording, your take is on the track') }
  else if (startRecording) { actions.push({ type: 'record', on: true }); said.push('recording after the count-in, sing it') }
  else if (/\b(stop|pause)\b/.test(text) && !actions.some((action) => action.type === 'metronome' || action.type === 'loop')) { actions.push({ type: 'stop' }); said.push('stopped') }
  else if (/\b(play|listen|playback|hear it|let's hear)\b/.test(text)) { actions.push({ type: 'play' }); said.push('playing') }

  if (!actions.length) return undefined
  const sentence = said.join(', ')
  const tip = actions.find((action): action is Extract<StudioAction, { type: 'preset' }> => action.type === 'preset')
  return {
    text: `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.${tip ? ` ${getVocalPreset(tip.id).tip}` : ''}`,
    studioActions: actions,
    mood: actions.some((action) => action.type === 'record' && action.on) ? 'rocking' : 'ready',
  }
}
