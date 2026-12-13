/**
 * Fret's eyes when it drives the app: a compact, text-only list of what's on screen
 * (buttons, fields, sliders, menus) with numbers it can point at. Reading the page this way is
 * faster and far more reliable than screenshots, and nothing leaves the browser except this text.
 */

export interface PilotElement {
  id: number
  el: HTMLElement
  kind: string
  label: string
}

export interface Snapshot {
  text: string
  elements: PilotElement[]
}

const SELECTOR = 'button, a[href], input, textarea, select, summary, [role="button"], [role="slider"], [role="tab"], [role="switch"], [role="checkbox"]'
const MAX_ELEMENTS = 220
const MAX_LABEL = 80

const clean = (text: string | null | undefined, max = MAX_LABEL) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

export function isVisible(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return false
  const style = window.getComputedStyle(el)
  return style.visibility !== 'hidden' && style.display !== 'none'
}

/** The name a person would read for a control. */
export function labelOf(el: HTMLElement): string {
  const aria = el.getAttribute('aria-label')
  if (aria) return clean(aria)
  const labelledBy = el.getAttribute('aria-labelledby')
  if (labelledBy) {
    const text = labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
    if (clean(text)) return clean(text)
  }
  const field = el as HTMLInputElement
  if (field.labels?.length) {
    // A label that wraps the control also holds the control's own text (a menu's options), so read it without the control.
    const text = Array.from(field.labels).map((label) => {
      const copy = label.cloneNode(true) as HTMLElement
      copy.querySelectorAll('select, input, textarea, button').forEach((node) => node.remove())
      return copy.textContent ?? ''
    }).join(' ')
    const trimmed = clean(text)
    if (trimmed) return trimmed
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (el.placeholder) return clean(el.placeholder)
  }
  if (!(el instanceof HTMLSelectElement) && !(el instanceof HTMLInputElement) && clean(el.textContent)) return clean(el.textContent)
  return clean(el.getAttribute('title') ?? el.getAttribute('name') ?? '')
}

function kindOf(el: HTMLElement): string {
  if (el instanceof HTMLSelectElement) return 'menu'
  if (el instanceof HTMLTextAreaElement) return 'textbox'
  if (el instanceof HTMLInputElement) {
    if (el.type === 'range') return 'slider'
    if (el.type === 'checkbox') return 'checkbox'
    if (el.type === 'file') return 'file-picker'
    if (el.type === 'number') return 'number'
    return 'textbox'
  }
  if (el instanceof HTMLAnchorElement) return 'link'
  return el.getAttribute('role') ?? 'button'
}

function details(el: HTMLElement): string {
  const parts: string[] = []
  if (el instanceof HTMLSelectElement) {
    parts.push(`value="${clean(el.selectedOptions[0]?.text ?? el.value, 40)}"`)
    const options = Array.from(el.options).slice(0, 14).map((option) => clean(option.text, 30))
    parts.push(`options=[${options.join(' | ')}${el.options.length > 14 ? ' | …' : ''}]`)
  } else if (el instanceof HTMLInputElement) {
    if (el.type === 'range' || el.type === 'number') parts.push(`value=${el.value} min=${el.min || 0} max=${el.max || 100}${el.step ? ` step=${el.step}` : ''}`)
    else if (el.type === 'checkbox') parts.push(el.checked ? 'checked' : 'unchecked')
    else if (el.type !== 'file' && el.value) parts.push(`text="${clean(el.value, 60)}"`)
  } else if (el instanceof HTMLTextAreaElement && el.value) {
    parts.push(`text="${clean(el.value, 60)}"`)
  }
  if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.placeholder && el.placeholder !== labelOf(el)) {
    parts.push(`hint="${clean(el.placeholder, 50)}"`)
  } else if (el.getAttribute('role') === 'slider') {
    parts.push(`value=${el.getAttribute('aria-valuenow') ?? '?'}`)
  }
  const pressed = el.getAttribute('aria-pressed') ?? el.getAttribute('aria-checked')
  if (pressed === 'true') parts.push('on')
  if (el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-current')) parts.push('current')
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') parts.push('disabled')
  return parts.join(' ')
}

/** Numbers every visible control and writes the page out as text. */
export function takeSnapshot(root: ParentNode = document, visible: (el: HTMLElement) => boolean = isVisible): Snapshot {
  const elements: PilotElement[] = []
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(SELECTOR))) {
    if (elements.length >= MAX_ELEMENTS) break
    if (el.closest('[data-pilot-ignore]') || !visible(el)) continue
    const kind = kindOf(el)
    const label = labelOf(el)
    if (!label && kind === 'button') continue
    elements.push({ id: elements.length + 1, el, kind, label })
  }
  const headings = Array.from(root.querySelectorAll<HTMLElement>('h1, h2, h3'))
    .filter((heading) => !heading.closest('[data-pilot-ignore]') && visible(heading))
    .map((heading) => clean(heading.textContent ?? '', 60) || clean((heading as HTMLInputElement).value ?? '', 60))
    .filter(Boolean)
    .slice(0, 16)
  const notices = Array.from(root.querySelectorAll<HTMLElement>('[role="status"], [role="alert"]'))
    .filter((notice) => !notice.closest('[data-pilot-ignore]') && visible(notice))
    .map((notice) => clean(notice.textContent ?? '', 160))
    .filter(Boolean)
    .slice(0, 6)
  const page = typeof window === 'undefined' ? '' : window.location.hash || '#/'
  const lines = [
    `Page: ${page}`,
    headings.length ? `Headings: ${headings.join(' · ')}` : '',
    notices.length ? `Notices: ${notices.join(' · ')}` : '',
    'Controls (number, kind, "label", state):',
    ...elements.map(({ id, el, kind, label }) => `[${id}] ${kind} "${label}"${details(el) ? ` ${details(el)}` : ''}`),
  ].filter(Boolean)
  return { text: lines.join('\n'), elements }
}

/** Finds a control by what it says (for the built-in routines that don't use the live brain). */
export function findByLabel(snapshot: Snapshot, pattern: RegExp, kinds?: string[]): PilotElement | undefined {
  return snapshot.elements.find((element) => pattern.test(element.label) && (!kinds || kinds.includes(element.kind)) && !(element.el as HTMLButtonElement).disabled)
}
