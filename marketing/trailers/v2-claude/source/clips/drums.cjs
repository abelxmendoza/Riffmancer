// The drum machine on Instruments, with the genre's beat. env GENRE = option label.
module.exports = async ({ go, click, rec, wait, p }) => {
  await go('instruments'); await p.getByText('Drums', { exact: true }).first().click(); await wait(1500)
  await p.getByText('Drum machine', { exact: true }).first().scrollIntoViewIfNeeded().catch(() => {})
  await p.mouse.wheel(0, 420); await wait(600)
  if (process.env.GENRE) await p.locator('select[aria-label=Genre]').first().selectOption({ label: process.env.GENRE }).catch(e => console.log('genre', e.message))
  await wait(500); await click(/Play drums/i); await wait(800); await rec(); await wait(6000)
}
