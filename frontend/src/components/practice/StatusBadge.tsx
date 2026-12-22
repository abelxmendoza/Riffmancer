import { CAPABILITY_LABELS, type CapabilityStatus } from '../../workstation/types'

const TONE: Record<CapabilityStatus, string> = {
  'ready-locally': 'border-secondary/35 bg-secondary/10 text-secondary',
  'optional-not-installed': 'border-foreground/20 bg-foreground/5 text-foreground/65',
  'model-download-required': 'border-amber-400/35 bg-amber-400/10 text-amber-200',
  'processing-locally': 'border-primary/45 bg-primary/15 text-primary',
  'cloud-assisted': 'border-sky-400/35 bg-sky-400/10 text-sky-200',
  'external-service': 'border-violet-400/35 bg-violet-400/10 text-violet-200',
  experimental: 'border-orange-400/35 bg-orange-400/10 text-orange-200',
}

const DOT: Record<CapabilityStatus, string> = {
  'ready-locally': 'bg-secondary',
  'optional-not-installed': 'bg-foreground/40',
  'model-download-required': 'bg-amber-300',
  'processing-locally': 'bg-primary animate-pulse motion-reduce:animate-none',
  'cloud-assisted': 'bg-sky-300',
  'external-service': 'bg-violet-300',
  experimental: 'bg-orange-300',
}

export function StatusBadge({
  status,
  detail,
  className = '',
}: {
  status: CapabilityStatus
  detail?: string
  className?: string
}) {
  const label = CAPABILITY_LABELS[status]
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ${TONE[status]} ${className}`}
      title={detail ?? label}
    >
      <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[status]}`} />
      <span>{label}</span>
    </span>
  )
}
