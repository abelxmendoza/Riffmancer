import { lineFill, placeWords } from '../../studio/voiceNotes'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MACROS, macroValue, setMacro } from '../../studio/macros'
import type { SectionFx } from '../../studio/analysis/sectionFx'
import type { VocalChain } from '../../studio/presets'
import { activeTake, finishFits, projectDuration, type StudioProject, type Track } from '../../studio/project'
import { lineWindows, passesOf, playingTake, takesOfLine } from '../../studio/bestLines'
import { TakeSpot, type Spot } from './TakeSpot'
import { micAdvice, nudgeAll, nudgeLine, voiceTrack } from '../../studio/singMode'
import { HARMONY_NAMES, harmonyFor, type HarmonyKind } from '../../studio/harmony'
import { clock } from '../../studio/timing'
import { Slider } from '../beatmaker/Slider'
import { Menu } from '../ui/Menu'
import { PlayButton } from '../ui/PlayButton'
import { hrefFor } from '../../lib/route'
import type { FoundWords } from '../../studio/findWords'
import { AddWords } from './AddWords'
import { openDaws } from '../../lib/daws'
import { openMixCheck } from '../../mix/tracks'
import { FinishPanel, type Compare } from './FinishPanel'
import type { FinishAmount } from '../../studio/finish/finish'
import { keyWords } from '../../studio/songKey'
import { Dock, useCalm } from '../ui/Dock'
import { SongMap } from '../ui/SongMap'
import { KeyPanel } from './KeyPanel'
import { LineBoard, type LineBoardProps } from './LineBoard'
import { SingHighway } from './SingHighway'
import { SingSteps, type SingStep } from './SingSteps'
import { VocalTranscriptPanel } from './VocalTranscriptPanel'
import { FullLyrics } from './FullLyrics'
import { publishScreenNote } from '../../assistant/bus'
import { ChorusClonePanel } from './ChorusClonePanel'
import type { ChorusPreview, ChorusRegion, ChorusSource } from '../../studio/chorusClone'
import type { TranscriptLine } from '../../studio/vocalTranscript'
import type { KnownWords } from '../../studio/voiceNotes'
import type { WordAlignment } from '../../studio/alignWords'
import { fitWordTimes } from '../../studio/alignWords'

export interface SingLine { text: string; section: string }

interface SingStageProps extends Pick<LineBoardProps, 'onSingOn' | 'onAddLead' | 'onAddHarmony' | 'onChooseTake' | 'onBest' | 'onDropTakes' | 'onRedoLine' | 'onPlayLine' | 'onLineWords' | 'onPreviewTake' | 'onShortlist' | 'onUseShortlist' | 'onDeleteTake'> {
  /** The switch between sing mode and the full Studio. */
  switcher: ReactNode
  project: StudioProject
  lines: SingLine[]
  times: number[]
  playing: boolean
  recording: boolean
  busy?: string
  micLevel: number
  micOpen: boolean
  canUndo: boolean
  /** Redo puts back what Undo last took back. */
  canRedo?: boolean
  redoIsFix?: boolean
  onRedo?: () => void
  /** The last change was one of Fret's edits, not a recording. */
  undoIsFix?: boolean
  /** The last change was a choice of takes. */
  undoIsPick?: boolean
  /** Fret asking to show the lines, or the words of one. */
  lineAsk?: { id: number; line?: number; edit?: boolean; finish?: boolean; chorus?: boolean }
  /** The lines are on screen: score any takes that haven't been. */
  onLines: () => void
  exported: boolean
  onPolishChoruses: () => void
  canTrimChorus: (clip: import('../../studio/project').Clip, from: number, to: number) => boolean
  onCloneChorus: (preview: ChorusPreview, regions: ChorusRegion[], ids: number[], replace: boolean) => void
  onAuditionChorus: (region: ChorusRegion, source: ChorusSource) => void
  onFinish: (amount: FinishAmount) => void
  onAnalyzeSections: () => void
  onCheckSound: () => Promise<import('../../studio/analysis/sectionQuality').QualityReport>
  onSuggestSound: () => Promise<import('../../studio/analysis/autoFx').FxSuggestion>
  requestedSuggestion?: import('../../studio/analysis/autoFx').FxSuggestion
  onSuggestionSeen: () => void
  onSections: (plan: SectionFx[] | undefined) => void
  onPolish: () => void
  onSound: (changes: Partial<VocalChain>) => void
  onCompare: (which: Compare) => void
  /** Your takes as you sang them, with the sound from before any fixes. */
  onOriginal: () => void
  getPosition: () => number
  getPitch: () => number | undefined
  onTogglePlay: () => void
  /** Loop one line to practise it, or stop with undefined. Recording while it loops keeps one take per pass. */
  onPracticeLine?: (line: number | undefined) => void
  /** The line on repeat, if any. */
  practicing?: number
  onToggleRecord: () => void
  /** Records from `from`, stopping by itself at `to` when given. */
  onRecordRange: (from: number, to?: number) => void
  onRestartRecord: () => void
  onSeek: (seconds: number) => void
  onPlayFrom: (seconds: number) => void
  onWords: (words: FoundWords) => Promise<void>
  onTimes: (times: number[], estimated?: boolean, words?: KnownWords[] | null) => void
  onAlign?: (status: (message: string) => void, signal: AbortSignal) => Promise<WordAlignment | undefined>
  /** Lines the words up with your own recorded takes. */
  onAlignMine?: () => Promise<number[] | undefined>
  /** Opens Full Studio at the playhead, to split or trim the take there. */
  onFullStudio?: () => void
  onPreviewGuide: (time: number) => void
  onTranscribe: (status: (message: string) => void, signal: AbortSignal) => Promise<TranscriptLine[]>
  onApplyTranscript: (lines: TranscriptLine[]) => void
  onRestoreTranscript: () => void
  onTrack: (id: string, changes: Partial<Track>) => void
  onChain: (id: string, changes: Partial<VocalChain>) => void
  onLatency: (ms: number) => void
  onMicCheck: () => void
  onUndo: () => void
  /** Shows how to put the vocal into Suno Studio. */
  onBackToSuno: () => void
  onExport: (what: 'vocal' | 'dryVocal' | 'mix' | 'sunoPack' | 'songFile') => void
  onOtherSong: () => void
  /** Loudness along the band's recording, for the song's map. */
  shape: readonly number[]
  /** Moves the song this many semitones from the key it came in. */
  onKey: (semitones: number) => void
  onFreshCopy: () => void
}

