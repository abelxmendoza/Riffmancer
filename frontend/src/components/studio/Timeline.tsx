import { useCallback, useEffect, useRef, useState } from 'react'
import { clipKey, type ArrangementEdit, type ClipRef } from '../../studio/arrangement'
import { moveAutoPoint, removeAutoPoint, setAutoPoint, type AutoPoint } from '../../studio/automation'
import { activeTake, clipEnd, clipLength, isMainVocal, type Clip, type StudioProject, type Track } from '../../studio/project'
import { secondsPerBar, snapToBeat } from '../../studio/timing'
import { Waveform } from './Waveform'
import { ClipMenu, LaneMenu, type ClipAction } from './ClipMenu'
import { useAppTheme } from '../../theme/store'

const WIDE_HEADER = 232
const NARROW_HEADER = 150
const LANE = 76

interface TimelineProps {
  project: StudioProject
  buffers: Map<string, AudioBuffer>
  pixelsPerSecond: number
  length: number
  selectedTrackId?: string
  selectedClipId?: string
  playheadRef: React.RefObject<HTMLDivElement | null>
  songDuration: number
  onSeek: (seconds: number) => void
  onSelectTrack: (id: string) => void
  onSelectClip: (trackId: string, clipId: string) => void
  onArrangementEdit: (edit: ArrangementEdit) => boolean
  onUndoArrangement: () => void
  canUndoArrangement: boolean
  /** Drags a clip's left or right edge. */
  onTrimClip?: (trackId: string, clipId: string, edges: { start?: number; end?: number }) => void
  onTrack: (id: string, changes: Partial<Track>) => void
  onRemoveTrack: (id: string) => void
  /** Right-click (or the menu key) on a clip. */
  onClipAction?: (trackId: string, clipId: string, action: ClipAction) => void
  /** What Copy clip last copied, shown as Paste in the menus. */
  copiedClip?: string
  /** Right-click Paste on an empty spot of a track. */
  onPasteClip?: (trackId: string, at: number) => void
  /** Scrolls the lanes to this song time, once per new `key`. */
  focus?: { time: number; key: number }
}

const AUTO_LANE = 56
const AUTO_TOP = 6
const AUTO_BOTTOM = -40

