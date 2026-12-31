import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { activeTake, clipEnd, type Clip, type Track } from '../../studio/project'
import { clock } from '../../studio/timing'
import { takeColor } from './takeColors'

/** What the right-click menu on a clip can do. `at` is the song time that was clicked. */
export type ClipAction =
  | { type: 'useTake'; takeId: string }
  | { type: 'play'; at: number }
  | { type: 'split'; at: number }
  | { type: 'fadeIn' | 'fadeOut' | 'noFades' }
  | { type: 'deleteTake'; takeId: string }
  | { type: 'deleteClip' }
  | { type: 'copy' }
  | { type: 'mute' | 'unmute' }
  /** Paste the copied clip on this track at `at`. */
  | { type: 'paste'; at: number }
  /** Record a new take from `from`, stopping by itself at `to` when given. Earlier takes stay in the clip. */
  | { type: 'redo'; from: number; to?: number }

interface ClipMenuProps {
  track: Track
  clip: Clip
  /** The song time under the pointer. */
  at: number
  x: number
  y: number
  onAction: (action: ClipAction) => void
  onClose: () => void
  /** What Copy last copied, to offer Paste. */
  copied?: string
}

const item = 'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-foreground hover:bg-foreground/10 focus:bg-foreground/10 focus:outline-none disabled:opacity-40'