/** Seconds of quiet before a line that are worth counting down. */
const COUNTDOWN = 4
/** Starting a little before a line gives you a breath. */
const LEAD_IN = 3

/** The song position, re-rendered about 15 times a second. */
function useSeconds(getPosition: () => number): number {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    let frame = 0
    const loop = () => {
      const now = Math.round(getPosition() * 15) / 15
      setSeconds((last) => (last === now ? last : now))
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [getPosition])
  return seconds
}

function GuideFader({ label, hint, track, onTrack }: { label: string; hint: string; track?: Track; onTrack: SingStageProps['onTrack'] }) {
  if (!track) return null
  const value = track.mute ? 0 : Math.max(1, Math.min(100, Math.round(((track.volume + 36) / 36) * 100)))
  return (
    <Slider label={label} value={value} min={0} max={100} step={1} display={value ? `${value}%` : 'Off'} hint={hint}
      onChange={(next) => onTrack(track.id, next < 1 ? { mute: true } : { mute: false, volume: Math.round((next / 100) * 36 - 36) })} />
  )
}

/** Loudness for a group of tracks: 0 is off, 100 is `top` dB. They move together. */
function LevelFader({ label, hint, tracks, top, onTrack }: { label: string; hint: string; tracks: Track[]; top: number; onTrack: SingStageProps['onTrack'] }) {
  if (!tracks.length) return null
  const bottom = -36
  const first = tracks[0]
  const value = first.mute ? 0 : Math.max(1, Math.min(100, Math.round(((first.volume - bottom) / (top - bottom)) * 100)))
  return (
    <Slider label={label} value={value} min={0} max={100} step={1} display={value ? `${value}%` : 'Off'} hint={hint}
      onChange={(next) => { for (const track of tracks) onTrack(track.id, next < 1 ? { mute: true } : { mute: false, volume: Math.round(((next / 100) * (top - bottom) + bottom) * 2) / 2 }) }} />
  )
}

