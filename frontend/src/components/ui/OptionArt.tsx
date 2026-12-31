export type ArtKind = 'vocal' | 'mix' | 'synth' | 'instrument' | 'genre' | 'pitch' | 'rhythm' | 'device' | 'general'

function hash(value: string) {
  let n = 2166136261
  for (const char of value) n = Math.imul(n ^ char.charCodeAt(0), 16777619)
  return n >>> 0
}

/** Small original vector illustrations, with a stable colour and waveform for each choice. */
export function OptionArt({ kind = 'general', name, small = false }: { kind?: ArtKind; name: string; small?: boolean }) {
  const seed = hash(name.toLowerCase())
  const hue = (seed % 300 + 20) % 360
  const ink = `hsl(${hue} 82% 74%)`
  const dim = `hsl(${hue} 40% 23%)`
  const wave = Array.from({ length: 27 }, (_, i) => {
    const x = 5 + i * 2
    const y = 22 + Math.sin(i * (0.42 + (seed % 8) / 18)) * (4 + seed % 7) * Math.sin(Math.PI * i / 26)
    return `${i ? 'L' : 'M'}${x} ${y.toFixed(1)}`
  }).join(' ')
  return <svg aria-hidden="true" viewBox="0 0 64 44" className={small ? "h-5 w-7 shrink-0 rounded border border-white/10" : "h-9 w-[52px] shrink-0 rounded-lg border border-white/10"} fill="none">
    <rect width="64" height="44" rx="7" fill={dim} />
    <path d="M0 33H64 M0 11H64 M16 0V44 M48 0V44" stroke={ink} opacity=".13" />
    {kind === 'vocal' ? <>
      {/scream|fry|shout|bark|roar|shriek|snarl|rasp|yell|grit|guttural|lows|machine/i.test(name) ? <>
        <path d="M3 23l5-9 4 15 5-19 5 12m20 0 4-12 5 19 4-15 6 9" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
      </> : /ghost|whisper|haze|buried|dream|dread|batcave|harmony|choir|double|plate/i.test(name) ? <>
        <path d="M21 10a17 17 0 0 0 0 24m22-24a17 17 0 0 1 0 24M15 6a23 23 0 0 0 0 32m34-32a23 23 0 0 1 0 32" stroke={ink} opacity=".7" strokeWidth="1.7" strokeLinecap="round" />
      </> : /telephone|megaphone|chop|mc|rap|throw|hype/i.test(name) ? <>
        {[6, 12, 18, 43, 49, 55].map((x, i) => <rect key={x} x={x} y={15 + (i % 3) * 3} width="3" height={14 - (i % 3) * 4} rx="1" fill={ink} />)}
      </> : <>
        <path d="M4 23h4l3-5 4 10 4-7 3 2m20 0 3-2 4 7 4-10 3 5h4" stroke={ink} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </>}
      <g transform={`rotate(${(seed % 21) - 10} 32 22)`} stroke={ink} strokeWidth="1.8" strokeLinecap="round">
        <rect x="27" y="5" width="10" height="21" rx="5" fill={dim} />
        <path d="M28 11h8m-8 4h8m-8 4h8M23 20v2a9 9 0 0 0 18 0v-2M32 31v7m-6 0h12" />
      </g>
    </> : kind === 'mix' ? <>
      {[14, 25, 39, 50].map((x, i) => <g key={x} stroke={ink} strokeWidth="1.6"><path d={`M${x} 6v32`} opacity=".6" /><rect x={x - 4} y={8 + ((seed >>> (i * 3)) % 21)} width="8" height="5" rx="2" fill={ink} /></g>)}
    </> : kind === 'instrument' ? <>
      <g stroke={ink} strokeWidth="2" strokeLinejoin="round"><path d="M27 21c-11-5-19 3-15 12 4 8 15 8 20-1l4-7 17-16-4-4-17 16z" fill={dim} /><path d="M23 31L51 7M17 30l8 5" /><circle cx="25" cy="25" r="3" /></g>
    </> : kind === 'pitch' ? <>
      {[9, 19, 29, 39, 49].map((x) => <rect key={x} x={x} y="7" width="9" height="30" rx="2" stroke={ink} strokeWidth="1.2" />)}
      {[17, 37].map(x => <rect key={x} x={x} y="7" width="5" height="17" rx="1" fill={ink} />)}
    </> : kind === 'rhythm' ? <>
      {Array.from({ length: 8 }, (_, i) => <rect key={i} x={5 + i * 7} y={13 + ((seed >>> (i * 2)) % 3) * 5} width="4" height={18 - ((seed >>> (i * 2)) % 3) * 5} rx="2" fill={ink} />)}
    </> : kind === 'device' ? <>
      <rect x="11" y="8" width="42" height="26" rx="5" stroke={ink} strokeWidth="2" /><path d="M22 39h20m-10-5v5" stroke={ink} strokeWidth="2" /><path d={wave} transform="translate(9 5) scale(.72 .75)" stroke={ink} strokeWidth="2" />
    </> : kind === 'genre' ? <>
      <circle cx="32" cy="22" r="16" stroke={ink} strokeWidth="1.5" /><circle cx="32" cy="22" r="11" stroke={ink} opacity=".7" /><circle cx="32" cy="22" r="5" fill={ink} /><circle cx="32" cy="22" r="2" fill={dim} />
      <path d="M49 7l-6 14-5 5" stroke={ink} strokeWidth="2" strokeLinecap="round" />
    </> : <>
      <path d={wave} stroke={ink} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="22" r="2" fill={ink} />
    </>}
  </svg>
}
