module.exports = async ({ go, click, rec, wait, p }) => {
  await go('learn'); await click(/sample/i); await wait(9000)
  // jump to the chorus and play
  await p.getByRole('button', { name: /^Chorus$/ }).first().dispatchEvent('click').catch(()=>{})
  await wait(500)
  await p.locator('button[aria-label*="Play" i], button[title*="Play" i]').first().dispatchEvent('click').catch(e=>console.log('noplay',e.message))
  await wait(1500); await rec(); await wait(7000)
}