/** Sing mode: the words big, one record button, and only the controls a singer needs. */
export function SingStage(props: SingStageProps) {
  const { project, lines, times, playing, recording, busy, micLevel, micOpen, canUndo, getPosition, onTimes, onSeek, onPlayFrom } = props
  const seconds = useSeconds(getPosition)
  const [panel, setPanel] = useState<'timing' | 'key' | 'sound' | 'mic' | 'lines' | 'finish' | 'transcript' | 'lyrics' | 'chorus'>()
  /** The line whose words are being changed. */
  const [editing, setEditing] = useState<number>()
  /** The part of the song whose takes are open, after clicking it. */
  const [focus, setFocus] = useState<{ from: number; to: number; name: string }>()
  /** A spot clicked on your take in the song map. */
  const [spot, setSpot] = useState<Spot>()
  const closeSpot = useCallback(() => setSpot(undefined), [])
  /** Where a redo punches in and out, shown on the song map while it records. */
  const [punch, setPunch] = useState<{ from: number; to?: number }>()
  useEffect(() => { if (!recording) setPunch(undefined) }, [recording])
  const lineAsk = props.lineAsk
  useEffect(() => {
    if (!lineAsk) return
    setPanel(lineAsk.chorus ? 'chorus' : lineAsk.finish ? 'finish' : 'lines')
    setFocus(undefined)
    if (lineAsk.edit) setEditing(lineAsk.line)
  }, [lineAsk])
  // The words have to be in sight to sing them, wherever Record was pressed.
  const stage = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!recording) return
    setEditing(undefined)
    stage.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [recording])
  const onLines = useRef(props.onLines)
  onLines.current = props.onLines
  useEffect(() => { if (panel === 'lines') onLines.current() }, [panel])
  // Comparing with the AI singer mutes you. That ends when you leave the panel or start recording.
  const compareRef = useRef<() => void>(() => undefined)
  useEffect(() => { if (panel !== 'finish' || recording) compareRef.current() }, [panel, recording])
  // Leaving the sing screen ends it too.
  useEffect(() => () => compareRef.current(), [])
  const voice = voiceTrack(project)
  /** On a harmony track the lane shows the harmony, worked out from the AI singer's melody in the song's key. */
  const laneNotes = useMemo(() => (voice?.role === 'harmony' && project.sing?.notes?.length ? harmonyFor(project.sing.notes, voice.harmony ?? 'third-above') : undefined), [voice?.role, voice?.harmony, project.sing?.notes])
  const guide = project.tracks.find((track) => track.id === project.sing?.guideId)
  const backing = project.tracks.find((track) => track.id === project.sing?.backingId)
  const band = project.tracks.filter((track) => track.kind !== 'vocal' && track.id !== guide?.id && track.id !== backing?.id)
  const duration = useMemo(() => projectDuration(project), [project])
  const notes = project.sing?.notes
  const windows = useMemo(() => lineWindows(times, notes, duration), [times, notes, duration])
  /** The line whose card is open, lit up on the map. */
  const spotLine = spot ? windows.findIndex((window) => spot.at >= window.from - 0.3 && spot.at < window.to + 0.3) : -1

  let current = -1
  while (current + 1 < times.length && times[current + 1] <= seconds + 0.02) current++
  const start = times[current] ?? 0
  const next = times[current + 1]
  const wait = next === undefined ? Infinity : next - seconds
  // A long line-to-line gap is an instrumental break: clear the old line and count the singer in.
  const resting = current < 0 || (next !== undefined && next - start > 9 && seconds - start > 6)
  const shown = resting ? current + 1 : current
  // With a melody, the line lights up word by word with the lane above it.
  const words = useMemo(() => (notes || project.sing?.words ? placeWords(lines, times, notes ?? [], duration, project.sing?.words) : []), [lines, times, notes, duration, project.sing?.words])
  const fill = resting ? 0 : lineFill(words, current, notes ?? [], seconds, next ?? duration) ?? Math.min(1, Math.max(0, (seconds - start) / Math.max(0.4, Math.min(next === undefined ? 4 : next - start, 7))))

  // Tapping: each press says "this line starts now".
  const [tapping, setTapping] = useState(false)
  const [aligning, setAligning] = useState(false)
  const [beforeAlign, setBeforeAlign] = useState<{ times: number[]; estimated: boolean; words?: KnownWords[] }>()
  const [alignNote, setAlignNote] = useState('')
  const [pendingAlignment, setPendingAlignment] = useState<{ result: WordAlignment; source: string }>()
  const alignController = useRef<AbortController | null>(null)
  useEffect(() => () => alignController.current?.abort(), [])
  const tapFrom = useRef(0)
  const tapAt = useRef(0)
  const timesRef = useRef(times)
  timesRef.current = times
  const tap = () => {
    const index = tapAt.current
    if (index >= timesRef.current.length) { setTapping(false); return }
    const now = Math.round(getPosition() * 100) / 100
    // Lines not reached yet move along so they always stay after this one.
    const late = timesRef.current[index + 1] !== undefined && timesRef.current[index + 1] <= now ? now + 0.5 - timesRef.current[index + 1] : 0
    onTimes(timesRef.current.map((time, i) => (i === index ? Math.max(now, (timesRef.current[index - 1] ?? -0.1) + 0.1) : i > index ? Math.round((time + late) * 100) / 100 : time)), index === timesRef.current.length - 1 && tapFrom.current === 0 ? false : undefined)
    tapAt.current = index + 1
    if (tapAt.current >= timesRef.current.length) setTapping(false)
  }
  const tapRef = useRef(tap)
  tapRef.current = tap
  useEffect(() => {
    if (!tapping) return
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== 'Enter') return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) tapRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [tapping])
  useEffect(() => { if (!playing) setTapping(false) }, [playing])
  const startTapping = () => {
    const from = Math.max(0, shown)
    tapAt.current = from
    tapFrom.current = from
    onPlayFrom(Math.max(0, times[from] - LEAD_IN))
    setTapping(true)
  }

  // The loudest moment of the last few seconds, for the mic check.
  const peak = useRef({ level: -Infinity, at: 0 })
  const nowMs = Date.now()
  if (micLevel >= peak.current.level || nowMs - peak.current.at > 4000) peak.current = { level: micLevel, at: nowMs }
  const advice = micAdvice(peak.current.level)
  const adviceTone = { wait: 'text-foreground/65', low: 'text-amber-400', good: 'text-primary', hot: 'text-red-400' }[advice.tone]

  // The one thing to do next. Each step ticks itself off when it really happened.
  const [micGood, setMicGood] = useState(false)
  useEffect(() => { if (micOpen && advice.tone === 'good') setMicGood(true) }, [micOpen, advice.tone])
  const [heardBack, setHeardBack] = useState(false)
  const firstTake = voice?.clips[0]
  const checked = micGood || Boolean(firstTake)
  compareRef.current = () => { if (voice?.mute && voice.clips.length) props.onCompare(voice.finish?.on ? 'finished' : 'before') }
  const step: SingStep = !checked ? 3 : !firstTake ? 4 : 5
  const coach: { text: string; action: string; go: () => void } | undefined = recording ? undefined
    : !checked ? (panel === 'mic' && micOpen
      ? { text: 'Sing a loud line. This ticks itself off when the level is right.', action: 'Skip', go: () => setMicGood(true) }
      : { text: 'First, make sure Riffmancer hears you. Put your headphones on.', action: 'Check my mic', go: () => { if (!micOpen) props.onMicCheck(); setPanel('mic') } })
    : !firstTake ? { text: 'You get a count-in, then sing. You can redo any part, so just go for it.', action: 'Record from the top', go: () => { setPanel(undefined); onSeek(0); props.onToggleRecord() } }
    : !heardBack ? { text: 'Got it. Hear yourself with the band.', action: 'Listen back', go: () => { setHeardBack(true); onPlayFrom(Math.max(0, firstTake.start - 1)) } }
    : props.exported ? { text: 'Saved to your downloads. Keep improving it, or start another song.', action: 'Start a new one', go: props.onOtherSong }
    : lines.length && !finishFits(voice!) ? { text: voice?.finish ? 'Your lines changed since you finished your vocal. Finish it again to hear them.' : 'Sounding close? Riffmancer can tidy your vocal up against the original singer.', action: voice?.finish ? 'Finish it again' : 'Finish my vocal', go: () => { setPanel('finish'); props.onFinish(voice?.finish?.amount ?? 'medium') } }
    : { text: 'To redo a part, pick it above and press Record. Happy with it?', action: 'Save the finished song', go: () => props.onExport('mix') }

  const sections = lines.flatMap((line, index) => (index === 0 || line.section !== lines[index - 1].section ? [{ name: line.section.split(/\s[–-]\s/)[0], index }] : []))
  const parts = sections.map((section, index) => ({ name: section.name, time: times[section.index], end: times[sections[index + 1]?.index] ?? duration }))
  // Fret reads this, so "this line" and "here" mean what's on the screen.
  const cardPart = spot ? parts.find((part) => spot.at >= part.time - 0.05 && spot.at < part.end - 0.05)?.name : undefined
  useEffect(() => {
    const names: Record<string, string> = { timing: 'Lyric timing', key: 'Key', sound: 'Voice sound', mic: 'Mic check', lines: 'My takes', finish: 'Finish', transcript: 'Correct the words', lyrics: 'Full lyrics', chorus: 'Clone chorus' }
    publishScreenNote({
      ...(panel && { panel: names[panel] ?? panel }),
      ...(lines[shown]?.text && { showing: lines[shown].text }),
      ...(spot && spotLine >= 0 && lines[spotLine] && { card: { line: lines[spotLine].text, at: Math.round(spot.at * 10) / 10, ...(cardPart && { part: cardPart }) } }),
    })
  }, [panel, shown, lines, spot, spotLine, cardPart])
  useEffect(() => () => publishScreenNote({}), [])
  if (parts.length && parts[0].time > 4) parts.unshift({ name: 'Intro', time: 0, end: parts[0].time })
  useCalm(playing || recording)
  const takes = voice?.clips ?? []
  const passes = passesOf(voice)
  const toggle = (id: typeof panel) => { setFocus(undefined); setPanel((open) => (open === id ? undefined : id)) }
  const SETTINGS = ['mic', 'key', 'timing', 'transcript', 'sound'] as const
  type Setting = (typeof SETTINGS)[number]
  const inSettings = (SETTINGS as readonly string[]).includes(panel ?? '')
  const lastSetting = useRef<Setting>('mic')
  const openSetting = (id: Setting) => {
    lastSetting.current = id
    if (id === 'mic' && !micOpen) props.onMicCheck()
    setFocus(undefined); setPanel(id)
  }
  /** Clicking a part of the song opens every take of its lines. */
  const openPart = (index: number) => {
    const part = parts[index]
    const first = sections.find((section) => times[section.index] === part?.time)
    if (!part || !first) return
    const next = sections[sections.indexOf(first) + 1]
    setEditing(undefined)
    setFocus({ from: first.index, to: next?.index ?? lines.length, name: part.name })
    setPanel('lines')
  }
  const openLine = (index: number) => {
    setEditing(undefined)
    setFocus({ from: index, to: index + 1, name: `“${lines[index].text}”` })
    setPanel('lines')
  }
  const tabClass = (on: boolean) => `rounded-full px-4 py-2 text-sm font-bold transition-colors ${on ? 'bg-foreground text-background' : 'text-foreground/70 hover:bg-foreground/10 hover:text-foreground'}`
  const small = 'rounded-full border border-foreground/20 px-4 py-2 text-sm font-bold text-foreground/80 hover:border-foreground/50 hover:text-foreground disabled:opacity-40'

  /** Lines the words up with the AI singer's voice, or with your own takes. */
  const alignNow = (mine = false) => {
    if (alignController.current || (mine ? !props.onAlignMine : !props.onAlign)) return
    const controller = new AbortController()
    alignController.current = controller
    setAligning(true); setAlignNote(''); setPendingAlignment(undefined)
    const previous = { times: [...times], estimated: Boolean(project.sing?.timesEstimated), words: project.sing?.words }
    const run = mine
      ? props.onAlignMine!().then(result => result ? { times: result, words: null } : undefined)
      : props.onAlign!(setAlignNote, controller.signal)
    void run.then(result => {
      if (controller.signal.aborted) return
      if (!result || result.times.length !== lines.length) { setAlignNote('Could not align these lines. Try Tap along.'); return }
      if ('diagnostics' in result) {
        setPendingAlignment({ result, source: lines.map(line => line.text).join('\n') })
        setAlignNote('Review the suggested timing before applying it.')
        return
      }
      setBeforeAlign(previous); onTimes(result.times, true, result.words)
      setAlignNote('Lined up with your singing. Play it back to check.')
    }).catch(reason => setAlignNote(controller.signal.aborted ? 'Alignment cancelled.' : reason instanceof Error ? reason.message : 'Alignment failed. Try Tap along.'))
      .finally(() => { if (alignController.current === controller) { alignController.current = null; setAligning(false) } })
  }
  const settingNames: Record<Setting, string> = { mic: 'Mic', key: project.sing?.key ? `Key: ${keyWords(project.sing.key)}` : 'Key', timing: 'Lyric timing', transcript: 'Correct the words', sound: 'Voice sound' }
  const open = panel && !(recording && panel === 'key') && (
        <>
          <div className="sticky top-0 z-10 -mt-2 flex flex-wrap items-center gap-2 bg-surface pb-2 pt-2">
            {inSettings ? (
              <div role="tablist" aria-label="Settings" className="flex flex-wrap gap-1">
                {SETTINGS.filter((id) => (id !== 'key' || project.sing) && (id !== 'transcript' || guide)).map((id) => (
                  <button key={id} type="button" role="tab" aria-selected={panel === id} disabled={(id === 'key' || id === 'transcript') && recording} onClick={() => openSetting(id)}
                    className={`rounded-full px-3 py-1.5 text-sm font-bold disabled:opacity-40 ${panel === id ? 'bg-foreground/15 text-foreground' : 'text-foreground/60 hover:text-foreground'}`}>{settingNames[id]}</button>
                ))}
              </div>
            ) : null}
            <button type="button" onClick={() => setPanel(undefined)} aria-label="Hide this panel" className="ml-auto rounded-full px-3 py-1.5 text-sm font-bold text-foreground/60 hover:bg-foreground/10 hover:text-foreground">Hide ▾</button>
          </div>
          {panel === 'mic' && (
          <div className="grid gap-5 pt-4 sm:grid-cols-2">
            <div>
              <div className="h-4 overflow-hidden rounded-full bg-foreground/10" role="meter" aria-label="Mic level" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(-60, micLevel))}>
                <div className={`h-full transition-[width] duration-75 ${advice.tone === 'hot' ? 'bg-red-500' : advice.tone === 'low' ? 'bg-amber-400' : 'bg-primary'}`} style={{ width: `${Math.max(0, Math.min(100, ((micLevel + 60) / 60) * 100))}%` }} />
              </div>
              <p role="status" className={`mt-2 text-sm font-semibold ${micOpen ? adviceTone : 'text-foreground/65'}`}>{micOpen ? advice.text : 'Allow the microphone when your browser asks'}</p>
              <p className="mt-2 text-sm leading-6 text-foreground/60">Wear wired headphones, or the band leaks into your recording.</p>
            </div>
            <Slider label="My voice lands late by" value={project.latencyMs} min={0} max={400} step={5} display={`${project.latencyMs} ms`} onChange={props.onLatency} hint="Raise it if your takes sound behind the band. Applies to new takes." />
          </div>
        )}
          {panel === 'transcript' && <VocalTranscriptPanel existingWords={project.lyrics?.text ?? ''} duration={duration} disabled={recording || Boolean(busy)} canRestore={Boolean(project.sing?.lyricBackup)} onTranscribe={props.onTranscribe} onApply={props.onApplyTranscript} onRestore={props.onRestoreTranscript} onPlayFrom={props.onPreviewGuide} />}
          {panel === 'key' && !recording && <KeyPanel project={project} busy={Boolean(busy)} onKey={props.onKey} onFreshCopy={props.onFreshCopy} />}
          {panel === 'timing' && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-4">
            {tapping ? (
              <>
                <button type="button" onClick={tap} className="btn-primary px-6 py-4">“{lines[Math.min(tapAt.current, lines.length - 1)]?.text}” starts now</button>
                <button type="button" onClick={() => setTapping(false)} className={small}>Done</button>
                <span className="text-sm text-foreground/60">Press Space as each line begins.</span>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2"><span className="text-sm text-foreground/70">This line</span>
                  <button type="button" className={small} disabled={shown < 0 || !lines[shown]} onClick={() => onTimes(nudgeLine(times, shown, -0.2))}>Earlier</button>
                  <button type="button" className={small} disabled={shown < 0 || !lines[shown]} onClick={() => onTimes(nudgeLine(times, shown, 0.2))}>Later</button></div>
                <div className="flex items-center gap-2"><span className="text-sm text-foreground/70">Every line</span>
                  <button type="button" className={small} onClick={() => onTimes(nudgeAll(times, -0.2))}>Earlier</button>
                  <button type="button" className={small} onClick={() => onTimes(nudgeAll(times, 0.2))}>Later</button></div>
                {project.sing?.timesEstimated && <span className="text-sm text-foreground/65">These times are estimated.</span>}
                {props.onAlign && guide && <button type="button" className="btn-outline" disabled={recording || Boolean(busy) || aligning || !lines.length} onClick={() => alignNow()}>{aligning ? 'Lining up…' : 'Align words with the AI singer'}</button>}
                {aligning && <button type="button" className={small} onClick={() => alignController.current?.abort()}>Cancel alignment</button>}
                {props.onAlign && guide && !aligning && <p className="text-sm text-foreground/65">Word alignment runs on this device. The first use downloads an English speech model. Review the result during playback.</p>}
                {props.onAlignMine && takes.length > 0 && <button type="button" className="btn-outline" disabled={recording || Boolean(busy) || aligning || !lines.length} onClick={() => alignNow(true)}>{aligning ? 'Lining up…' : 'Line up with my singing'}</button>}
                {beforeAlign && <button type="button" className={small} disabled={recording || Boolean(busy)} onClick={() => {
                  onTimes(beforeAlign.times, beforeAlign.estimated, beforeAlign.words ?? null); setBeforeAlign(undefined); setAlignNote('Previous timing restored.')
                }}>Undo alignment</button>}
                {alignNote && <span role="status" className="text-sm text-foreground/65">{alignNote}</span>}
                {pendingAlignment && <div className="w-full space-y-3 rounded-xl border border-foreground/20 p-3">
                  <h3 className="font-bold">Review word alignment</h3>
                  <p className="text-sm text-foreground/70">
                    Matched {pendingAlignment.result.diagnostics.matchedWords}/{pendingAlignment.result.diagnostics.totalWords} words.
                    {' '}{pendingAlignment.result.diagnostics.refinedWords} acoustic nudges, mean {pendingAlignment.result.diagnostics.meanShiftMs} ms.
                    {' '}{pendingAlignment.result.warning ?? 'Listen to flagged lines and adjust their start times.'}
                  </p>
                  <div className="max-h-72 space-y-1 overflow-y-auto">
                    {pendingAlignment.result.times.map((at, index) => <div key={index} className="flex flex-wrap items-center gap-2 text-sm">
                      <button type="button" className={small} disabled={recording || Boolean(busy)} onClick={() => props.onPreviewGuide(at)}>▶</button>
                      <span className="min-w-0 flex-1">{lines[index]?.text}</span>
                      {pendingAlignment.result.uncertainLines.includes(index) && <span className="text-amber-400">Check</span>}
                      <label className="text-xs">Start
                        <input type="number" aria-label={`Start for line ${index + 1}`} min={0} max={duration} step={0.01} value={Number.isFinite(at) ? at : ''} onChange={event => {
                          const value = event.target.valueAsNumber
                          setPendingAlignment(current => current && ({ ...current, result: { ...current.result, times: current.result.times.map((time, i) => i === index ? value : time) } }))
                        }} className="ml-1 w-20 rounded border border-foreground/20 bg-background px-2 py-1" />
                      </label>
                    </div>)}
                  </div>
                  <button type="button" className="btn-primary" disabled={recording || Boolean(busy) ||
                    pendingAlignment.source !== lines.map(line => line.text).join('\n') ||
                    pendingAlignment.result.times.some((at, i, all) => !Number.isFinite(at) || at < 0 || at >= duration || (i > 0 && at <= all[i - 1]))}
                    onClick={() => {
                      setBeforeAlign({ times: [...times], estimated: Boolean(project.sing?.timesEstimated), words: project.sing?.words })
                      onTimes(pendingAlignment.result.times, true, fitWordTimes(pendingAlignment.result.times, pendingAlignment.result.words, duration))
                      setPendingAlignment(undefined); setAlignNote('Suggested timing applied. Undo is available here.')
                    }}>Apply reviewed timing</button>
                  <button type="button" className={small} onClick={() => { setPendingAlignment(undefined); setAlignNote('Previous timing kept.') }}>Discard</button>
                </div>}
                <button type="button" onClick={startTapping} disabled={!lines.length || recording} className="btn-outline">Tap along from here</button>
              </>
            )}
          </div>
        )}
          {panel === 'sound' && voice?.chain && (
          <div className="grid gap-5 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            {MACROS.map((macro) => <Slider key={macro.id} label={macro.label} value={macroValue(voice.chain!, macro.id)} min={0} max={1} display={`${Math.round(macroValue(voice.chain!, macro.id) * 100)}%`} hint={`${macro.low} to ${macro.high.toLowerCase()}`} onChange={(value) => props.onChain(voice.id, setMacro(voice.chain!, macro.id, value))} />)}
            <GuideFader label="AI backing vocals" hint="Keep the harmonies under your voice, or turn them off" track={backing} onTrack={props.onTrack} />
          </div>
        )}
          {panel === 'chorus' && <ChorusClonePanel project={project} voice={voice} times={times} duration={duration} locked={recording || Boolean(busy)} onSeek={onSeek} canTrim={props.canTrimChorus} onPolish={props.onPolishChoruses} onAudition={props.onAuditionChorus} onApply={props.onCloneChorus} />}
          {panel === 'lyrics' && <FullLyrics text={project.lyrics?.text?.trim() ? project.lyrics.text : lines.map(line => line.text).join('\n')} />}
          {panel === 'finish' && voice && <FinishPanel voice={voice} busy={busy} recording={recording} hasGuide={Boolean(guide)} onFinish={props.onFinish} onPolish={props.onPolish} onAnalyzeSections={props.onAnalyzeSections} onCheckSound={props.onCheckSound} onSuggestSound={props.onSuggestSound} requestedSuggestion={props.requestedSuggestion} onSuggestionSeen={props.onSuggestionSeen} onSeek={onSeek} onSections={props.onSections} onSound={props.onSound} onCompare={props.onCompare} onOriginal={props.onOriginal} />}
          {panel === 'lines' && lines.length > 0 && (
        <LineBoard project={project} lines={lines} times={times} duration={duration} current={focus?.from ?? shown} ask={lineAsk?.id} busy={Boolean(busy) || recording} editing={editing} onEdit={setEditing}
          only={focus} onShowAll={() => setFocus(undefined)}
          onSingOn={props.onSingOn} onAddLead={props.onAddLead} onAddHarmony={props.onAddHarmony} onChooseTake={props.onChooseTake} onPreviewTake={props.onPreviewTake} onShortlist={props.onShortlist} onDeleteTake={props.onDeleteTake} onUseShortlist={props.onUseShortlist} onBest={props.onBest} onDropTakes={props.onDropTakes} onRedoLine={props.onRedoLine} onPlayLine={props.onPlayLine} onLineWords={props.onLineWords} />
      )}
        </>
  )

  return (
    <section aria-label="Sing" className="flex min-h-[calc(100dvh-var(--nav-h,6rem)-var(--dock-h,12rem)-3rem)] flex-col">
      <div className="steps-aside flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
          {props.switcher}
          <h1 className="min-w-0 truncate font-display text-xl font-black uppercase text-foreground sm:text-2xl">{project.name}</h1>
        </div>
        <div className="flex items-center gap-3">
          <a href={hrefFor('learn')} className={`${small} ${recording ? 'pointer-events-none opacity-40' : ''}`}>Learn it</a>
          <button type="button" onClick={props.onOtherSong} disabled={recording} className={small}>My songs</button>
          <Menu label="Export" items={[
            { label: 'Finished song', hint: 'The band and your voice, without the AI singer', onClick: () => props.onExport('mix'), disabled: Boolean(busy) },
            { label: 'My vocal', hint: project.sing?.key ? 'For a DAW. It’s in your new key, so it won’t fit the song on Suno' : 'For Suno Studio or a DAW, as long as the song so it stays in time', onClick: () => props.onExport('vocal'), disabled: Boolean(busy) || !takes.length },
            { label: 'My vocal, no effects', hint: 'For mixing somewhere else', onClick: () => props.onExport('dryVocal'), disabled: Boolean(busy) || !takes.length },
            { label: 'Vocal and Suno’s stems', hint: project.sing?.key ? 'One zip, all in your new key, for a DAW or a backup' : 'One zip, lined up, for a DAW or a backup', onClick: () => props.onExport('sunoPack'), disabled: Boolean(busy) || !takes.length },
            { label: 'Song file', hint: 'The whole song with your takes, to back up or open on another computer', onClick: () => props.onExport('songFile'), disabled: Boolean(busy) || recording },
            { label: 'Check my mix', hint: 'Finds what to fix, and writes the message for Suno Studio', onClick: openMixCheck, disabled: Boolean(busy) || recording },
            ...(project.sing?.sample || project.sing?.key ? [] : [{ label: 'Put it in Suno Studio', hint: 'Five steps to swap the AI singer for you', onClick: props.onBackToSuno }]),
            { label: 'Open it in a DAW', hint: 'Free and paid ones, and how to bring your files in', onClick: openDaws },
          ]} />
        </div>
      </div>

      {!playing && !recording && <div className="steps-aside mt-4"><SingSteps now={step} done={(index) => index < step || (index === 5 && props.exported)} /></div>}
      {coach && (
        <div role="status" className="steps-aside mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-primary/10 px-5 py-2">
          <p className="text-base text-foreground">{coach.text}</p>
          <button type="button" onClick={coach.go} disabled={Boolean(busy)} className="btn-primary disabled:opacity-40">{coach.action}</button>
        </div>
      )}

      {/* The melody and the words */}
      <div ref={stage} className={`relative mt-3 grid grow scroll-mb-56 scroll-mt-24 content-center overflow-hidden rounded-3xl px-5 py-5 text-center transition-colors duration-500 sm:px-10 ${recording ? 'bg-red-500/10 ring-2 ring-red-500/60' : 'bg-foreground/[0.04]'}`}>
        {lines.length ? (
          <>
            {notes && voice?.role === 'harmony' && (
              <div role="group" aria-label="Harmony to sing" className="mb-1 flex flex-wrap items-center justify-center gap-2 text-sm">
                <span className="font-bold text-foreground/55">Harmony:</span>
                {(Object.keys(HARMONY_NAMES) as HarmonyKind[]).map((kind) => (
                  <button key={kind} type="button" aria-pressed={(voice.harmony ?? 'third-above') === kind} onClick={() => props.onTrack(voice.id, { harmony: kind })}
                    className={`rounded-full border px-3 py-1 font-bold ${(voice.harmony ?? 'third-above') === kind ? 'border-primary bg-primary/15 text-foreground' : 'border-foreground/20 text-foreground/70 hover:border-foreground/50'}`}>{HARMONY_NAMES[kind]}</button>
                ))}
              </div>
            )}
            {notes && <SingHighway words={words} notes={laneNotes ?? notes} playing={playing} micOpen={micOpen} latencyMs={project.latencyMs} getPosition={getPosition} getPitch={props.getPitch} />}
            {!notes && <p className="min-h-7 text-lg text-foreground/30 sm:text-xl">{shown > 0 ? lines[shown - 1].text : ''}</p>}
            <p data-testid="sing-line" className={`relative mx-auto my-4 max-w-5xl text-balance font-black leading-[1.12] text-4xl sm:text-6xl`}>
              <span className={resting ? 'text-foreground/45' : 'text-foreground/35'}>{lines[shown]?.text ?? ''}</span>
              <span aria-hidden className="absolute inset-0 text-primary" style={{ clipPath: `inset(-10% ${100 - fill * 100}% -10% 0)` }}>{lines[shown]?.text ?? ''}</span>
            </p>
            <p className="min-h-8 text-xl font-semibold text-foreground/60 sm:text-2xl">{lines[shown + 1]?.text ?? ''}</p>
            <p className="mt-3 h-6 font-mono text-sm text-foreground/65" role="timer" aria-live="off">
              {resting && Number.isFinite(wait) ? (wait <= COUNTDOWN ? `Sing in ${Math.max(1, Math.ceil(wait))}` : `Next line in ${Math.ceil(wait)} s`) : ''}
            </p>
          </>
        ) : <AddWords onWords={props.onWords} />}
        {lines[shown] && !recording && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {takes.length > 0 && <button type="button" onClick={() => props.onRedoLine(shown)} disabled={Boolean(busy)} className={small}>Sing this line again</button>}
            {takes.length > 0 && <button type="button" onClick={() => openLine(shown)} className={small}>Takes of this line</button>}
            {props.onPracticeLine && <button type="button" data-testid="practice-line" aria-pressed={props.practicing === shown} onClick={() => props.onPracticeLine!(props.practicing === shown ? undefined : shown)} disabled={Boolean(busy)} className={small}>{props.practicing === shown ? 'Stop repeating' : 'Practice this line on repeat'}</button>}
            <button type="button" onClick={() => { if (playing) props.onTogglePlay(); setFocus(undefined); setPanel('lines'); setEditing(shown) }} className={small}>Change the words</button>
            {props.onAlign && guide && <button type="button" onClick={() => setPanel('timing')} disabled={Boolean(busy) || aligning} className={small}>Fix lyric timing</button>}
            {project.sing?.timesEstimated && !guide && props.onAlignMine && takes.length > 0 && <button type="button" onClick={() => { setPanel('timing'); alignNow(true) }} disabled={Boolean(busy) || aligning} className={small}>{aligning ? 'Lining up…' : 'Words out of step? Line them up with your singing'}</button>}
          </div>
        )}
      </div>

      {spot && !recording && (() => {
        const index = parts.findIndex((part) => spot.at >= part.time - 0.05 && spot.at < part.end - 0.05)
        return (
          <TakeSpot spot={spot} voice={voice} lines={lines} windows={windows} busy={Boolean(busy)} onClose={closeSpot}
            part={index >= 0 ? { name: parts[index].name, time: parts[index].time, end: parts[index].end, index } : undefined}
            onRecord={(from, to) => { setPanel(undefined); setPunch({ from, to }); props.onRecordRange(from, to) }}
            onRedoLine={(line) => props.onRedoLine(line)} onPlayLine={props.onPlayLine} onPreviewTake={props.onPreviewTake} onChooseTake={props.onChooseTake} onAllTakes={openPart} />
        )
      })()}
      {/* Transport */}
      <Dock label="Song controls" sheet={open}>
        <SongMap seconds={seconds} duration={duration} sections={parts} shape={props.shape} disabled={recording} onSection={lines.length ? openPart : undefined} onSeek={(time) => onSeek(parts.some((part) => part.time === time) ? Math.max(0, time - LEAD_IN) : time)}>
          {/* One quiet bar per line you've sung. Which take plays shows in the line's card, not here. */}
          {duration > 0 && voice && windows.map((window, line) => {
            const own = takesOfLine(passes, line, window)
            const playingId = own.length ? playingTake(voice.clips, window) : undefined
            const number = own.findIndex((take) => take.pass.take.id === playingId)
            if (number < 0) return null
            const picked = spotLine === line
            return (
              <button key={line} type="button" disabled={recording} data-testid="sung-line" aria-label={`Play “${lines[line]?.text ?? ''}” (take ${number + 1} of ${own.length}), and redo it or pick another take`}
                title={`“${lines[line]?.text ?? ''}”: click to hear it`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  const rect = (event.currentTarget.parentElement as HTMLElement).getBoundingClientRect()
                  const x = event.clientX || event.currentTarget.getBoundingClientRect().left + 8
                  setSpot({ at: Math.max(window.from, Math.min(window.to, ((x - rect.left) / rect.width) * duration)), x, y: rect.top })
                  if (!busy) props.onPlayLine(line)
                }}
                className={`absolute z-10 cursor-pointer rounded-full transition-[height,top,background-color] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default ${picked ? '-top-2 h-3 bg-foreground' : '-top-1.5 h-2 bg-primary/70 hover:-top-2 hover:h-3 hover:bg-primary'}`}
                style={{ left: `${(window.from / duration) * 100}%`, width: `max(4px, calc(${Math.max(0.3, ((window.to - window.from) / duration) * 100)}% - 2px))` }} />
            )
          })}
          {punch && duration > 0 && (
            <span aria-hidden className="pointer-events-none absolute -inset-y-1 z-20 rounded-md border-2 border-red-500 bg-red-500/20" style={{ left: `${(punch.from / duration) * 100}%`, width: `${(((punch.to ?? duration) - punch.from) / duration) * 100}%` }} />
          )}
          {spot && duration > 0 && <span aria-hidden className="pointer-events-none absolute -inset-y-2 z-20 w-0.5 -translate-x-1/2 bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.9)]" style={{ left: `${(spot.at / duration) * 100}%` }} />}
        </SongMap>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 pr-14">
          <button type="button" onClick={props.onToggleRecord} disabled={Boolean(busy)} aria-label={recording ? 'Stop recording' : 'Record'} aria-pressed={recording}
            className={`flex h-12 items-center gap-3 rounded-full px-6 text-base font-black transition-colors disabled:opacity-40 ${recording ? 'bg-foreground text-background' : 'bg-red-600 text-white hover:bg-red-500'}`}>
            <span aria-hidden className={recording ? 'h-4 w-4 rounded-sm bg-red-600' : 'h-4 w-4 rounded-full bg-white'} />{recording ? 'Stop' : 'Record'}
          </button>
          {recording && <button type="button" onClick={props.onRestartRecord} disabled={Boolean(busy)} className={small}>Restart take</button>}
          <PlayButton playing={playing && !recording} onClick={props.onTogglePlay} label="Play" disabled={recording} />
          <span className="min-w-24 font-mono text-sm tabular-nums text-foreground/75">{clock(seconds)} / {clock(duration)}</span>
          <button type="button" onClick={() => onSeek(0)} disabled={recording} className={`${small} hidden sm:block`}>From the top</button>
          <div className="min-w-36 max-w-64 flex-1"><GuideFader label="AI singer" hint="Turn it up to learn the line, off to record" track={guide} onTrack={props.onTrack} /></div>
          <div className="min-w-36 max-w-64 flex-1"><LevelFader label="Band" hint="The music under you" tracks={band} top={6} onTrack={props.onTrack} /></div>
          <div className="min-w-36 max-w-64 flex-1"><LevelFader label="My voice" hint="Your takes, louder or softer" tracks={voice ? [voice] : []} top={12} onTrack={props.onTrack} /></div>
          {canUndo && !recording && <button type="button" onClick={props.onUndo} className={small}>{props.undoIsPick ? 'Undo' : props.undoIsFix ? 'Undo last fix' : 'Undo last take'}</button>}
          {props.canRedo && props.onRedo && !recording && <button type="button" onClick={props.onRedo} className={small} data-testid="redo-take">{props.redoIsFix ? 'Redo' : 'Redo last take'}</button>}
          <div className="-mx-1 flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap px-1 sm:w-auto sm:flex-wrap sm:overflow-visible">
            {takes.length > 0 && <button type="button" aria-expanded={panel === 'finish'} onClick={() => toggle('finish')} className={tabClass(panel === 'finish')}>✨ Finish</button>}
            {lines.length > 0 && <button type="button" aria-expanded={panel === 'lines'} onClick={() => toggle('lines')} className={tabClass(panel === 'lines')}>🎙️ My takes</button>}
            <button type="button" aria-expanded={panel === 'chorus'} onClick={() => toggle('chorus')} className={tabClass(panel === 'chorus')}>Clone chorus</button>
            <button type="button" aria-expanded={panel === 'lyrics'} onClick={() => toggle('lyrics')} className={tabClass(panel === 'lyrics')}>Full Lyrics</button>
            <button type="button" aria-expanded={inSettings} onClick={() => { if (inSettings) { setPanel(undefined); return } openSetting(lastSetting.current) }} className={tabClass(inSettings)}>⚙️ Settings</button>
            {props.onFullStudio && <button type="button" disabled={recording} onClick={props.onFullStudio} title="Every track and clip, opened where the song is now: split, trim or redo part of a take" className={`${tabClass(false)} disabled:opacity-40`}>🎚️ Full Studio</button>}
          </div>
        </div>

      </Dock>
    </section>
  )
}
