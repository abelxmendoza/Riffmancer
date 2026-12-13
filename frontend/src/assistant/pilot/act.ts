import { hrefFor } from '../../lib/route'
import type { Snapshot } from './snapshot'
import { updatePilot } from './store'
import type { PilotAction } from './tools'

/**
 * Fret's hands. Each action glides the on-screen cursor to the control first, so the player can
 * watch what Fret does, then uses the control the way a person would (real clicks, typed text,
 * input events React hears).
 */

export interface ActOptions {
  /** Milliseconds for the cursor glide; 0 in tests. */
  pace?: number
  /** The player's request, so risky buttons are only pressed when they asked for it. */
  goal?: string
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Buttons that throw work away. Fret only presses them when the request names them. */
const RISKY = /\b(delete|remove|clear|reset|new session|discard|erase|start over)\b/i

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

async function pointAt(el: HTMLElement, pace: number) {
  if (pace > 0) {
    el.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    await sleep(Math.min(300, pace))
  }
  const rect = el.getBoundingClientRect()
  updatePilot({ cursor: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, target: { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, clicking: false })
  if (pace > 0) await sleep(pace)
  updatePilot({ clicking: true })
  if (pace > 0) await sleep(Math.min(160, pace / 3))
}

function keyEvent(key: string) {
  const name = key === 'Space' ? ' ' : key
  const code = key === 'Space' ? 'Space' : key.length === 1 ? `Key${key.toUpperCase()}` : key
  return { key: name, code, bubbles: true, cancelable: true }
}

/** Does one action and returns a short plain-English result for the log. */
export async function perform(action: PilotAction, snapshot: Snapshot, options: ActOptions = {}): Promise<string> {
  const pace = options.pace ?? 450
  if (action.name === 'go_to') {
    const href = hrefFor(action.page)
    if (window.location.hash !== href) window.location.hash = href
    updatePilot({ target: undefined })
    return `Opened the ${action.page} page.`
  }
  if (action.name === 'wait') {
    await sleep(action.seconds * 1000)
    return `Waited ${action.seconds} s.`
  }
  if (action.name === 'done') return action.message
  if (action.name === 'press_key') {
    const target = document.activeElement instanceof HTMLElement && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) ? document.activeElement : document.body
    target.dispatchEvent(new KeyboardEvent('keydown', keyEvent(action.key)))
    target.dispatchEvent(new KeyboardEvent('keyup', keyEvent(action.key)))
    return `Pressed ${action.key}.`
  }

  const found = snapshot.elements.find((element) => element.id === action.id)
  if (!found || !found.el.isConnected) return `Error: control [${action.id}] isn't on the page any more. Look at the new list.`
  const { el, label } = found
  if ((el as HTMLButtonElement).disabled) return `Error: "${label}" is greyed out right now.`

  if (action.name === 'click') {
    if (RISKY.test(label) && !RISKY.test(options.goal ?? '')) return `Error: "${label}" would throw work away, so I only press it when the player asks for that.`
    if (el instanceof HTMLInputElement && el.type === 'file') return 'Error: file pickers need the player. Ask them to choose the file.'
    await pointAt(el, pace)
    el.click()
    return `Clicked "${label}".`
  }

  if (action.name === 'type') {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return `Error: "${label}" isn't a text box.`
    await pointAt(el, pace)
    el.focus()
    setNativeValue(el, action.text)
    if (action.submit) {
      await sleep(pace > 0 ? 80 : 0)
      const enter = keyEvent('Enter')
      const accepted = el.dispatchEvent(new KeyboardEvent('keydown', enter))
      // Plain inputs inside a form submit on Enter; the chat box handles the key itself.
      if (accepted && el instanceof HTMLInputElement && el.form) el.form.requestSubmit()
    }
    return `Typed "${action.text.slice(0, 60)}" into "${label}"${action.submit ? ' and pressed Enter' : ''}.`
  }

  // set_value
  if (el instanceof HTMLSelectElement) {
    const wanted = action.value.trim().toLowerCase()
    const option = Array.from(el.options).find((item) => item.text.trim().toLowerCase() === wanted || item.value.toLowerCase() === wanted)
      ?? Array.from(el.options).find((item) => item.text.toLowerCase().includes(wanted))
    if (!option) return `Error: "${label}" has no option "${action.value}".`
    await pointAt(el, pace)
    setNativeValue(el, option.value)
    return `Set "${label}" to "${option.text.trim()}".`
  }
  if (el instanceof HTMLInputElement && el.type === 'checkbox') {
    const want = /^(true|on|yes|1|checked)$/i.test(action.value)
    await pointAt(el, pace)
    if (el.checked !== want) el.click()
    return `${want ? 'Ticked' : 'Unticked'} "${label}".`
  }
  if (el instanceof HTMLInputElement && (el.type === 'range' || el.type === 'number')) {
    const number = Number(action.value)
    if (!Number.isFinite(number)) return `Error: "${action.value}" isn't a number.`
    const min = el.min === '' ? -Infinity : Number(el.min)
    const max = el.max === '' ? Infinity : Number(el.max)
    const value = Math.min(max, Math.max(min, number))
    await pointAt(el, pace)
    setNativeValue(el, String(value))
    return `Set "${label}" to ${value}.`
  }
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    await pointAt(el, pace)
    setNativeValue(el, action.value)
    return `Set "${label}" to "${action.value}".`
  }
  return `Error: "${label}" can't take a value; try clicking it.`
}
