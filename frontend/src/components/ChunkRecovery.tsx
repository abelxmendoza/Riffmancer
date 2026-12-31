import { Component, useEffect, useState, type ReactNode } from 'react'
import { chunkFailed, isChunkError, recoverChunks } from '../lib/chunkRecovery'

function RecoveryButton() {
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)
  return <div>
    <button type="button" disabled={saving} className="btn-primary" onClick={() => {
      setSaving(true); setProblem('')
      void recoverChunks().catch(reason => { setProblem(reason instanceof Error ? reason.message : 'Could not save your work.'); setSaving(false) })
    }}>{saving ? 'Saving…' : 'Save & reload'}</button>
    {problem && <p role="alert" className="mt-2 text-sm text-red-300">{problem}</p>}
  </div>
}
export function ChunkRecoveryNotice() {
  const [visible, setVisible] = useState(chunkFailed)
  useEffect(() => {
    const show = () => setVisible(true)
    window.addEventListener('riffmancer:chunk-error', show)
    return () => window.removeEventListener('riffmancer:chunk-error', show)
  }, [])
  if (!visible) return null
  return <aside role="alert" className="fixed bottom-4 right-4 z-[110] max-w-sm rounded-2xl border border-amber-400/40 bg-surface p-4 text-foreground shadow-2xl">
    <p className="font-black">An app file couldn’t load</p>
    <p className="my-2 text-sm text-foreground/75">This tab may be running an older build. Save your Studio session and reload to restore the audio tools.</p>
    <RecoveryButton />
  </aside>
}
export class ChunkBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    if (!isChunkError(this.state.error)) throw this.state.error
    return <div role="alert" className="mx-auto max-w-lg space-y-3 p-8 text-foreground">
      <h2 className="text-xl font-black">This part of Riffmancer couldn’t load</h2>
      <p className="text-sm">A newer build may be available. Save and reload to try again.</p>
      <RecoveryButton />
    </div>
  }
}
