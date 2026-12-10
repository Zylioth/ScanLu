import { useTranslation } from 'react-i18next'
import type { Order, OrderStatus } from '../lib/types'
import { formatMoney, minutesUntil } from '../lib/format'
import { cx } from './ui'

const STEPS: Array<{ status: Exclude<OrderStatus, 'cancelled'>; key: string }> = [
  { status: 'placed', key: 'ticket.statusPlaced' },
  { status: 'preparing', key: 'ticket.statusPreparing' },
  { status: 'ready', key: 'ticket.statusReady' },
]

const ORDER_OF: Record<Exclude<OrderStatus, 'cancelled'>, number> = {
  placed: 0,
  preparing: 1,
  ready: 2,
  collected: 3,
}

/** Placed, making, ready: filled squares joined by a line, like a progress rail. */
export function StatusStepper({ status }: { status: OrderStatus }) {
  const { t } = useTranslation()
  const activeIndex = status === 'cancelled' ? -1 : ORDER_OF[status]
  return (
    <ol className="flex items-center gap-2 font-mono text-[0.8125rem]" aria-label={t('ticket.yourNumber')}>
      {STEPS.map((step, index) => {
        const reached = activeIndex >= index
        const current = activeIndex === index
        return (
          <li key={step.status} className="flex flex-1 items-center gap-2 last:flex-none">
            <span
              className={cx('size-3.5 shrink-0 border-2 border-cocoa-900', reached && 'bg-cocoa-900')}
              aria-hidden="true"
            />
            <span className={cx(current ? 'font-medium text-cocoa-900' : 'text-cocoa-600')}>
              {t(step.key)}
            </span>
            {index < STEPS.length - 1 ? (
              <span
                className={cx('h-0.5 flex-1', activeIndex > index ? 'bg-cocoa-900' : 'bg-line')}
                aria-hidden="true"
              />
            ) : null}
            {current && status !== 'ready' ? <span className="sr-only">{t('ticket.etaSoon')}</span> : null}
          </li>
        )
      })}
    </ol>
  )
}

function placedTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
}

/**
 * The docket. `split` renders only one half so the ready animation can tear the
 * real component apart instead of a hand-drawn lookalike.
 */
export function Ticket({
  order,
  eventName,
  freeMode,
  split,
  className,
}: {
  order: Order
  eventName: string
  freeMode: boolean
  split?: 'top' | 'bottom'
  className?: string
}) {
  const { t } = useTranslation()
  const eta = minutesUntil(order.estimated_ready_at)
  const cancelled = order.status === 'cancelled'

  const numberBlock = (
    <>
      <div className="flex items-baseline justify-between gap-3 font-mono text-[0.8125rem] text-cocoa-600">
        <span className="truncate">{eventName}</span>
        <span className="tnum shrink-0">{placedTime(order.placed_at)}</span>
      </div>
      <p className="ticket-number mt-3 text-cocoa-900">{order.display_number}</p>
      <p className="mt-3 text-[1.375rem] leading-tight font-extrabold tracking-[-0.02em]">
        {t('ticket.hello', { name: order.customer_name })}
      </p>
    </>
  )

  const itemsBlock = (
    <>
      <ul>
        {order.items.map((line) => (
          <li key={line.id} className="border-t-[1.5px] border-dotted border-line py-2.5 first:mt-4">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-[0.9375rem]">{line.qty}x</span>
              <span className="text-base font-bold text-cocoa-900">{line.name_en}</span>
              <span className="mb-1 min-w-3 flex-1 self-end border-b-[1.5px] border-dotted border-line" aria-hidden="true" />
              {!freeMode ? (
                <span className="tnum shrink-0 font-mono text-[0.9375rem]">
                  {formatMoney(line.line_total)}
                </span>
              ) : null}
            </div>
            {line.modifiers.length > 0 ? (
              <p className="mt-0.5 text-[0.8125rem] leading-snug text-cocoa-600">
                {line.modifiers.map((m) => m.option_en).join(', ')}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {order.note ? (
        <p className="mt-1 rounded-[var(--radius-sm)] bg-gold-100 px-2.5 py-1.5 text-[0.8125rem] text-cocoa-900">
          <span className="font-bold">{t('admin.note')}: </span>
          {order.note}
        </p>
      ) : null}
    </>
  )

  const statusBlock = (
    <div className="mt-3 space-y-3">
      {!freeMode ? (
        <div className="flex items-baseline justify-between border-t-2 border-cocoa-900 pt-2">
          <span className="text-lg font-extrabold">{t('cart.total')}</span>
          <span className="tnum font-mono text-lg font-medium">{formatMoney(order.total)}</span>
        </div>
      ) : null}
      {cancelled ? (
        <p className="text-sm font-bold text-paper-danger">{t('ticket.cancelled')}</p>
      ) : (
        <>
          <StatusStepper status={order.status} />
          {order.status === 'preparing' ? (
            <p className="font-mono text-[0.8125rem] text-cocoa-600">
              {eta > 1 ? t('ticket.eta', { count: eta }) : t('ticket.etaSoon')}
            </p>
          ) : null}
        </>
      )}
      <div className="ticket-barcode" aria-hidden="true" />
    </div>
  )

  if (split === 'top') {
    return (
      <div className={cx('ticket', className)}>
        <div className="ticket-paper pb-5">{numberBlock}</div>
        <div className="ticket-edge" aria-hidden="true" />
      </div>
    )
  }

  if (split === 'bottom') {
    return (
      <div className={cx('ticket', className)}>
        <div className="ticket-edge-top" aria-hidden="true" />
        <div className="ticket-paper ticket-paper-bottom pt-1">
          {itemsBlock}
          {statusBlock}
        </div>
      </div>
    )
  }

  return (
    <article
      className={cx('ticket', order.status === 'preparing' && 'is-preparing', className)}
      aria-label={`${t('ticket.yourNumber')} ${order.display_number}`}
    >
      <div className="ticket-paper">
        {numberBlock}
        {itemsBlock}
        {statusBlock}
      </div>
      <div className="ticket-edge" aria-hidden="true" />
    </article>
  )
}