/** Multitrack arrangement: sticky track headers on the left, scrolling clip lanes on the right. */
export function Timeline(props: TimelineProps) {
  const { project, pixelsPerSecond: pps, length } = props
  const HEADER = typeof window !== 'undefined' && window.innerWidth < 640 ? NARROW_HEADER : WIDE_HEADER
  const width = length * pps
  const bar = secondsPerBar(project.bpm, project.beatsPerBar)
  const bars = Math.ceil(length / bar)
  const songBars = Math.max(1, Math.ceil(props.songDuration / bar - 1e-6))
  const [mode, setMode] = useState<'clips' | 'bars'>('clips')
  const lanes = useRef<HTMLDivElement>(null)
  const focusKey = props.focus?.key
  useEffect(() => {
    const box = lanes.current
    if (!box || focusKey === undefined || !props.focus) return
    box.scrollLeft = Math.max(0, props.focus.time * pps - (box.clientWidth - HEADER) / 3)
    box.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
    // Only a new focus scrolls; zooming or playing afterwards leaves your scroll alone.
  }, [focusKey])
  const [addClips, setAddClips] = useState(false)
  // Grouped tracks (a song's band stems) start folded into one row; open a group to see and edit each one.
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set())
  const toggleGroup = (name: string) => setOpenGroups((current) => { const next = new Set(current); if (next.has(name)) next.delete(name); else next.add(name); return next })
  const rangeArmed = useRef(false)
  const [clips, setClips] = useState<ClipRef[]>([])
  const [range, setRange] = useState({ from: 0, to: 1 })
  const [target, setTarget] = useState('1')
  const [dragDelta, setDragDelta] = useState(0)
  const drag = useRef<{ x: number; refs: ClipRef[]; anchor: number; delta: number }>(undefined)
  const rulerDrag = useRef<{ anchor: number; x: number; range: { from: number; to: number }; moving: boolean; target: number } | undefined>(undefined)
  const [barPreview, setBarPreview] = useState<{ from: number; to: number }>()
  const selectedKeys = new Set(clips.map(clipKey))
  const clipStarts = props.project.tracks.flatMap((track) => track.clips.filter((clip) => selectedKeys.has(clipKey({ trackId: track.id, clipId: clip.id }))).map((clip) => clip.start))
  const first = clipStarts.length ? Math.min(...clipStarts) : 0
  const selected = mode === 'bars' || clips.length > 0
  const clear = () => { rangeArmed.current = false; setAddClips(false); setClips([]); setRange({ from: 0, to: 1 }); setDragDelta(0); drag.current = undefined }
  const changeMode = (next: 'clips' | 'bars') => { clear(); setMode(next); setTarget('1') }
  const beginClip = (event: React.PointerEvent<HTMLDivElement>, ref: ClipRef, clip: Clip) => {
    if (mode === 'bars') {
      const rect = event.currentTarget.getBoundingClientRect()
      const at = Math.max(0, Math.min(songBars - 1, Math.floor((clip.start + (event.clientX - rect.left) / pps) / bar)))
      setRange({ from: at, to: at + 1 }); return false
    }
    const key = clipKey(ref), additive = addClips || event.shiftKey || event.metaKey || event.ctrlKey
    let refs = clips
    if (additive) {
      refs = selectedKeys.has(key) ? clips.filter((item) => clipKey(item) !== key) : [...clips, ref]
      setClips(refs)
      if (!refs.some((item) => clipKey(item) === key)) return false
    } else if (!selectedKeys.has(key)) { refs = [ref]; setClips(refs) }
    const keys = new Set(refs.map(clipKey))
    const starts = props.project.tracks.flatMap((track) => track.clips.filter((item) => keys.has(clipKey({ trackId: track.id, clipId: item.id }))).map((item) => item.start))
    const anchor = starts.length ? Math.min(...starts) : clip.start
    drag.current = { x: event.clientX, refs, anchor, delta: 0 }
    props.onSelectClip(ref.trackId, ref.clipId)
    return true
  }
  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || Math.abs(event.clientX - current.x) < 4 && current.delta === 0) return
    const raw = current.anchor + (event.clientX - current.x) / pps
    current.delta = Math.max(-current.anchor, snapToBeat(raw, props.project.bpm, !event.altKey) - current.anchor)
    setDragDelta(current.delta)
  }
  const endDrag = (cancel = false) => {
    const current = drag.current
    drag.current = undefined; setDragDelta(0)
    if (current && !cancel && Math.abs(current.delta) > 0.001) props.onArrangementEdit({ type: 'moveClips', clips: current.refs, delta: current.delta })
  }
  const barAt = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(songBars - 1, Math.floor((event.clientX - rect.left) / (bar * pps))))
  }
  const moveSelection = () => {
    const destination = Number(target) - 1
    if (!Number.isInteger(destination) || destination < 0) return
    if (mode === 'bars') {
      if (props.onArrangementEdit({ type: 'moveBars', ...range, target: destination })) setRange({ from: destination, to: destination + range.to - range.from })
    } else props.onArrangementEdit({ type: 'moveClips', clips, delta: destination * bar - first })
  }
  const deleteSelection = () => {
    const ok = props.onArrangementEdit(mode === 'bars' ? { type: 'deleteBars', ...range } : { type: 'deleteClips', clips })
    if (ok) { if (mode === 'bars') setMode('clips'); clear() }
  }
  const keyClip = (event: React.KeyboardEvent<HTMLDivElement>, ref: ClipRef) => {
    if (mode === 'bars') return
    const key = clipKey(ref)
    const refs = selectedKeys.has(key) ? clips : [ref]
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      setMode('clips')
      setClips(event.shiftKey || event.metaKey || event.ctrlKey ? (selectedKeys.has(key) ? clips.filter((item) => clipKey(item) !== key) : [...clips, ref]) : [ref])
      props.onSelectClip(ref.trackId, ref.clipId)
    } else if ((event.key === 'm' || event.key === 'M') && props.onClipAction && !event.metaKey && !event.ctrlKey) {
      event.preventDefault()
      const muted = props.project.tracks.find((track) => track.id === ref.trackId)?.clips.find((clip) => clip.id === ref.clipId)?.muted
      for (const item of refs) props.onClipAction(item.trackId, item.clipId, { type: muted ? 'unmute' : 'mute' })
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      if (props.onArrangementEdit({ type: 'deleteClips', clips: refs })) clear()
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const delta = (event.key === 'ArrowLeft' ? -1 : 1) * 60 / props.project.bpm
      props.onArrangementEdit({ type: 'moveClips', clips: refs, delta })
    }
  }
  const [menu, setMenu] = useState<{ ref: ClipRef; at: number; x: number; y: number }>()
  const openMenu = (ref: ClipRef, at: number, x: number, y: number) => {
    if (!props.onClipAction) return
    endDrag(true)
    props.onSelectClip(ref.trackId, ref.clipId)
    setMenu({ ref, at, x, y })
  }
  const menuTrack = menu && props.project.tracks.find((track) => track.id === menu.ref.trackId)
  const menuClip = menuTrack?.clips.find((clip) => clip.id === menu?.ref.clipId)
  const closeMenu = useCallback(() => setMenu(undefined), [])
  const [laneMenu, setLaneMenu] = useState<{ trackId: string; at: number; x: number; y: number }>()
  const openLaneMenu = (trackId: string, at: number, x: number, y: number) => { if (!props.onPasteClip) return; endDrag(true); setMenu(undefined); setLaneMenu({ trackId, at, x, y }) }
  const closeLaneMenu = useCallback(() => setLaneMenu(undefined), [])
  const laneTrack = laneMenu && props.project.tracks.find((track) => track.id === laneMenu.trackId)
  const [openLanes, setOpenLanes] = useState<Set<string>>(() => new Set())
  const toggleLane = (id: string) => setOpenLanes((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next })
  const barStep = bar * pps < 28 ? 4 : bar * pps < 56 ? 2 : 1

  const seekFromEvent = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    props.onSeek(Math.max(0, (event.clientX - rect.left) / pps))
  }

  return (
    <section aria-label="Arrangement editor" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-foreground/15 bg-surface p-3">
        <span className="text-xs font-black uppercase tracking-wider text-foreground/60">Select</span>
        {(['clips', 'bars'] as const).map((item) => <button key={item} type="button" aria-pressed={mode === item} onClick={() => changeMode(item)} className={mode === item ? 'btn-primary btn-sm' : 'btn-outline btn-sm'}>{item === 'clips' ? 'Clips / takes' : 'Whole bars'}</button>)}
        {mode === 'clips' && <button type="button" aria-pressed={addClips} onClick={() => setAddClips(!addClips)} className={addClips ? 'btn-primary btn-sm' : 'btn-outline btn-sm'}>Add clips</button>}
        {mode === 'bars' && <>
          <label className="text-xs">From bar <input aria-label="First selected bar" type="number" min={1} max={songBars} value={range.from + 1} onChange={(event) => { const from = Math.max(0, Math.min(songBars - 1, Number(event.target.value) - 1)); setRange({ from, to: Math.max(from + 1, range.to) }) }} className="w-16 rounded bg-background px-1 py-1" /></label>
          <label className="text-xs">Through <input aria-label="Last selected bar" type="number" min={range.from + 1} max={songBars} value={range.to} onChange={(event) => setRange({ ...range, to: Math.max(range.from + 1, Math.min(songBars, Number(event.target.value))) })} className="w-16 rounded bg-background px-1 py-1" /></label>
        </>}
        {selected && <>
          <span role="status" className="text-xs font-bold text-primary">{mode === 'bars' ? `Bars ${range.from + 1}–${range.to}` : `${clips.length} clip${clips.length === 1 ? '' : 's'} selected`}</span>
          <label className="text-xs">To bar <input aria-label="Destination bar" type="number" min={1} value={target} onChange={(event) => setTarget(event.target.value)} className="w-16 rounded bg-background px-1 py-1" /></label>
          <button type="button" onClick={moveSelection} className="btn-outline btn-sm">Move selection</button>
          <button type="button" onClick={deleteSelection} className="rounded-full border border-red-400/50 px-3 py-1.5 text-xs font-bold text-red-300">Delete selection</button>
          <button type="button" onClick={() => { if (mode === 'bars') setMode('clips'); clear() }} className="btn-outline btn-sm">Clear</button>
        </>}
        <button type="button" onClick={props.onUndoArrangement} disabled={!props.canUndoArrangement} className="btn-outline btn-sm">Undo arrangement</button>
      </div>
      <p className="text-xs text-foreground/60">{mode === 'bars' ? 'Drag across the ruler to select bars on every track. Drag the selected range to reorder it, or use Move selection. Delete leaves a gap. Lyrics stay at their current times.' : 'Click clips, then use Add clips or Shift, Command or Ctrl-click to add or remove. Drag any selected clip to move the group. Alt-drag moves freely. Right-click a clip for its takes, split and fades.'}</p>
    <div ref={lanes} className="overflow-x-auto rounded-3xl border border-foreground/10 bg-surface" role="region" aria-label="Timeline">
      <div className="relative" style={{ width: HEADER + width, minWidth: '100%' }}>
        {/* Ruler */}
        <div className="flex h-8 border-b border-foreground/10">
          <div className="sticky left-0 z-20 flex shrink-0 items-center border-r border-foreground/10 bg-surface px-3 text-[10px] font-black uppercase tracking-[0.2em] text-foreground/40" style={{ width: HEADER }}>Bars</div>
          <div className="relative cursor-pointer touch-none" style={{ width }} aria-label={mode === 'bars' ? 'Select bars' : 'Seek'}
            onPointerDown={(event) => {
              if (mode === 'clips') { seekFromEvent(event); return }
              const at = barAt(event), anchor = event.shiftKey ? range.from : at
              const moving = rangeArmed.current && !event.shiftKey && at >= range.from && at < range.to
              rulerDrag.current = { anchor, x: event.clientX, range, moving, target: range.from }
              if (!moving) setRange({ from: Math.min(anchor, at), to: Math.max(anchor, at) + 1 })
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={(event) => {
              const drag = rulerDrag.current
              if (!drag) return
              const at = barAt(event)
              if (drag.moving) {
                if (Math.abs(event.clientX - drag.x) < 4) return
                const size = drag.range.to - drag.range.from
                drag.target = Math.max(0, Math.min(songBars - size, drag.range.from + at - drag.anchor))
                setBarPreview({ from: drag.target, to: drag.target + size })
              } else setRange({ from: Math.min(drag.anchor, at), to: Math.max(drag.anchor, at) + 1 })
            }}
            onPointerUp={(event) => {
              const drag = rulerDrag.current
              if (drag?.moving) {
                if (Math.abs(event.clientX - drag.x) < 4) { const at = barAt(event); setRange({ from: at, to: at + 1 }) }
                else if (props.onArrangementEdit({ type: 'moveBars', ...drag.range, target: drag.target })) setRange({ from: drag.target, to: drag.target + drag.range.to - drag.range.from })
              }
              rangeArmed.current = true
              rulerDrag.current = undefined; setBarPreview(undefined)
            }} onPointerCancel={() => { rulerDrag.current = undefined; setBarPreview(undefined) }}>
            {project.loop.on && <div className="absolute inset-y-0 bg-primary/15 border-x border-primary/60" style={{ left: project.loop.start * pps, width: Math.max(2, (project.loop.end - project.loop.start) * pps) }} />}
            {Array.from({ length: bars }, (_, index) => index).filter((index) => index % barStep === 0).map((index) => (
              <span key={index} className="absolute top-0 h-full border-l border-foreground/15 pl-1 pt-1.5 font-mono text-[10px] text-foreground/45" style={{ left: index * bar * pps }}>{index + 1}</span>
            ))}
          </div>
        </div>
        {props.project.tracks.map((track, index, all) => {
          const group = track.group
          const members = group ? all.filter((other) => other.group === group) : []
          const first = group && members.length > 1 && all.findIndex((other) => other.group === group) === index
          const hidden = group && members.length > 1 && !openGroups.has(group)
          return (
            <div key={track.id}>
              {first && <GroupRow {...props} name={group} members={members} open={openGroups.has(group)} onToggle={() => toggleGroup(group)} width={width} bar={bar} header={HEADER} />}
              {!hidden && <>
                <TrackRow {...props} interaction={{ selectedKeys, dragDelta, beginClip, moveDrag, endDrag, keyClip, openMenu, openLaneMenu }} track={track} width={width} bar={bar} header={HEADER} laneOpen={openLanes.has(track.id)} onToggleLane={() => toggleLane(track.id)} inGroup={Boolean(group && members.length > 1)} />
                {openLanes.has(track.id) && <AutoLane {...props} track={track} width={width} bar={bar} header={HEADER} />}
              </>}
            </div>
          )
        })}
        {props.project.tracks.length === 0 && <p className="p-6 text-sm text-foreground/50">No tracks yet. Import an instrumental or add a vocal track.</p>}
        {mode === 'bars' && <div aria-hidden className="pointer-events-none absolute inset-y-0 z-[5] border-x-2 border-primary bg-primary/10" style={{ left: HEADER + (barPreview ?? range).from * bar * pps, width: ((barPreview ?? range).to - (barPreview ?? range).from) * bar * pps }} />}
        {/* Playhead, moved by the Studio every frame without re-rendering. */}
        <div ref={props.playheadRef} className="pointer-events-none absolute bottom-0 top-0 z-10 w-px bg-primary shadow-[0_0_8px_var(--color-primary)]" style={{ left: HEADER }} />
      </div>
    </div>
    {menu && menuTrack && menuClip && props.onClipAction && <ClipMenu track={menuTrack} clip={menuClip} at={menu.at} x={menu.x} y={menu.y} onClose={closeMenu} copied={props.copiedClip} onAction={(action) => props.onClipAction!(menu.ref.trackId, menu.ref.clipId, action)} />}
    {laneMenu && laneTrack && props.onPasteClip && <LaneMenu track={laneTrack} at={laneMenu.at} x={laneMenu.x} y={laneMenu.y} copied={props.copiedClip} onClose={closeLaneMenu} onPaste={() => props.onPasteClip!(laneMenu.trackId, laneMenu.at)} />}
    </section>
  )
}

interface ClipInteraction {
  openMenu: (ref: ClipRef, at: number, x: number, y: number) => void
  openLaneMenu: (trackId: string, at: number, x: number, y: number) => void
  selectedKeys: Set<string>
  dragDelta: number
  beginClip: (event: React.PointerEvent<HTMLDivElement>, ref: ClipRef, clip: Clip) => boolean
  moveDrag: (event: React.PointerEvent<HTMLDivElement>) => void
  endDrag: (cancel?: boolean) => void
  keyClip: (event: React.KeyboardEvent<HTMLDivElement>, ref: ClipRef) => void
}

function TrackRow({ track, width, bar, header, laneOpen, onToggleLane, interaction, inGroup, ...props }: TimelineProps & { interaction: ClipInteraction; track: Track; width: number; bar: number; header: number; laneOpen: boolean; onToggleLane: () => void; inGroup?: boolean }) {
  const selected = props.selectedTrackId === track.id
  const vocal = track.kind === 'vocal'
  return (
    <div className={`flex border-b border-foreground/10 ${selected ? 'bg-primary/[0.04]' : ''}`} style={{ height: LANE }}>
      <div className={`sticky left-0 z-20 flex shrink-0 flex-col justify-between gap-1 border-r border-foreground/10 bg-surface py-2 pr-3 ${inGroup ? 'pl-6' : 'pl-3'} ${selected ? 'shadow-[inset_3px_0_0_#A3E635]' : inGroup ? 'shadow-[inset_3px_0_0_rgba(125,211,252,0.35)]' : ''}`} style={{ width: header }} onClick={() => props.onSelectTrack(track.id)}>
        <div className="flex items-center gap-1.5">
          <input value={track.name} onChange={(event) => props.onTrack(track.id, { name: event.target.value })} onKeyDown={(event) => event.stopPropagation()} aria-label="Track name" className="min-w-0 flex-1 truncate bg-transparent text-sm font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-primary/50" />
          {vocal && <button type="button" aria-pressed={isMainVocal(track)} title="Main vocals: the app treats every track marked Main as your lead, each with its own sound. Use another one when two lead lines overlap." onClick={(event) => { event.stopPropagation(); props.onTrack(track.id, { main: !isMainVocal(track) }) }} className={`rounded-full border px-1.5 text-[10px] font-black uppercase tracking-wide ${isMainVocal(track) ? 'border-primary bg-primary/15 text-primary' : 'border-foreground/15 text-foreground/35 hover:text-foreground/70'}`}>Main</button>}
          <button type="button" aria-label={`Remove ${track.name}`} onClick={(event) => { event.stopPropagation(); props.onRemoveTrack(track.id) }} className="grid h-6 w-6 place-items-center rounded-full text-xs text-foreground/35 hover:bg-red-500/20 hover:text-red-200">✕</button>
        </div>
        <div className="flex items-center gap-1">
          {vocal && <SmallToggle on={track.armed} label="●" title="Arm for recording" activeClass="border-red-500 bg-red-500 text-white" onClick={() => props.onTrack(track.id, { armed: !track.armed })} name={`Arm ${track.name}`} />}
          {vocal && <SmallToggle on={track.monitor} label="🎧" title="Hear yourself through the effects (use headphones)" activeClass="border-secondary bg-secondary text-background" onClick={() => props.onTrack(track.id, { monitor: !track.monitor, armed: true })} name={`Monitor ${track.name}`} />}
          <SmallToggle on={track.mute} label="M" title="Mute" activeClass="border-yellow-400 bg-yellow-400 text-background" onClick={() => props.onTrack(track.id, { mute: !track.mute })} name={`Mute ${track.name}`} />
          <SmallToggle on={track.solo} label="S" title="Solo" activeClass="border-primary bg-primary text-background" onClick={() => props.onTrack(track.id, { solo: !track.solo })} name={`Solo ${track.name}`} />
          <SmallToggle on={laneOpen} label={track.automation?.length ? 'A•' : 'A'} title="Volume automation: draw how loud this track is over time" activeClass="border-secondary bg-secondary text-background" onClick={onToggleLane} name={`Automation for ${track.name}`} />
          <input type="range" min={-40} max={6} step={0.5} value={track.volume} onChange={(event) => props.onTrack(track.id, { volume: Number(event.target.value) })} aria-label={`${track.name} volume`} title={`Volume ${track.volume.toFixed(1)} dB`} className="ml-1 w-10 accent-primary sm:w-16" />
          <input type="range" min={-1} max={1} step={0.05} value={track.pan} onChange={(event) => props.onTrack(track.id, { pan: Number(event.target.value) })} onDoubleClick={() => props.onTrack(track.id, { pan: 0 })} aria-label={`${track.name} pan`} title={`Pan ${track.pan === 0 ? 'center' : track.pan < 0 ? `${Math.round(-track.pan * 100)} L` : `${Math.round(track.pan * 100)} R`}`} className="hidden w-12 accent-secondary sm:block" />
        </div>
      </div>
      <div className="relative" style={{ width, backgroundImage: `repeating-linear-gradient(to right, rgba(229,247,231,0.06) 0 1px, transparent 1px ${bar * props.pixelsPerSecond}px)` }} onPointerDown={(event) => { if (event.target === event.currentTarget) { props.onSelectTrack(track.id); const rect = event.currentTarget.getBoundingClientRect(); props.onSeek(Math.max(0, (event.clientX - rect.left) / props.pixelsPerSecond)) } }}
        onContextMenu={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); interaction.openLaneMenu(track.id, Math.max(0, (event.clientX - rect.left) / props.pixelsPerSecond), event.clientX, event.clientY) }}>
        {track.clips.map((clip) => <ClipView key={clip.id} clip={clip} track={track} interaction={interaction} {...props} />)}
      </div>
    </div>
  )
}

