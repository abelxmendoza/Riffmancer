// Player with one genre take and a visual. env SONG = file name in MEDIA, VIS = visual button text, COL = colour button text.
module.exports = async ({ go, click, rec, wait, p, media }) => {
  await go('player'); await wait(500)
  await p.locator('input[type=file]').first().setInputFiles(`${media}/${process.env.SONG}`); await wait(2000)
  if (process.env.VIS) await p.getByRole('button', { name: new RegExp(process.env.VIS, 'i') }).first().dispatchEvent('click')
  if (process.env.COL) await p.getByRole('button', { name: new RegExp(process.env.COL, 'i') }).first().dispatchEvent('click')
  await wait(400)
  await p.getByRole('button', { name: /^Play$/ }).first().dispatchEvent('click').catch(() => {})
  if (process.env.SEEK) await p.evaluate((t) => { const a = document.querySelector('audio'); if (a) a.currentTime = t }, Number(process.env.SEEK))
  await p.keyboard.press('Escape'); await p.mouse.click(5, 600)
  await p.getByRole('button', { name: /full ?screen/i }).first().dispatchEvent('click').catch(e => console.log('fs', e.message))
  await wait(1500); await p.screenshot({ path: '/tmp/claude-0/-home-user/85ccb2c0-9080-5538-b206-02ee12de0a0a/scratchpad/tr/pfs.png' }); await rec(); await wait(7000)
}
