import { HornsHand, MicHand } from './Bones'

/** Original drawings in the skull's style. They take their colours from the theme through --art-*. */

/** Runs far past the drawing on both sides, so it fills a card of any width. */
const Ground = ({ y = 262 }: { y?: number }) => {
  const line = `M-600 ${y + 8}${Array.from({ length: 16 }, (_, i) => `q50 ${i % 2 ? 14 : -18} 100 0`).join('')}`
  return (
    <g>
      <path d={`${line}V500H-600Z`} fill="var(--art-ground)" />
      <path d={line} fill="none" stroke="var(--art-two)" strokeWidth="4" />
    </g>
  )
}

/** A skeleton arm bursting out of the ground with a microphone, sound coming off it. */
export function SingArt() {
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMax meet" className="art art-sing" aria-hidden="true">
      <g fill="none" stroke="var(--art-two)" strokeWidth="5" strokeLinecap="round">
        {[0, 1, 2].map((i) => <path key={i} className="art-wave" style={{ animationDelay: `${i * 0.28}s` }} d={`M${142 - i * 34} ${34 - i * 14}Q${116 - i * 38} ${78} ${142 - i * 34} ${122 + i * 14}`} />)}
        {[0, 1, 2].map((i) => <path key={i} className="art-wave" style={{ animationDelay: `${i * 0.28}s` }} d={`M${272 + i * 34} ${34 - i * 14}Q${298 + i * 38} ${78} ${272 + i * 34} ${122 + i * 14}`} />)}
      </g>
      <g className="art-sway" style={{ color: 'var(--art-bone)' }} transform="translate(92 14)"><MicHand /></g>
      <Ground />
      <g fill="var(--art-ground)" stroke="var(--art-two)" strokeWidth="3" strokeLinejoin="round">
        <path d="m150 266 16-20 14 8 6 16Zm84 6 6-22 18 2 12 20ZM120 270l8-12 12 6 2 10Zm160 4 4-14 14 2 6 12Z" />
      </g>
    </svg>
  )
}

const STRINGS = [12.5, 37.5, 62.5, 87.5]
const COMING = [[0, 5, 0], [2, 7, 0.55], [1, 3, 1.1], [3, 10, 1.6], [1, 5, 2.2], [0, 3, 2.75], [2, 8, 3.3]]

/** A fretboard running away to the horizon with the notes coming at you: real 3D, in CSS. */
export function LearnArt() {
  return (
    <div className="art art-learn" aria-hidden="true">
      <div className="art-sun" />
      <div className="art-neck">
        {STRINGS.map((left, i) => <span key={left} className="art-string" style={{ left: `${left}%`, width: `${5 - i}px` }} />)}
        <span className="art-frets" />
        {COMING.map(([string, fret, delay]) => <b key={delay} className="art-note" style={{ left: `${STRINGS[string]}%`, animationDelay: `${delay - 3.85}s` }}>{fret}</b>)}
        <span className="art-line" />
      </div>
    </div>
  )
}

/** An amp for a gravestone, with a song getting out. */
export function MakeArt() {
  const notes = [[120, 0], [186, 0.9], [262, 1.8], [226, 2.6]]
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMax meet" className="art art-make" aria-hidden="true">
      <circle cx="296" cy="74" r="46" fill="var(--art-two)" opacity=".28" />
      <path d="M52 250 38 150l-22-30m26 58 26-24m288 96 12-112 26-30m-30 66-24-28" fill="none" stroke="var(--art-dark)" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M112 280V128a88 80 0 0 1 176 0v152Z" fill="var(--art-dark)" stroke="var(--art-one)" strokeWidth="6" />
      <path d="M130 118a70 58 0 0 1 140 0Z" fill="var(--art-two)" opacity=".22" />
      {[152, 176, 200, 224, 248].map((x, i) => (
        <g key={x}><circle cx={x} cy="104" r="8" fill="var(--art-one)" /><path d={`M${x} 104l${[-4, 3, 0, -3, 4][i]}-6`} stroke="var(--art-dark)" strokeWidth="3" strokeLinecap="round" /></g>
      ))}
      <rect x="132" y="132" width="136" height="134" rx="8" fill="none" stroke="var(--art-two)" strokeWidth="4" />
      <g className="art-thump">
        <circle cx="200" cy="199" r="56" fill="none" stroke="var(--art-one)" strokeWidth="6" />
        <circle cx="200" cy="199" r="38" fill="none" stroke="var(--art-two)" strokeWidth="4" />
        <circle cx="200" cy="199" r="18" fill="var(--art-one)" />
      </g>
      <g fill="var(--art-one)">
        {notes.map(([x, delay], i) => (
          <g key={x} className="art-escape" style={{ animationDelay: `${delay}s` }}>
            {i % 2 ? <path d={`M${x} 66v-34l26-7v34`} fill="none" stroke="var(--art-one)" strokeWidth="5" strokeLinejoin="round" /> : <path d={`M${x} 66v-38q4 12 14 16`} fill="none" stroke="var(--art-one)" strokeWidth="5" strokeLinecap="round" />}
            <ellipse cx={x - 7} cy="67" rx="9" ry="7" transform={`rotate(-20 ${x - 7} 67)`} />
            {i % 2 ? <ellipse cx={x + 19} cy="60" rx="9" ry="7" transform={`rotate(-20 ${x + 19} 60)`} /> : null}
          </g>
        ))}
      </g>
      <Ground y={266} />
    </svg>
  )
}

