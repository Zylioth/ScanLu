import {
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import { Minus, Plus, X } from 'lucide-react'

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

/* -------------------------------------------------------------------------- */
/* Button                                                                      */
/* -------------------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'gold'
type ButtonSize = 'sm' | 'md' | 'lg'

const accentClass = 'bg-brand-500 text-cocoa-900 hover:brightness-95 active:brightness-90'

const variantClass: Record<ButtonVariant, string> = {
  // Ink: the ordinary action. The faint ring keeps it visible on the dark theme.
  primary: 'bg-brand-700 text-cream-50 ring-1 ring-ink/25 hover:bg-brand-800 active:bg-brand-900',
  // Signal orange: the one action a screen is for (Place order, Add to order).
  accent: accentClass,
  secondary: 'border-[1.5px] border-ink text-ink bg-transparent hover:bg-ink/6 active:bg-ink/10',
  gold: accentClass,
  ghost: 'text-ink bg-transparent hover:bg-ink/6 active:bg-ink/10',
  danger: 'bg-danger text-white hover:brightness-95 active:brightness-90',
}

const sizeClass: Record<ButtonSize, string> = {
  sm: 'h-10 px-3.5 text-sm gap-1.5 rounded-[var(--radius-md)]',
  md: 'h-12 px-5 text-base gap-2 rounded-[var(--radius-md)]',
  lg: 'h-14 px-6 text-lg gap-2.5 rounded-[var(--radius-md)]',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  loading?: boolean
  children: ReactNode
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth,
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center font-extrabold tracking-[-0.01em] transition-[background-color,transform,filter] duration-150',
        'active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100',
        variantClass[variant],
        sizeClass[size],
        fullWidth && 'w-full',
        className,
      )}
    >
      {loading ? <Spinner className="size-4" /> : null}
      {children}
    </button>
  )
}

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={cx(
        'inline-block animate-spin rounded-full border-2 border-current border-t-transparent',
        className ?? 'size-4',
      )}
    />
  )
}

/* -------------------------------------------------------------------------- */
/* Chips                                                                       */
/* -------------------------------------------------------------------------- */

type ChipTone = 'neutral' | 'gold' | 'success' | 'warning' | 'danger' | 'info' | 'muted'

const toneClass: Record<ChipTone, string> = {
  neutral: 'bg-ink/6 text-ink',
  gold: 'bg-brand-500 text-cocoa-900',
  success: 'bg-success/14 text-success-ink',
  warning: 'bg-brand-500/22 text-warning-ink',
  danger: 'bg-danger/12 text-danger',
  info: 'bg-info/12 text-info-ink',
  muted: 'bg-ink/8 text-ink-muted',
}

export function Chip({
  tone = 'neutral',
  icon,
  children,
  className,
}: {
  tone?: ChipTone
  icon?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-[0.8125rem] font-bold whitespace-nowrap',
        toneClass[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/* Stepper                                                                     */
/* -------------------------------------------------------------------------- */

export function Stepper({
  value,
  min = 1,
  max = 99,
  onChange,
  labelIncrease,
  labelDecrease,
  size = 'md',
}: {
  value: number
  min?: number
  max?: number
  onChange: (next: number) => void
  labelIncrease: string
  labelDecrease: string
  size?: 'sm' | 'md'
}) {
  const btn = size === 'sm' ? 'size-10 rounded-[var(--radius-md)]' : 'size-11 rounded-[var(--radius-md)]'
  return (
    <div className="inline-flex items-center">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={labelDecrease}
        className={cx(
          'grid place-items-center border-[1.5px] border-ink text-ink transition-colors hover:bg-ink/6 active:bg-ink/10 disabled:border-hairline disabled:text-ink-muted/60',
          btn,
        )}
      >
        <Minus className="size-4" strokeWidth={2.5} aria-hidden="true" />
      </button>
      <span className="tnum min-w-9 text-center font-mono text-lg font-medium" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={value >= max}
        aria-label={labelIncrease}
        className={cx(
          'grid place-items-center bg-brand-700 text-cream-50 ring-1 ring-ink/25 transition-colors hover:bg-brand-800 active:bg-brand-900 disabled:bg-ink/15 disabled:text-ink-muted disabled:ring-0',
          btn,
        )}
      >
        <Plus className="size-4" strokeWidth={2.5} aria-hidden="true" />
      </button>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Skeletons                                                                   */
/* -------------------------------------------------------------------------- */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-[var(--radius-sm)] bg-ink/8', className)} />
}

/* -------------------------------------------------------------------------- */
/* Banner                                                                      */
/* -------------------------------------------------------------------------- */

export function Banner({
  tone = 'gold',
  icon,
  children,
}: {
  tone?: 'gold' | 'danger' | 'info'
  icon?: ReactNode
  children: ReactNode
}) {
  const bg =
    tone === 'gold'
      ? 'bg-brand-500 text-cocoa-900'
      : tone === 'danger'
        ? 'bg-danger/12 text-danger'
        : 'bg-info/12 text-info-ink'
  return (
    <div className={cx('flex items-start gap-2 px-4 py-2.5 text-sm font-medium', bg)} role="status">
      {icon}
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Sheet                                                                       */
/* -------------------------------------------------------------------------- */

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  // Parents pass a fresh arrow on every render. Holding it in a ref keeps the
  // effect below dependent on `open` alone, so typing in a sheet no longer
  // re-runs it and hands focus back to whatever was focused before it opened.
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    panel?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
      )
      if (focusables.length === 0) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = overflow
      previous?.focus?.()
    }
  }, [open])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-cocoa-900/62"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative max-h-[92dvh] overflow-y-auto rounded-t-[var(--radius-lg)] bg-panel shadow-[var(--shadow-lift)] outline-none"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="sticky top-0 z-10 border-b border-hairline bg-panel/95 backdrop-blur">
          {/* Own row, so the handle is centred on the sheet instead of being
              pushed around by the title and the close button. */}
          <div className="flex justify-center pt-2 sm:hidden" aria-hidden="true">
            <div className="h-1 w-11 rounded-full bg-hairline" />
          </div>
          <div className="flex items-center gap-3 px-4 pt-1 pb-3">
            <h2 id={titleId} className="min-w-0 flex-1 truncate text-2xl">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-md)] border-[1.5px] border-ink text-ink hover:bg-ink/6"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="px-4 pt-4 pb-6">{children}</div>
        {footer ? (
          <div
            className="sticky bottom-0 border-t border-hairline bg-panel/95 px-4 py-3 backdrop-blur"
            style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Fields                                                                      */
/* -------------------------------------------------------------------------- */

export function Field({
  label,
  hint,
  error,
  id,
  containerClassName,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string
  hint?: string
  error?: string
  containerClassName?: string
}) {
  const generatedId = useId()
  const fieldId = id ?? generatedId
  return (
    <div className={cx('space-y-1.5', containerClassName)}>
      <label htmlFor={fieldId} className="block text-sm font-extrabold text-ink">
        {label}
      </label>
      <input
        {...rest}
        id={fieldId}
        aria-describedby={hint || error ? `${fieldId}-hint` : undefined}
        aria-invalid={error ? true : undefined}
        className={cx(
          'h-13 w-full rounded-[var(--radius-md)] border-[1.5px] bg-panel px-3.5 text-base font-medium text-ink',
          'placeholder:text-ink-muted/70 focus:outline-none focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-focus',
          error ? 'border-brand-500 ring-2 ring-brand-500' : 'border-hairline',
        )}
      />
      {hint && !error ? (
        <p id={`${fieldId}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${fieldId}-hint`} className="text-sm font-bold text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (next: T) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-1.5">
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cx(
              'min-h-11 flex-1 rounded-[var(--radius-md)] border-[1.5px] px-3 py-2 text-sm font-bold transition-colors',
              active
                ? 'border-ink bg-brand-700 text-cream-50'
                : 'border-hairline bg-panel text-ink hover:border-ink',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