/** The menu that opens when you right-click a clip in the Full Studio. */
export function ClipMenu({ track, clip, at, x, y, onAction, onClose, copied }: ClipMenuProps) {
  const box = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState({ left: x, top: y })
  const active = activeTake(clip)
  const inside = at > clip.start + 0.05 && at < clipEnd(clip) - 0.05
  // Keep it on screen.
  useLayoutEffect(() => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect) return
    setPlace({ left: Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)) })
  }, [x, y])
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) onClose() }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', key, true)
    const scrolled = (event: Event) => { if (!box.current?.contains(event.target as Node)) onClose() }
    window.addEventListener('scroll', scrolled, true)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', scrolled, true)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])
  const run = (action: ClipAction) => { onAction(action); onClose() }
  const arrows = (event: React.KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const buttons = [...(box.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    buttons[(index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus()
  }
  return (
    <div ref={box} role="menu" aria-label={`${track.name} clip`} onKeyDown={arrows} onContextMenu={(event) => event.preventDefault()}
      className="fixed z-[70] max-h-[calc(100dvh-16px)] w-64 overflow-y-auto overscroll-contain rounded-2xl border border-foreground/15 bg-surface p-1.5 shadow-2xl" style={place}>
      {inside && (
        <>
          <button type="button" role="menuitem" className={`${item} font-bold`} onClick={() => run({ type: 'split', at })}>
            <span aria-hidden>✂</span><span>Split here<span className="block text-xs font-normal text-foreground/55">Cuts the clip in two at {clock(at)}</span></span>
          </button>
          <div className="my-1 h-px bg-foreground/10" />
        </>
      )}
      <p className="px-3 pb-1 pt-1.5 text-xs font-bold uppercase tracking-wider text-foreground/50">{clip.takes.length > 1 ? `Takes (${clip.takes.length})` : 'Take'}</p>
      {clip.takes.map((take, index) => (
        <button key={take.id} type="button" role="menuitemradio" aria-checked={take.id === active.id} className={item} onClick={() => run({ type: 'useTake', takeId: take.id })}>
          <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: takeColor(index) }} />
          <span className="w-4 text-primary">{take.id === active.id ? '★' : ''}</span>
          <span className="min-w-0 flex-1 truncate font-semibold">{take.name}</span>
          <span className="font-mono text-xs text-foreground/50">{clock(take.duration)}</span>
        </button>
      ))}
      {track.kind === 'vocal' && (
        <>
          <div className="my-1 h-px bg-foreground/10" />
          <p className="px-3 pb-1 pt-1 text-xs font-bold uppercase tracking-wider text-foreground/50">Redo</p>
          <button type="button" role="menuitem" className={item} onClick={() => run({ type: 'redo', from: clip.start, to: clipEnd(clip) })}>
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-full bg-red-500" /><span>Redo this clip<span className="block text-xs text-foreground/55">Stops by itself at {clock(clipEnd(clip))}. The old take stays in this list</span></span>
          </button>
          {inside && (
            <button type="button" role="menuitem" className={item} onClick={() => run({ type: 'redo', from: at, to: clipEnd(clip) })}>
              <span aria-hidden className="h-3 w-3 shrink-0 rounded-full border-2 border-red-500" /><span>Redo from here to the clip’s end<span className="block text-xs text-foreground/55">Keeps what’s before {clock(at)}, stops at {clock(clipEnd(clip))}</span></span>
            </button>
          )}
          <button type="button" role="menuitem" className={item} onClick={() => run({ type: 'redo', from: inside ? at : clip.start })}>
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-full bg-red-500/40" /><span>Keep recording from {inside ? 'here' : 'the clip’s start'}<span className="block text-xs text-foreground/55">Until you press Stop</span></span>
          </button>
        </>
      )}
      <div className="my-1 h-px bg-foreground/10" />
      <button type="button" role="menuitem" className={`${item} font-semibold`} onClick={() => run({ type: clip.muted ? 'unmute' : 'mute' })}><span aria-hidden>{clip.muted ? '🔊' : '🔇'}</span><span>{clip.muted ? 'Unmute clip' : 'Mute clip'}<span className="block text-xs font-normal text-foreground/55">{clip.muted ? 'It plays again' : `Silences ${active.name} here. It stays on the track`}</span></span><span className="ml-auto text-xs text-foreground/40">M</span></button>
      <button type="button" role="menuitem" className={item} onClick={() => run({ type: 'copy' })}>⧉ Copy clip<span className="ml-auto text-xs text-foreground/40">⌘C</span></button>
      {copied && <button type="button" role="menuitem" className={item} onClick={() => run({ type: 'paste', at })}><span aria-hidden>📋</span><span>Paste here<span className="block text-xs text-foreground/55">{copied} at {clock(at)}, replacing what’s under it</span></span></button>}
      <button type="button" role="menuitem" className={item} onClick={() => run({ type: 'play', at: inside ? at : clip.start })}>▶ Play from {inside ? 'here' : 'the start of the clip'}</button>
      <button type="button" role="menuitem" className={item} onClick={() => run({ type: 'fadeIn' })}>Fade in</button>
      <button type="button" role="menuitem" className={item} onClick={() => run({ type: 'fadeOut' })}>Fade out</button>
      {Boolean(clip.fadeIn || clip.fadeOut) && <button type="button" role="menuitem" className={item} onClick={() => run({ type: 'noFades' })}>Remove the fades</button>}
      <div className="my-1 h-px bg-foreground/10" />
      {clip.takes.length > 1 && <button type="button" role="menuitem" className={`${item} text-red-300`} onClick={() => run({ type: 'deleteTake', takeId: active.id })}>Delete {active.name}</button>}
      <button type="button" role="menuitem" className={`${item} text-red-300`} onClick={() => run({ type: 'deleteClip' })}>Delete clip</button>
    </div>
  )
}

/** The menu that opens when you right-click an empty spot on a track: paste the copied clip there. */
export function LaneMenu({ track, at, x, y, copied, onPaste, onClose }: { track: Track; at: number; x: number; y: number; copied?: string; onPaste: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState({ left: x, top: y })
  useLayoutEffect(() => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect) return
    setPlace({ left: Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)), top: Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)) })
  }, [x, y])
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) onClose() }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', onClose)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', key, true); window.removeEventListener('blur', onClose) }
  }, [onClose])
  return (
    <div ref={box} role="menu" aria-label={`${track.name} lane`} onContextMenu={(event) => event.preventDefault()}
      className="fixed z-[70] w-64 rounded-2xl border border-foreground/15 bg-surface p-1.5 shadow-2xl" style={place}>
      <button type="button" role="menuitem" disabled={!copied} className={item} onClick={() => { onPaste(); onClose() }}>
        <span aria-hidden>📋</span><span>Paste here<span className="block text-xs text-foreground/55">{copied ? `${copied} on ${track.name} at ${clock(at)}` : 'Right-click a clip and pick Copy clip first'}</span></span>
      </button>
    </div>
  )
}
