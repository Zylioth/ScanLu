import type { ReactNode } from 'react'

/** Line illustrations in the docket palette: ink strokes, one orange accent. */
type Props = { className?: string }

function Frame({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

const STEAM = 'var(--color-brand-500)'

/** An empty cup on a saucer, for an empty cart. */
export function EmptyCupArt({ className }: Props) {
  return (
    <Frame className={className}>
      <path d="M30 52h50v22a22 22 0 0 1-22 22h-6a22 22 0 0 1-22-22V52Z" />
      <path d="M80 58h6a10 10 0 0 1 0 22h-8" />
      <path d="M24 106h62" />
      <path d="M44 40c-4-5 4-8 0-14M62 40c-4-5 4-8 0-14" stroke={STEAM} />
    </Frame>
  )
}

/** A blank menu card with a dashed line, for an empty menu. */
export function EmptyMenuArt({ className }: Props) {
  return (
    <Frame className={className}>
      <path d="M30 14h60v92l-8-6-7 6-8-6-7 6-8-6-7 6-8-6-7 6V14Z" />
      <path d="M42 36h36M42 52h36" strokeDasharray="2 7" />
      <path d="M42 68h18" stroke={STEAM} />
    </Frame>
  )
}

/** A bell with a small ring mark, for a quiet column on the host board. */
export function QuietBellArt({ className }: Props) {
  return (
    <Frame className={className}>
      <path d="M36 82V58a24 24 0 0 1 48 0v24l8 10H28l8-10Z" />
      <path d="M52 100a8 8 0 0 0 16 0" />
      <path d="M60 24v-6" stroke={STEAM} />
    </Frame>
  )
}

/** A cup under a pause bar, for paused ordering. */
export function PausedCupArt({ className }: Props) {
  return (
    <Frame className={className}>
      <path d="M26 56h50v22a22 22 0 0 1-22 22h-6a22 22 0 0 1-22-22V56Z" />
      <path d="M76 62h6a10 10 0 0 1 0 22h-8" />
      <path d="M92 20v26M104 20v26" strokeWidth="5" />
    </Frame>
  )
}
