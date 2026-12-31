import { useMemo, useState } from 'react'
import { chorusRegions, chorusSources, previewChorus, type ChorusPreview, type ChorusRegion, type ChorusSource } from '../../studio/chorusClone'
import type { Clip, StudioProject, Track } from '../../studio/project'
import { clock } from '../../studio/timing'

export function ChorusClonePanel({ project, voice, times, duration, locked, onSeek, onAudition, canTrim, onPolish, onApply }: {
  project: StudioProject; voice?: Track; times: number[]; duration: number; locked: boolean
  onSeek: (time: number) => void
  onPolish: () => void
  canTrim: (clip: Clip, from: number, to: number) => boolean
  onAudition: (region: ChorusRegion, source: ChorusSource) => void
  onApply: (preview: ChorusPreview, regions: ChorusRegion[], ids: number[], replace: boolean) => void
}) {
  const regions = useMemo(() => chorusRegions(project.lyrics?.text ?? '', times, duration, project.sing?.notes), [project.lyrics?.text, project.sing?.notes, times, duration])
  const [sourceId, setSourceId] = useState<number>()
  const [takeId, setTakeId] = useState('comp')
  const [replace, setReplace] = useState(false)
  const [chosen, setChosen] = useState<number[]>([])
  const [done, setDone] = useState(false)
  const source = regions.find(r => r.id === sourceId) ?? regions.find(r => voice && chorusSources(voice, r).length)
  const sources = useMemo(() => voice && source ? chorusSources(voice, source) : [], [voice, source])
  const selected = sources.find(s => s.id === takeId) ?? sources[0]
  const preview = useMemo(() => voice && source && selected ? previewChorus(voice, source, selected, regions, replace, canTrim) : undefined, [voice, source, selected, regions, replace, canTrim])
  const ready = preview?.targets.filter(t => t.status === 'ready' && chosen.includes(t.id)) ?? []
  const reset = () => { setChosen([]); setDone(false) }
  return <section aria-label="Clone chorus" className="space-y-3 pt-4">
    <h2 className="text-lg font-black">Clone chorus</h2>
    <p className="text-sm text-foreground/70">Choose a recorded version, then place its phrases in other choruses using their lyric timing. Your delivery and pitch stay intact.</p>
    <div className="rounded-xl border border-primary/30 p-3">
      <h3 className="text-sm font-bold">Build from my takes</h3>
      <p className="mt-1 text-xs text-foreground/70">Pick strong phrases from your vocal track, smooth joins and balance chorus levels. Your original takes stay available. AI guide settings stay as you left them.</p>
      <button type="button" disabled={locked || !voice?.clips.length || !regions.length} onClick={onPolish} className="btn-outline mt-2 disabled:opacity-40">Build and smooth my choruses</button>
    </div>
    {project.sing?.timesEstimated && <p className="text-sm text-amber-400">Lyric timing is estimated. Check Lyric timing in Settings before cloning for more accurate placement.</p>}
    {regions.length < 2 || !voice ? <p className="text-sm text-foreground/65">Add at least two labeled chorus or hook sections and record a vocal first.</p> : <>
      <label className="block text-sm font-bold">Source chorus
        <select className="mt-1 block w-full rounded-xl bg-surface p-2" value={source?.id ?? ''} disabled={locked} onChange={e => { setSourceId(Number(e.target.value)); setTakeId('comp'); reset() }}>
          {regions.map(r => <option key={r.id} value={r.id}>{r.name} · {clock(r.start)}</option>)}
        </select>
      </label>
      {sources.length > 0 ? <label className="block text-sm font-bold">Recorded version
        <select className="mt-1 block w-full rounded-xl bg-surface p-2" value={selected?.id ?? ''} disabled={locked} onChange={e => { setTakeId(e.target.value); reset() }}>
          {sources.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </label> : <p className="text-sm text-amber-400">No recorded audio covers this chorus. Choose another source.</p>}
      {source && selected && <button type="button" disabled={locked} onClick={() => onAudition(source, selected)} className="btn-outline">Hear source version</button>}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={replace} disabled={locked} onChange={e => { setReplace(e.target.checked); reset() }} />
        Allow replacing vocals at the destination
      </label>
      <p className="text-xs text-foreground/60">Replaced recordings stay in your takes. Choose each destination explicitly. Different lyrics will keep the source words.</p>
      {preview?.targets.some(t => t.status === 'ready') && <button type="button" disabled={locked} className="btn-outline" onClick={() => {
        setChosen(preview.targets.filter(t => t.status === 'ready' && !t.differentWords).map(t => t.id)); setDone(false)
      }}>Select matching destinations</button>}
      {preview?.targets.map(t => <div key={t.id} className="rounded-xl border border-foreground/15 p-3">
        <div className="flex items-center gap-2">
          <label className="flex flex-1 items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={chosen.includes(t.id) && t.status === 'ready'} disabled={locked || t.status !== 'ready'}
              onChange={e => { setDone(false); setChosen(old => e.target.checked ? [...old, t.id] : old.filter(id => id !== t.id)) }} />
            {t.name} · {clock(t.start)}
          </label>
          <button type="button" disabled={locked} onClick={() => onSeek(t.start)} className="rounded-lg border border-foreground/20 px-2 py-1 text-xs">Jump</button>
        </div>
        <p className="mt-1 text-xs text-foreground/65">{t.status === 'ready' ? (t.differentWords ? 'Lyrics differ. Copying will use the source words and delivery.' : 'Ready to align to this chorus.') : t.reason}</p>
        {t.differentWords && source && selected && <details className="mt-2 text-xs text-foreground/70">
          <summary>Review source and destination words</summary>
          {source.lines.map((line, i) => <p key={line.index} className="mt-1">
            <strong>Source</strong> {selected.pass?.words?.[line.index] ?? line.text}<br />
            <strong>Destination</strong> {regions.find(r => r.id === t.id)?.lines[i]?.text ?? 'No matching line'}
          </p>)}
        </details>}
      </div>)}
      <button type="button" className="btn-primary disabled:opacity-40" disabled={locked || !preview || !ready.length} onClick={() => {
        if (!preview) return
        onApply(preview, regions, ready.map(t => t.id), replace); setDone(true); setChosen([])
      }}>Clone to selected choruses</button>
      {done && <p role="status" className="text-sm text-primary">Cloned. Listen back or undo the change.</p>}
    </>}
  </section>
}
