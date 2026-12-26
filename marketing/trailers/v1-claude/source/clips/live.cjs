module.exports = async ({ go, click, rec, wait, p }) => {
  await go('live'); await click(/sample/i); await wait(5000)
  await p.getByRole('button', { name: /Loop Chorus 1/ }).first().dispatchEvent('click'); await wait(400)
  await p.evaluate(() => window.scrollTo(0, 0)); await wait(400)
  const h = p.getByText('129 BPM').first(); const bb = await h.boundingBox()
  const btns = await p.locator('button').all()
  let best
  for (const b of btns) { const r = await b.boundingBox(); if (r && r.y > bb.y && r.y < bb.y + 120 && r.x < bb.x + 100) { best = b; break } }
  console.log('found play', !!best); await best.click({ force: true })
  await wait(4500) // count-in
  await p.evaluate(() => window.scrollTo({ top: 330 })); await wait(1500)
  await rec(); await wait(6000)
}
