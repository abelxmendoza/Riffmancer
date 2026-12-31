import { useEffect, useRef, useState } from 'react'
import { chatParts } from '../../assistant/chatText'

export function ChatText({ text }: { text: string }) {
  return <p className="select-text whitespace-pre-wrap break-words">{chatParts(text).map((part, index) =>
    part.kind === 'bold' ? <strong key={index}>{part.text}</strong>
      : part.kind === 'italic' ? <em key={index}>{part.text}</em>
      : part.kind === 'code' ? <code key={index} className="rounded bg-foreground/10 px-1">{part.text}</code>
      : <span key={index}>{part.text}</span>)}</p>
}

/** Clipboard access can be denied in embedded browsers. Keep a selectable fallback. */
export function ChatCopy({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'copied' | 'select'>()
  const field = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<number>(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => { if (state === 'select') { field.current?.focus(); field.current?.select() } }, [state])
  const copy = async () => {
    window.clearTimeout(timer.current)
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
      timer.current = window.setTimeout(() => setState(undefined), 1800)
    } catch { setState('select') }
  }
  return <div className="select-none">
    <button type="button" onClick={() => void copy()} aria-label={label}
      className="rounded-full border border-foreground/20 px-2.5 py-1 text-xs font-semibold text-foreground/75 hover:border-primary hover:text-primary">
      {state === 'copied' ? 'Copied' : label}
    </button>
    {state === 'select' && <div className="mt-2 space-y-1">
      <p role="status" className="text-xs">Clipboard blocked. Copy the selected text.</p>
      <textarea ref={field} readOnly value={text} aria-label="Text to copy" className="w-full select-text rounded border border-foreground/25 bg-background p-2 text-sm" />
      <button type="button" className="text-xs underline" onClick={() => setState(undefined)}>Close</button>
    </div>}
  </div>
}
