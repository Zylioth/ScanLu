import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Order } from '../lib/types'
import { playGuestChime, vibrate, VIBRATE_READY } from '../lib/audio'
import { useMediaQuery } from '../lib/hooks'
import { Ticket } from './Ticket'
import { SlideToConfirm } from './SlideToConfirm'
import { cx } from './ui'

type Phase = 'shake' | 'tear' | 'settled'

/**
 * The one big moment (design.md §5.5): shake, tear along the perforation, then
 * the torn stub settles into the READY card. Sound, vibration and the title
 * blink run until the guest acts. Reduced motion skips straight to the card.
 */
export function ReadyAlert({
  order,
  eventName,
  freeMode,
  onCollected,
  onDismiss,
  busy,
}: {
  order: Order
  eventName: string
  freeMode: boolean
  onCollected: () => void
  onDismiss: () => void
  busy: boolean
}) {
  const { t } = useTranslation()
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [phase, setPhase] = useState<Phase>(reducedMotion ? 'settled' : 'shake')
  const [replayKey, setReplayKey] = useState(0)
  const repeatCount = useRef(0)

  useEffect(() => {
    if (replayKey === 0 && reducedMotion) {
      setPhase('settled')
      return
    }
    if (reducedMotion) {
      setPhase('settled')
      return
    }
    setPhase('shake')
    const toTear = window.setTimeout(() => setPhase('tear'), 250)
    const toSettled = window.setTimeout(() => setPhase('settled'), 1100)
    return () => {
      window.clearTimeout(toTear)
      window.clearTimeout(toSettled)
    }
  }, [replayKey, reducedMotion])

  // Sound, haptics and the title blink keep going until this unmounts.
  useEffect(() => {
    const originalTitle = document.title
    let cancelled = false
    let timeoutId = 0
    const blinkId = window.setInterval(() => {
      document.title =
        document.title.startsWith('🔔') ? originalTitle : `🔔 ${t('ticket.ready')}`
    }, 900)

    const ring = () => {
      if (cancelled) return
      playGuestChime()
      void vibrate(VIBRATE_READY)
      repeatCount.current += 1
      const nextDelay = repeatCount.current >= 10 ? 15000 : 4000
      timeoutId = window.setTimeout(ring, nextDelay)
    }
    ring()

    return () => {
      cancelled = true
      window.clearTimeout(timeoutId)
      window.clearInterval(blinkId)
      document.title = originalTitle
    }
  }, [t])

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-brand-500 text-cocoa-900"
      role="alertdialog"
      aria-live="assertive"
      aria-label={`${t('ticket.ready')} ${order.display_number}`}
    >
      <p className="sr-only">{`${t('ticket.ready')} ${order.display_number}`}</p>
      <div className="flex min-h-full items-center justify-center px-5 py-6">
        {phase !== 'settled' ? (
          <div className={cx('relative w-full max-w-[360px]', phase === 'shake' && 'tear-shake')}>
            <div className={phase === 'tear' ? 'tear-top' : undefined}>
              <Ticket order={order} eventName={eventName} freeMode={freeMode} split="top" />
            </div>
            <div className={phase === 'tear' ? 'tear-bottom' : undefined}>
              <Ticket order={order} eventName={eventName} freeMode={freeMode} split="bottom" />
            </div>
          </div>
        ) : (
          <div className="ready-card w-full max-w-[360px]">
            <h2 className="text-[2.75rem] leading-[0.98] font-extrabold tracking-[-0.035em]">{t('ticket.ready')}</h2>
            <p className="mt-2 text-[1.0625rem] font-bold">{t('ticket.readyBody')}</p>
            <Ticket className="mt-5" order={order} eventName={eventName} freeMode={freeMode} />

            <div className="mt-6">
              <SlideToConfirm
                label={t('ticket.slide')}
                ariaLabel={t('ticket.slideAria')}
                alternativeLabel={t('ticket.confirmButton')}
                onComplete={onCollected}
                disabled={busy}
                tone="onDark"
              />
            </div>

            <div className="mt-1 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  repeatCount.current = 0
                  setReplayKey((k) => k + 1)
                }}
                className="min-h-11 rounded-[var(--radius-md)] px-3 text-sm font-bold underline underline-offset-4 hover:bg-black/10"
              >
                {t('ticket.replay')}
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="min-h-11 rounded-[var(--radius-md)] px-3 text-sm font-bold underline underline-offset-4 hover:bg-black/10"
              >
                {t('ticket.later')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
