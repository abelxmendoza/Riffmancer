import type { FretMessage } from './fretChat'

/** Normalize escaped Markdown emphasis that some live replies return. */
export const chatMarkdown = (text: string) => text.replace(/\\([*_`])/g, '$1')

/** Plain text for the clipboard, retaining line breaks and list contents. */
export function plainChatText(text: string): string {
  return chatMarkdown(text)
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?]|$)/g, '$1$2')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
}

export function messageCopyText(message: FretMessage): string {
  if (message.from === 'user') return message.text
  return [plainChatText(message.text), ...(message.list ?? []).map(item => `• ${plainChatText(item)}`),
    ...(message.lyrics ?? []).map(plainChatText)].filter(Boolean).join('\n')
}

export function conversationCopyText(messages: readonly FretMessage[]): string {
  return messages.filter(message => !message.pending).map(message =>
    `${message.from === 'user' ? 'You' : 'Fret'}\n${messageCopyText(message)}`).join('\n\n')
}

export interface ChatPart { kind: 'text' | 'bold' | 'italic' | 'code'; text: string }

/** A small text-only Markdown subset. HTML is always rendered as text. */
export function chatParts(text: string): ChatPart[] {
  const parts: ChatPart[] = []
  const source = chatMarkdown(text)
  const pattern = /\*\*([^*\n]+)\*\*|`([^`\n]+)`|\*([^*\n]+)\*/g
  let from = 0
  for (const match of source.matchAll(pattern)) {
    const at = match.index!
    if (at > from) parts.push({ kind: 'text', text: source.slice(from, at) })
    parts.push({ kind: match[1] ? 'bold' : match[2] ? 'code' : 'italic', text: match[1] ?? match[2] ?? match[3] })
    from = at + match[0].length
  }
  if (from < source.length) parts.push({ kind: 'text', text: source.slice(from) })
  return parts
}
