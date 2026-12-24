import { readSunoPage } from '../src/studio/sunoSong.js'

/**
 * The words of one Suno song, deployed as a Vercel function at /api/suno. The browser can't read
 * suno.com itself (cross-origin), so this reads the song's public page: the same page anyone with
 * the link sees. It only ever opens suno.com, and stores nothing.
 *
 *   GET /api/suno?id=<song id>      -> { title, lyrics }
 *   GET /api/suno?share=<code>      -> { title, lyrics }   (suno.com/s/<code> links)
 */

export const maxDuration = 20

// The .js in the import above is needed: Vercel runs this as a plain Node module.
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const MAX_HOPS = 4

/** A copy of the app on someone's own computer may read the answer too. No other site can. */
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

export async function GET(request: Request) {
  const response = await answer(request)
  const origin = request.headers.get('origin') ?? ''
  response.headers.set('vary', 'origin')
  if (LOCAL.test(origin)) response.headers.set('access-control-allow-origin', origin)
  return response
}

async function answer(request: Request) {
  const query = new URL(request.url).searchParams
  const id = query.get('id') ?? ''
  const share = query.get('share') ?? ''
  let url: string
  if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) url = `https://suno.com/song/${id}`
  else if (/^[A-Za-z0-9]{6,40}$/.test(share)) url = `https://suno.com/s/${share}`
  else return json({ error: 'That is not a Suno song link.' }, 400)

  try {
    let page: Response | undefined
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      page = await fetch(url, { redirect: 'manual', headers: { accept: 'text/html', 'user-agent': 'Riffmancer/1.0 ( https://riffmancer.vercel.app )' }, signal: AbortSignal.timeout(12_000) })
      const next = page.status >= 300 && page.status < 400 ? page.headers.get('location') : null
      if (!next) break
      const target = new URL(next, url)
      // Share links redirect to the song. Never follow one off Suno.
      if (target.protocol !== 'https:' || !/^(www\.)?suno\.com$/.test(target.hostname)) return json({ error: 'That link leaves Suno.' }, 400)
      url = target.href
    }
    if (page?.status === 404) return json({ error: "Suno can't find that song." }, 404)
    if (!page?.ok) return json({ error: "Suno wouldn't open that song. Paste the lyrics instead." }, 502)
    const song = readSunoPage(await page.text())
    if (!song) return json({ error: "I couldn't find the lyrics on that song's page. Paste them instead." }, 404)
    return json(song)
  } catch {
    return json({ error: "Couldn't reach Suno. Paste the lyrics instead." }, 502)
  }
}
