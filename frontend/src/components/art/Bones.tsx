type Point = readonly [number, number]

/** One bone: a shaft with a knuckle at each end. */
function Bone({ from, to, width = 7 }: { from: Point; to: Point; width?: number }) {
  return (
    <g>
      <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke="currentColor" strokeWidth={width * 0.72} strokeLinecap="round" />
      <circle cx={from[0]} cy={from[1]} r={width * 0.58} fill="currentColor" />
      <circle cx={to[0]} cy={to[1]} r={width * 0.5} fill="currentColor" />
    </g>
  )
}

const PALM: [Point, Point][] = [[[47, 122], [34, 86]], [[56, 119], [49, 79]], [[65, 119], [65, 79]], [[73, 122], [80, 85]]]
const HORNS: [Point, Point][] = [
  [[33, 76], [28, 50]], [[27, 42], [25, 22]], [[25, 15], [25, 3]],
  [[81, 76], [88, 54]], [[90, 46], [94, 30]], [[95, 23], [97, 11]],
  [[48, 69], [46, 54]], [[50, 49], [57, 62]], [[65, 69], [67, 54]], [[65, 49], [60, 62]],
  [[42, 122], [27, 104]], [[26, 97], [42, 91]], [[49, 90], [60, 90]],
]

/** A skeleton arm throwing the horns, 120 by 230, wrist up. */
export function HornsHand() {
  return (
    <g>
      <Bone from={[52, 240]} to={[53, 142]} width={11} />
      <Bone from={[69, 240]} to={[68, 142]} width={9} />
      {[[49, 130], [60, 128], [71, 130]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="6.5" fill="currentColor" />)}
      {PALM.map(([from, to]) => <Bone key={`${from}`} from={from} to={to} />)}
      {HORNS.map(([from, to]) => <Bone key={`${from}`} from={from} to={to} width={6.6} />)}
    </g>
  )
}

/** A skeleton arm holding a microphone, 200 by 300. */
export function MicHand() {
  const grip = [128, 143, 158, 172]
  return (
    <g>
      <Bone from={[104, 310]} to={[102, 208]} width={14} />
      <Bone from={[126, 310]} to={[122, 208]} width={11} />
      {[[98, 196], [112, 194], [125, 197]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="8" fill="currentColor" />)}
      <g transform="rotate(14 104 110)">
        <path d="M84 86h40l-7 128a13 13 0 0 1-26 0Z" fill="var(--art-dark)" stroke="var(--art-two)" strokeWidth="4" strokeLinejoin="round" />
        <rect x="80" y="74" width="48" height="14" rx="5" fill="var(--art-two)" />
        <circle cx="104" cy="42" r="36" fill="var(--art-dark)" stroke="var(--art-one)" strokeWidth="5" />
        <g stroke="var(--art-one)" strokeWidth="2.5" fill="none" opacity=".8">
          <path d="M71 30h66M68 44h72M72 58h64" /><path d="M88 11c-9 20-9 42 0 63M104 7v70M120 11c9 20 9 42 0 63" />
        </g>
      </g>
      {grip.map((y, i) => (
        <g key={y}>
          <Bone from={[137 - i * 2, y + 6]} to={[112 - i * 2, y]} width={10} />
          <Bone from={[103 - i * 2, y - 1]} to={[82 - i, y + 5]} width={9} />
        </g>
      ))}
      <Bone from={[122, 190]} to={[142, 158]} width={10} />
      <Bone from={[142, 148]} to={[122, 118]} width={9} />
    </g>
  )
}
