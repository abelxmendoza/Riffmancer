import type { ReactNode } from 'react'

/** Two inks on coloured paper, like a gig poster. */
interface Print { paper: string; a: string; b: string; art: (a: string, b: string, paper: string) => ReactNode }

const range = (count: number) => Array.from({ length: count }, (_, i) => i)
const star = (cx: number, cy: number, points: number, out: number, inside: number) => range(points * 2).map((i) => { const r = i % 2 ? inside : out * (i % 4 ? 0.8 : 1), angle = (i / points) * Math.PI - Math.PI / 2; return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}` }).join(' ')

const PRINTS: Record<string, Print> = {
  'post-punk': { paper: '#D9DEE3', a: '#14181F', b: '#8A97A6', art: (a, b, paper) => <>
    {[[14, 96, 44], [64, 52, 50], [120, 118, 40], [166, 78, 40]].map(([x, y, w], t) => <g key={x}><rect x={x} y={y} width={w} height="200" fill={t % 2 ? a : b} />{range(8).flatMap((row) => range(3).map((column) => <rect key={`${row}${column}`} x={x + 7 + column * ((w - 10) / 3)} y={y + 12 + row * 18} width="6" height="9" fill={(row * 3 + column + t) % 5 === 0 ? '#F2C14E' : paper} opacity={(row * 3 + column + t) % 5 === 0 ? 1 : 0.25} />))}</g>)}
    {range(18).map((i) => <path key={i} d={`M${i * 14 + 4} ${(i * 47) % 60}l-14 52`} stroke={a} strokeWidth="1.6" opacity=".55" />)}</> },
  metal: { paper: '#120606', a: '#E02D2D', b: '#F1E4D8', art: (a, b, paper) => <>
    <polygon points={star(105, 108, 14, 116, 42)} fill={a} /><circle cx="105" cy="108" r="37" fill={paper} />
    <path d="M118 58 84 112h20l-14 52 42-66h-22l14-40Z" fill={b} /></> },
  'rock-classic': { paper: '#E8A33D', a: '#2A1410', b: '#B7351F', art: (a, b, paper) => <>
    {range(12).map((i) => <path key={i} d="M105 110 95-60h20Z" fill={b} opacity=".5" transform={`rotate(${i * 30} 105 110)`} />)}
    <g transform="rotate(28 105 110)"><rect x="98" y="-20" width="14" height="130" fill={a} />{range(6).map((i) => <rect key={i} x="98" y={i * 17} width="14" height="2" fill={paper} />)}
      <path d="M78 100q-14 8-8 28 4 12-4 24-14 30 14 44 25 12 50 0 28-14 14-44-8-12-4-24 6-20-8-28-12-6-14 8l-26 0q-2-14-14-8Z" fill={a} /><circle cx="105" cy="140" r="12" fill={b} /><rect x="90" y="170" width="30" height="6" fill={paper} /></g></> },
  punk: { paper: '#F5E400', a: '#111111', b: '#EC2F8C', art: (a, b, paper) => <>
    <path d="M-10 46 220 18v50L-10 100Z" fill={b} /><path d="M-10 128 220 104v34L-10 170Z" fill={a} />
    <g transform="rotate(-24 105 100)" fill="none" stroke={a} strokeWidth="9" strokeLinecap="round"><path d="M36 80h118a18 18 0 0 1 0 36H52" /><circle cx="146" cy="98" r="9" fill={paper} /></g>
    {range(7).map((i) => <rect key={i} x={12 + i * 28} y={182 + ((i * 13) % 9)} width="18" height="14" fill={i % 2 ? a : b} transform={`rotate(${((i * 23) % 14) - 7} ${20 + i * 28} 190)`} />)}</> },
  'drum-and-bass': { paper: '#0B0A2A', a: '#22D3EE', b: '#8B6CFF', art: (a, b, paper) => <>
    {range(9).map((i) => <circle key={i} cx={105 + (i % 2 ? 5 : -5)} cy="106" r={104 - i * 12} fill={i % 2 ? paper : i % 4 ? b : a} />)}
    {range(6).map((i) => <rect key={i} x="-5" y={30 + i * 30} width="220" height="4" fill={paper} transform={`translate(${(i % 2) * 14} 0)`} />)}</> },
  reggaeton: { paper: '#FF8A4C', a: '#3B0F3A', b: '#FFD25E', art: (a, b) => <>
    <circle cx="112" cy="118" r="66" fill={b} />{range(5).map((i) => <rect key={i} x="30" y={126 + i * 14} width="170" height={3 + i * 1.6} fill="#FF8A4C" />)}
    <path d="M70 210q14-70-2-122" stroke={a} strokeWidth="9" fill="none" strokeLinecap="round" />
    {[-150, -110, -62, -20, 18, 160].map((angle) => <path key={angle} d="M0 0q28-22 62 2-34-6-62 8Z" fill={a} transform={`translate(68 86) rotate(${angle})`} />)}</> },
  darkwave: { paper: '#1A1030', a: '#D7C6FF', b: '#6D4BC4', art: (a, b, paper) => <>
    <circle cx="105" cy="78" r="50" fill={a} /><circle cx="126" cy="66" r="44" fill={paper} />
    {range(7).map((i) => <path key={i} d={`M-20 ${138 + i * 13}${range(7).map(() => 'q18 -14 36 0t36 0').join('')}`} transform={`translate(${-(i * 17) % 40} 0)`} fill="none" stroke={i % 2 ? b : a} strokeWidth={3 + i * 0.6} />)}</> },
  ebm: { paper: '#C9CFC4', a: '#1C201C', b: '#E3482B', art: (a, b, paper) => <>
    {[[78, 84, 54, a], [150, 146, 38, b]].map(([x, y, r, ink]) => <g key={String(x)}>{range(10).map((i) => <rect key={i} x={Number(x) - 8} y={Number(y) - Number(r) - 12} width="16" height="20" fill={String(ink)} transform={`rotate(${i * 36} ${x} ${y})`} />)}<circle cx={Number(x)} cy={Number(y)} r={Number(r)} fill={String(ink)} /><circle cx={Number(x)} cy={Number(y)} r={Number(r) * 0.42} fill={paper} /></g>)}
    {range(12).map((i) => <path key={i} d={`M${i * 22 - 14} 214l16-20h12l-16 20Z`} fill={a} />)}</> },
  darksynth: { paper: '#12021F', a: '#FF2E88', b: '#36E0FF', art: (a, b, paper) => <>
    <path d="M105 26 176 142H34Z" fill={a} />{range(5).map((i) => <rect key={i} x="20" y={86 + i * 12} width="170" height={2 + i} fill={paper} />)}
    <rect x="-5" y="142" width="220" height="80" fill={paper} />{range(11).map((i) => <path key={i} d={`M${105 + (i - 5) * 9} 142 ${105 + (i - 5) * 56} 222`} stroke={b} strokeWidth="2" />)}{[142, 150, 162, 180, 204].map((y) => <path key={y} d={`M-5 ${y}h220`} stroke={b} strokeWidth="2" />)}</> },
  phonk: { paper: '#0E0E10', a: '#FF3B30', b: '#E9E4D8', art: (a, b, paper) => <>
    {range(9).map((i) => <path key={i} d={`M-10 ${150 + i * 8}Q90 ${140 + i * 7} 220 ${60 + i * 15}`} stroke={i % 3 ? a : b} strokeWidth={1.5 + (i % 4)} fill="none" opacity={0.4 + i * 0.07} />)}
    <g transform="rotate(-14 100 90)"><path d="M72 42h56l20 86H52Z" fill={b} /><path d="M72 42h56l4 18H68Z" fill={a} /><path d="M84 42q0-20 16-20t16 20" fill="none" stroke={b} strokeWidth="8" /><path d="M66 112h68" stroke={paper} strokeWidth="4" /></g></> },
  norteno: { paper: '#F3E3C3', a: '#B3261E', b: '#1F5B43', art: (a, b, paper) => <>
    <polygon points={star(105, 44, 5, 34, 13)} fill={a} />
    <rect x="18" y="98" width="40" height="86" rx="6" fill={b} /><rect x="152" y="98" width="40" height="86" rx="6" fill={b} />
    {range(7).map((i) => <path key={i} d={`M${60 + i * 13} 102l6.5 8 6.5-8v78l-6.5-8-6.5 8Z`} fill={i % 2 ? a : '#D8574C'} />)}
    {range(5).map((i) => <g key={i}><circle cx="30" cy={112 + i * 15} r="4" fill={paper} /><circle cx="44" cy={112 + i * 15} r="4" fill={paper} /><rect x="160" y={108 + i * 15} width="24" height="8" rx="2" fill={paper} /></g>)}</> },
  shoegaze: { paper: '#F2B8C6', a: '#7A4FA3', b: '#F47C57', art: (a, b) => <>
    {range(6).map((i) => <circle key={i} cx={60 + ((i * 47) % 100)} cy={50 + ((i * 61) % 110)} r={34 + ((i * 17) % 26)} fill={i % 2 ? a : b} opacity=".42" />)}
    {range(3).map((i) => <g key={i} transform={`translate(${24 + i * 58} 150)`}><rect width="46" height="62" rx="6" fill={a} /><circle cx="14" cy="15" r="6" fill="#F2B8C6" /><circle cx="32" cy="15" r="6" fill="#F2B8C6" /><circle cx="23" cy="44" r="9" fill={b} /></g>)}</> },
}

export const hasPoster = (id: string) => id in PRINTS

/** Original artwork for a genre, with room for its name underneath. */
export function GenrePoster({ id, name }: { id: string; name: string }) {
  const print = PRINTS[id]
  if (!print) return null
  return (
    <span className="poster" style={{ backgroundColor: print.paper, color: print.a }}>
      <svg viewBox="0 0 210 214" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{print.art(print.a, print.b, print.paper)}</svg>
      <span className="poster-name" style={{ backgroundColor: print.a, color: print.paper }}>{name}</span>
    </span>
  )
}
