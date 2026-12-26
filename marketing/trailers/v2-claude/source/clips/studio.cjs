// Sing mode with the trailer song: a raw take on the fake mic, then "Cut the noise", "Match the original singer" and My sound.
module.exports = async ({ go, click, rec, wait, p, media }) => {
  await go('studio'); await click(/Sing a Suno song/i); await wait(800)
  await p.getByText('I have a Suno song').first().click(); await wait(800)
  const f = (n) => `${media}/One More Take - ${n}`
  await p.locator('[data-testid=sing-files]').setInputFiles([f('Vocals.wav'), f('Instrumental.wav'), f('Lyrics.txt')])
  await wait(3500)
  await click(/^Record$/); await wait(10500)
  await rec(); await wait(15500)                       // 0-15.5 s: the take, words light up, pitch line
  await click(/Stop/); await wait(2200)                // take saved, the coach card
  await p.getByRole('button',{name:/Cut the noise/}).first().dispatchEvent('click',{},{timeout:1500}).catch(()=>console.log('no cut btn')); await wait(2200)       // 14-16
  await p.getByRole('button',{name:/Match the original singer/}).first().dispatchEvent('click',{},{timeout:1500}).catch(()=>console.log('no match btn')); await wait(2200) // 16-18
  await click(/My sound/); await wait(2500)            // 18-20.5
}