/** The crowd: skeleton arms coming up out of the ground, horns out. */
export function CrowdArt() {
  const crowd = Array.from({ length: 21 }, (_, i) => ({ x: i * 60 - 40 + ((i * 37) % 23), size: 0.72 + ((i * 53) % 40) / 100, lean: ((i * 29) % 17) - 8, flip: i % 3 === 1, back: i % 2 === 1, delay: ((i * 41) % 13) / 10 }))
  return (
    <svg viewBox="0 0 1200 230" preserveAspectRatio="xMidYMax slice" className="art art-crowd" aria-hidden="true">
      {[true, false].map((back) => (
        <g key={String(back)} style={{ color: back ? 'var(--art-two)' : 'var(--art-bone)' }} opacity={back ? 0.45 : 1}>
          {crowd.filter((hand) => hand.back === back).map((hand) => (
            <g key={hand.x} transform={`translate(${hand.x} ${(back ? 40 : 66) + (1.12 - hand.size) * 120}) rotate(${hand.lean} 60 220) scale(${hand.flip ? -hand.size : hand.size} ${hand.size})${hand.flip ? ' translate(-120 0)' : ''}`}>
              <g className="art-pump" style={{ animationDelay: `-${hand.delay}s` }}><HornsHand /></g>
            </g>
          ))}
        </g>
      ))}
    </svg>
  )
}

/** A record on a turntable: the song as it comes. */
export function RecordArt() {
  return (
    <svg viewBox="0 0 160 160" className="art" aria-hidden="true">
      <g className="art-spin">
        <circle cx="80" cy="80" r="70" fill="var(--art-dark)" stroke="var(--art-one)" strokeWidth="4" />
        {[58, 48, 38].map((r) => <circle key={r} cx="80" cy="80" r={r} fill="none" stroke="var(--art-two)" strokeWidth="2" opacity=".6" strokeDasharray={`${r * 2.2} ${r * 0.9}`} />)}
        <circle cx="80" cy="80" r="24" fill="var(--art-one)" /><circle cx="80" cy="80" r="4" fill="var(--art-dark)" />
        <path d="M80 62v10" stroke="var(--art-dark)" strokeWidth="5" strokeLinecap="round" />
      </g>
      <path d="M150 8 128 58l-26 22" fill="none" stroke="var(--art-bone)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="150" cy="10" r="8" fill="var(--art-bone)" />
    </svg>
  )
}

/** One song coming apart into its layers. */
export function StemsArt() {
  const wave = [8, 20, 34, 16, 28, 40, 22, 12, 30, 18, 36, 14, 24]
  return (
    <svg viewBox="0 0 160 160" className="art" aria-hidden="true">
      {[0, 1, 2].map((layer) => (
        <g key={layer} className="art-layer" style={{ ['--from' as string]: `${(1 - layer) * 26}px` }}>
          <g transform={`translate(80 ${40 + layer * 42}) skewX(-24)`}>
            <rect x="-62" y="-26" width="124" height="44" rx="8" fill="var(--art-dark)" stroke={layer === 1 ? 'var(--art-one)' : 'var(--art-two)'} strokeWidth="4" />
            {wave.map((size, i) => { const tall = wave[(i + layer * 4) % wave.length] * 0.8; return <line key={i} x1={-48 + i * 8} x2={-48 + i * 8} y1={-4 - tall / 2} y2={-4 + tall / 2} stroke={layer === 1 ? 'var(--art-one)' : 'var(--art-bone)'} strokeWidth="4" strokeLinecap="round" /> })}
          </g>
        </g>
      ))}
    </svg>
  )
}
