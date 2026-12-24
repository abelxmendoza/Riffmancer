/** The skull from the full logo (`riffmancer-emblem`), without its lettering, for small places. */
export function BrandMark({ className = 'h-12 w-12' }: { className?: string }) {
  return <img src="/riffmancer-skull.webp" width={192} height={192} alt="" className={`emblem shrink-0 ${className}`} />
}
