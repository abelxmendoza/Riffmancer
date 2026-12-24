/** What Fret says about himself while no AI model is behind him. */
export const ABOUT_AI = 'Straight up: I’m not connected to an AI model right now, no ChatGPT, Claude or anything like it. I follow built-in rules, so I know a set list of requests and can miss what you mean. My lyric ideas are word swaps and rhymes. What I hear in your singing is measured from the audio, and those are estimates.'

const MODEL = '(?:a\\.?i\\.?|artificial intelligence|llms?|language model|chat ?gpt|gpt|claude|gemini|openai|anthropic)'
const ASKS = new RegExp([
  `\\bare you (?:really |actually |even |just )?(?:an? |the )?(?:real |actual |live )?${MODEL}\\b`,
  `\\b(?:are|is|do|does) (?:you|fret)\\b.*\\b(?:use|using|run|running|connected|hooked up|powered|based|have)\\b.*\\b${MODEL}\\b`,
  `\\b(?:which|what) (?:${MODEL}|model)\\b.*\\b(?:you|fret)\\b`,
  `\\bis fret (?:an? )?(?:real )?${MODEL}\\b`,
].join('|'), 'i')

export const asksAboutAi = (text: string) => ASKS.test(text)