/**
 * One row for a group of tracks, such as a song's band stems. Folded, it shows every member's audio stacked in
 * one lane and moves them together (mute, solo, volume); opened, each member gets its own row under it.
 */
function GroupRow({ name, members, open, onToggle, width, bar, header, ...props }: TimelineProps & { name: string; members: Track[]; open: boolean; onToggle: () => void; width: number; bar: number; header: number }) {
  const pps = props.pixelsPerSecond
  const allMuted = members.every((track) => track.mute)
  const allSolo = members.every((track) => track.solo)
  const level = members[0].volume
  const strip = Math.max(8, Math.floor((LANE - 10) / members.length))
  const every = (changes: (track: Track) => Partial<Track>) => { for (const track of members) props.onTrack(track.id, changes(track)) }
  return (
    <div className="flex border-b border-foreground/10 bg-secondary/[0.04]" style={{ height: LANE }} data-testid={`group-${name}`}>
      <div className="sticky left-0 z-20 flex shrink-0 flex-col justify-between gap-1 border-r border-foreground/10 bg-surface px-3 py-2 shadow-[inset_3px_0_0_rgba(125,211,252,0.6)]" style={{ width: header }}>
        <button type="button" onClick={onToggle} aria-expanded={open} title={open ? `Fold the ${members.length} tracks into one row` : `Show each of the ${members.length} tracks`} className="flex min-w-0 items-center gap-1.5 text-left text-sm font-bold text-foreground hover:text-primary">
          <span aria-hidden className={`inline-block text-xs transition-transform ${open ? 'rotate-90' : ''}`}>▶</span>
          <span className="truncate">{name}</span>
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-foreground/45">{members.length} stems</span>
        </button>
        <div className="flex items-center gap-1">
          <SmallToggle on={allMuted} label="M" title={`Mute all of ${name}`} activeClass="border-yellow-400 bg-yellow-400 text-background" onClick={() => every(() => ({ mute: !allMuted }))} name={`Mute ${name}`} />
          <SmallToggle on={allSolo} label="S" title={`Solo all of ${name}`} activeClass="border-primary bg-primary text-background" onClick={() => every(() => ({ solo: !allSolo }))} name={`Solo ${name}`} />
          <input type="range" min={-40} max={6} step={0.5} value={level} onChange={(event) => { const by = Number(event.target.value) - level; every((track) => ({ volume: Math.max(-40, Math.min(6, Math.round((track.volume + by) * 2) / 2)) })) }} aria-label={`${name} volume`} title={`Moves all ${members.length} tracks together (${level.toFixed(1)} dB)`} className="ml-1 w-16 accent-primary sm:w-24" />
        </div>
      </div>
      <div className="relative cursor-pointer overflow-hidden" style={{ width, backgroundImage: `repeating-linear-gradient(to right, rgba(229,247,231,0.06) 0 1px, transparent 1px ${bar * pps}px)` }} onPointerDown={(event) => { const rect = event.currentTarget.getBoundingClientRect(); props.onSeek(Math.max(0, (event.clientX - rect.left) / pps)) }}>
        {members.map((track, row) => (
          <div key={track.id} className={`absolute inset-x-0 ${track.mute ? 'opacity-30' : ''}`} style={{ top: 5 + row * strip, height: strip }} title={track.name}>
            {track.clips.map((clip) => {
              const take = activeTake(clip), length = Math.max(0.05, clipLength(clip))
              return <div key={clip.id} className={`absolute inset-y-0 overflow-hidden ${clip.muted ? 'opacity-40' : ''}`} style={{ left: clip.start * pps, width: length * pps }}><Waveform buffer={props.buffers.get(take.audioId)} from={clip.offset} to={clip.offset + length} width={length * pps} height={strip - 1} color="#7DD3FC" /></div>
            })}
            <span className="pointer-events-none absolute left-1 top-0 text-[9px] font-bold leading-none text-foreground/60">{track.name}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ClipView({ clip, track, interaction, ...props }: TimelineProps & { clip: Clip; track: Track; interaction: ClipInteraction }) {
  const accent = useAppTheme().colors.primary
  const take = activeTake(clip)
  const pps = props.pixelsPerSecond
  const length = Math.max(0.05, clipLength(clip))
  const ref = { trackId: track.id, clipId: clip.id }
  const selected = interaction.selectedKeys.has(clipKey(ref))
  const vocal = track.kind === 'vocal'
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${track.name} clip at ${clip.start.toFixed(1)} seconds, ${clip.takes.length} take${clip.takes.length > 1 ? 's' : ''}${clip.muted ? ', muted' : ''}`}
      aria-pressed={selected}
      className={`absolute bottom-1.5 top-1.5 cursor-grab touch-none overflow-hidden rounded-lg border active:cursor-grabbing ${vocal ? 'border-primary/50 bg-primary/15' : 'border-secondary/45 bg-secondary/10'} ${selected ? 'ring-2 ring-primary' : ''} ${clip.muted ? 'opacity-40 grayscale' : ''}`}
      style={{ left: (clip.start + (selected ? interaction.dragDelta : 0)) * pps, width: length * pps }}
      onPointerDown={(event) => {
        event.stopPropagation()
        if (event.button !== 0) return
        if (interaction.beginClip(event, ref, clip)) event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={interaction.moveDrag}
      onPointerUp={() => interaction.endDrag()}
      onPointerCancel={() => interaction.endDrag(true)}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
        const rect = event.currentTarget.getBoundingClientRect()
        interaction.openMenu(ref, clip.start + (event.clientX - rect.left) / pps, event.clientX, event.clientY)
      }}
      onKeyDown={(event) => {
        // Copy, paste and undo go on to the Studio's shortcuts.
        if ((event.metaKey || event.ctrlKey) && /^[cvzy]$/i.test(event.key)) return
        event.stopPropagation()
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          interaction.openMenu(ref, clip.start, rect.left + 12, rect.bottom)
          return
        }
        interaction.keyClip(event, ref)
      }}
    >
      <span className="absolute left-1.5 top-0.5 z-10 truncate text-[10px] font-bold text-foreground/80">{clip.muted ? '🔇 ' : ''}{take.name}{clip.takes.length > 1 ? ` · ${clip.takes.length} takes` : ''}{clip.muted ? ' · muted' : ''}</span>
      <Waveform buffer={props.buffers.get(take.audioId)} from={clip.offset} to={clip.offset + length} width={length * pps} height={LANE - 14} color={vocal ? accent : '#7DD3FC'} />
      {Boolean(clip.fadeIn) && <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-background/80 to-transparent" style={{ width: (clip.fadeIn ?? 0) * pps }} />}
      {Boolean(clip.fadeOut) && <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 bg-gradient-to-l from-background/80 to-transparent" style={{ width: (clip.fadeOut ?? 0) * pps }} />}
      {props.onTrimClip && selected && interaction.selectedKeys.size === 1 && (['start', 'end'] as const).map((edge) => <TrimHandle key={edge} edge={edge} clip={clip} track={track} {...props} />)}
    </div>
  )
}

const autoY = (db: number) => {
  const clamped = Math.max(AUTO_BOTTOM, Math.min(AUTO_TOP, db))
  return 4 + ((AUTO_TOP - clamped) / (AUTO_TOP - AUTO_BOTTOM)) * (AUTO_LANE - 8)
}
const autoDb = (y: number) => {
  const db = AUTO_TOP - ((y - 4) / (AUTO_LANE - 8)) * (AUTO_TOP - AUTO_BOTTOM)
  return db <= AUTO_BOTTOM + 0.5 ? -60 : Math.round(db * 2) / 2
}
const dbLabel = (db: number) => (db <= -60 ? 'silent' : `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`)

/**
 * A track's volume automation under its lane. Click to add a point, drag to move it, double-click
 * to delete it. The line is the level on top of the fader: the middle line is "no change".
 */
function AutoLane({ track, width, header, ...props }: TimelineProps & { track: Track; width: number; bar: number; header: number }) {
  const points = track.automation ?? []
  const pps = props.pixelsPerSecond
  const drag = useRef<{ index: number }>(undefined)
  const svg = useRef<SVGSVGElement>(null)
  const at = (event: React.PointerEvent) => {
    const rect = svg.current!.getBoundingClientRect()
    return { time: Math.max(0, (event.clientX - rect.left) / pps), db: autoDb(event.clientY - rect.top) }
  }
  const save = (next: AutoPoint[]) => props.onTrack(track.id, { automation: next.length ? next : undefined })
  const line = points.length
    ? [`M0 ${autoY(points[0].db)}`, ...points.map((point) => `L${point.time * pps} ${autoY(point.db)}`), `L${width} ${autoY(points[points.length - 1].db)}`].join(' ')
    : `M0 ${autoY(0)} L${width} ${autoY(0)}`
  return (
    <div className="flex border-b border-foreground/10 bg-background/40" style={{ height: AUTO_LANE }} data-testid={`automation-${track.id}`}>
      <div className="sticky left-0 z-20 flex shrink-0 flex-col justify-center gap-1 border-r border-foreground/10 bg-surface px-3" style={{ width: header }}>
        <span className="text-[10px] font-black uppercase tracking-[0.18em] text-secondary">Volume ride</span>
        <span className="text-[10px] text-foreground/45">{points.length ? `${points.length} point${points.length > 1 ? 's' : ''} · ` : 'Click to add a point'}{points.length > 0 && <button type="button" onClick={() => save([])} className="font-bold text-foreground/60 underline hover:text-foreground">clear</button>}</span>
      </div>
      <svg
        ref={svg}
        width={width}
        height={AUTO_LANE}
        className="touch-none"
        role="img"
        aria-label={`${track.name} volume automation, ${points.length} points`}
        onPointerDown={(event) => {
          if (event.target !== event.currentTarget && (event.target as Element).tagName !== 'path') return
          event.currentTarget.setPointerCapture(event.pointerId)
          const point = at(event)
          const next = setAutoPoint(points, point)
          drag.current = { index: next.findIndex((candidate) => Math.abs(candidate.time - point.time) < 0.001) }
          save(next)
        }}
        onPointerMove={(event) => {
          if (!drag.current) return
          const next = moveAutoPoint(points, drag.current.index, at(event))
          drag.current = { index: next.findIndex((candidate) => Math.abs(candidate.time - at(event).time) < 0.001) }
          save(next)
        }}
        onPointerUp={() => { drag.current = undefined }}
      >
        <line x1={0} x2={width} y1={autoY(0)} y2={autoY(0)} stroke="currentColor" className="text-foreground/15" strokeDasharray="4 4" />
        <path d={line} fill="none" stroke="currentColor" strokeWidth={2} className="text-secondary" />
        {points.map((point, index) => (
          <circle key={`${point.time}-${index}`} cx={point.time * pps} cy={autoY(point.db)} r={5} className="cursor-grab fill-secondary stroke-background" strokeWidth={2}
            onPointerDown={(event) => { event.stopPropagation(); svg.current?.setPointerCapture(event.pointerId); drag.current = { index } }}
            onDoubleClick={(event) => { event.stopPropagation(); save(removeAutoPoint(points, index)) }}>
            <title>{`${point.time.toFixed(2)} s · ${dbLabel(point.db)} (double-click to delete)`}</title>
          </circle>
        ))}
      </svg>
    </div>
  )
}

/** A grip on a selected clip's edge: drag to trim (free; hold Shift to snap to beats). */
function TrimHandle({ edge, clip, track, ...props }: TimelineProps & { edge: 'start' | 'end'; clip: Clip; track: Track }) {
  const drag = useRef<{ x: number; at: number }>(undefined)
  const pps = props.pixelsPerSecond
  return (
    <div
      role="separator"
      aria-label={`Trim ${edge === 'start' ? 'start' : 'end'} of clip`}
      title="Drag to trim. Hold Shift to snap to beats."
      className={`absolute inset-y-0 z-20 w-2.5 cursor-ew-resize touch-none bg-primary/70 hover:bg-primary ${edge === 'start' ? 'left-0 rounded-l-lg' : 'right-0 rounded-r-lg'}`}
      onPointerDown={(event) => {
        event.stopPropagation()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, at: edge === 'start' ? clip.start : clipEnd(clip) }
      }}
      onPointerMove={(event) => {
        if (!drag.current) return
        const at = snapToBeat(drag.current.at + (event.clientX - drag.current.x) / pps, props.project.bpm, event.shiftKey)
        props.onTrimClip?.(track.id, clip.id, edge === 'start' ? { start: at } : { end: at })
      }}
      onPointerUp={(event) => { event.stopPropagation(); drag.current = undefined }}
    />
  )
}

function SmallToggle({ on, label, title, activeClass, onClick, name }: { on: boolean; label: string; title: string; activeClass: string; onClick: () => void; name: string }) {
  return (
    <button type="button" aria-pressed={on} aria-label={name} title={title} onClick={(event) => { event.stopPropagation(); onClick() }} className={`grid h-6 min-w-6 place-items-center rounded-md border px-1 text-[10px] font-black ${on ? activeClass : 'border-foreground/15 text-foreground/55 hover:border-foreground/40'}`}>
      {label}
    </button>
  )
}

