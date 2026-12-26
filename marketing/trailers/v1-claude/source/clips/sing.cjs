module.exports = async ({ go, click, rec, wait, p }) => {
  await go('studio'); await click(/Sing a Suno song/i); await wait(1000)
  await click(/sample/i); await wait(9000)
  await p.getByRole('button', { name: /^Pre-Chorus$/ }).first().dispatchEvent('click'); await wait(600)
  await p.getByRole('button', { name: /^Play$|play/i }).filter({ hasNotText: /From/ }).first().dispatchEvent('click').catch(e=>console.log(e.message))
  await wait(300); await rec(); await wait(11000)
}
