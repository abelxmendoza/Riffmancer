// Captures real app footage as JPEG frames via CDP screencast.
// node capture.cjs <clip> [theme]   (env FOOTAGE = output folder, MEDIA = folder with the song files, MIC = wav played as the microphone)
const { chromium } = require('playwright'); const fs = require('fs')
const clip = process.argv[2], theme = process.argv[3] || 'toxic', OUT = `${process.env.FOOTAGE || __dirname + '/foot'}/${process.env.NAME || clip}`
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true })
const U = 'http://localhost:5179/#/'
;(async () => {
  const args = ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1920,1080', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
  if (process.env.MIC) args.push('--use-file-for-fake-audio-capture=' + process.env.MIC)
  const b = await chromium.launch({ args })
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, screen: { width: 1920, height: 1080 }, permissions: ['microphone'] })
  await ctx.addInitScript((id) => { localStorage.setItem('riffmancer.theme', JSON.stringify({ id, follow: false })) }, theme)
  const p = await ctx.newPage()
  p.on('pageerror', e => console.log('ERR', e.message))
  const cdp = await ctx.newCDPSession(p)
  let frames = [], on = false
  cdp.on('Page.screencastFrame', async f => {
    if (on) frames.push([f.metadata.timestamp, f.data])
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  const rec = async () => { frames = []; on = true; await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 }) }
  const stop = async () => { on = false; await cdp.send('Page.stopScreencast') }
  const go = async (r) => { await p.goto(U + r); await p.waitForTimeout(2000); const x = p.getByRole('button', { name: 'Hide this notice' }); if (await x.count()) await x.first().dispatchEvent('click'); await p.waitForTimeout(300) }
  const click = (name, i = 0) => p.getByRole('button', { name }).nth(i).dispatchEvent('click')
  const S = { go, click, rec, stop, p, media: process.env.MEDIA, wait: (ms) => p.waitForTimeout(ms) }
  await require(`${__dirname}/clips/${clip}.cjs`)(S)
  await stop()
  const t0 = frames.length ? frames[0][0] : 0, list = []
  frames.forEach(([t, d], i) => { const n = String(i).padStart(5, '0') + '.jpg'; fs.writeFileSync(`${OUT}/${n}`, Buffer.from(d, 'base64')); list.push([n, t - t0]) })
  fs.writeFileSync(`${OUT}/times.json`, JSON.stringify(list))
  console.log(clip, frames.length, 'frames over', list.length ? list[list.length - 1][1].toFixed(1) : 0, 's')
  await b.close()
})()
