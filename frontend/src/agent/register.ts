import { callPageTool, openDraft, PAGE_TOOLS } from './pageTools'
import { songFromHash } from './songLink'

interface ModelContext { registerTool: (tool: unknown, options?: { signal?: AbortSignal }) => Promise<unknown> | unknown }

/** Opens a song link (#/studio?song=…), then the router tidies the address. */
function takeSongLink() {
  const song = songFromHash(window.location.hash)
  if (song) openDraft(song)
}

/**
 * Offers the page to AI assistants. ChatGPT's desktop browser finds WebMCP tools by itself. Chrome does
 * too once VITE_WEBMCP_TOKEN holds an origin trial token for the site. Anything that can run a script on
 * the page can use window.riffmancer. Nothing leaves the browser from here.
 */
export function startAgentTools() {
  takeSongLink()
  // Added before the router's own listener, so the song is read before the address is tidied.
  window.addEventListener('hashchange', takeSongLink)

  const token = import.meta.env.VITE_WEBMCP_TOKEN as string | undefined
  if (token) {
    const meta = document.createElement('meta')
    meta.httpEquiv = 'origin-trial'
    meta.content = token
    document.head.append(meta)
  }

  Object.defineProperty(window, 'riffmancer', {
    configurable: true,
    value: Object.freeze({
      about: 'Tools for AI assistants. Call riffmancer.call("get_status") first. Guide: /llms.txt',
      tools: PAGE_TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      call: callPageTool,
    }),
  })

  const context = (document as Document & { modelContext?: ModelContext }).modelContext
  if (typeof context?.registerTool !== 'function') return
  for (const tool of PAGE_TOOLS) {
    const { name, description, inputSchema, annotations } = tool
    void Promise.resolve(context.registerTool({ name, description, inputSchema, annotations, execute: (input: unknown) => callPageTool(name, input) })).catch(() => undefined)
  }
}
