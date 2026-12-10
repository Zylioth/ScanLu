import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useMenu, usePublicStatus } from '../lib/hooks'
import { cartCupCount, useCart } from '../lib/store'
import { getBackend } from '../lib/backend'
import { describeOrderError } from '../lib/errors'
import { unlockAudio } from '../lib/audio'
import { formatMoney } from '../lib/format'
import { Banner, Button, Field, Stepper, cx } from '../components/ui'

export function CartPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const menu = useMenu()
  const status = usePublicStatus()
  const cart = useCart()

  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)

  const cups = cartCupCount(cart.lines)
  const maxPerOrder = status.data?.max_cups_per_order ?? 2
  const freeMode = status.data?.free_mode ?? false
  const ordersOpen = status.data?.orders_open ?? true

  const rows = useMemo(() => {
    const items = menu.data?.items ?? []
    const groups = menu.data?.groups ?? []
    return cart.lines.map((line) => {
      const item = items.find((i) => i.id === line.menuItemId)
      const modifiers = line.optionIds
        .map((optionId) => {
          for (const group of groups) {
            const option = group.options.find((o) => o.id === optionId)
            if (option) {
              return {
                group: i18n.language === 'ms' ? group.name_ms : group.name_en,
                label: i18n.language === 'ms' ? option.name_ms : option.name_en,
              }
            }
          }
          return null
        })
        .filter((value): value is { group: string; label: string } => value !== null)
      return {
        line,
        name: item ? (i18n.language === 'ms' ? item.name_ms : item.name_en) : 'Drink',
        image: item?.image_url ?? null,
        modifiers,
      }
    })
  }, [cart.lines, menu.data, i18n.language])

  const total = cart.lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0)

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [])

  const placeOrder = async () => {
    setError(null)
    setNameError(null)

    if (status.data?.require_name && cart.customerName.trim().length === 0) {
      setNameError(t('error.NAME_REQUIRED'))
      return
    }

    // Silent audio unlock, timed to the user gesture (system.md §9.1).
    void unlockAudio()

    setSubmitting(true)
    try {
      const backend = await getBackend()
      const result = await backend.placeOrder({
        customer_name: cart.customerName.trim(),
        note: cart.note.trim() || undefined,
        items: cart.lines.map((line) => ({
          menu_item_id: line.menuItemId,
          qty: line.qty,
          modifier_option_ids: line.optionIds,
        })),
      })
      cart.clear()
      navigate(`/ticket/${result.order_id}`, { replace: true })
    } catch (caught) {
      setError(describeOrderError(caught, t, { maxCupsPerOrder: maxPerOrder }))
    } finally {
      setSubmitting(false)
    }
  }

  if (!menu.loading && cart.lines.length === 0) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
        <p className="font-mono text-7xl leading-none font-medium tracking-[-0.06em] text-ink-muted/50" aria-hidden="true">
          0
        </p>
        <div>
          <h1 className="text-3xl text-ink">{t('cart.empty')}</h1>
          <p className="mt-1 text-sm text-ink-muted">{t('cart.emptyBody')}</p>
        </div>
        <Button variant="accent" onClick={() => navigate('/menu')}>
          {t('cart.backToMenu')}
        </Button>
      </div>
    )
  }

  const overLimit = cups > maxPerOrder
  const left =
    status.data?.person_remaining !== null && status.data?.person_remaining !== undefined
      ? Math.max(0, status.data.person_remaining - cups)
      : null

  return (
    <div className="min-h-dvh bg-canvas pb-[calc(11rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 flex items-center gap-1 bg-cocoa-900 px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 text-white">
        <Link
          to="/menu"
          aria-label={t('cart.backToMenu')}
          className="grid size-11 place-items-center rounded-[var(--radius-md)] hover:bg-white/10"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
        <h1 className="flex-1 text-[1.375rem] font-extrabold tracking-[-0.02em]">{t('cart.title')}</h1>
        <span className="pr-2 font-mono text-[0.8125rem] text-white/75">
          {cups} / {maxPerOrder}
        </span>
      </header>

      <main className="mx-auto w-full max-w-md space-y-5 px-4 pt-4">
        {!ordersOpen ? (
          <Banner tone="danger">{status.data?.banner || t('menu.pausedBody')}</Banner>
        ) : null}

        <div>
          <ul className="rounded-t-[var(--radius-sm)] bg-panel px-4 py-1">
            {rows.map(({ line, name, image, modifiers }) => (
              <li
                key={line.key}
                className="flex items-center gap-2 border-b-[1.5px] border-dotted border-hairline py-3 last:border-b-0"
              >
                {image ? (
                  <img src={image} alt="" width={1200} height={900} className="size-12 shrink-0 rounded-[var(--radius-sm)] object-cover" />
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="text-[1.0625rem] leading-tight font-extrabold text-ink">{name}</p>
                  {modifiers.length > 0 ? (
                    <p className="mt-0.5 text-[0.8125rem] leading-snug text-ink-muted">
                      {modifiers.map((m) => m.label).join(', ')}
                    </p>
                  ) : null}
                  <div className="mt-1 flex items-center gap-3">
                    {!freeMode ? (
                      <span className="tnum font-mono text-sm font-medium text-ink">
                        {formatMoney(line.unitPrice * line.qty)}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => cart.removeLine(line.key)}
                      aria-label={t('cart.removeNamed', { name })}
                      className="-my-2 min-h-11 text-sm font-bold text-ink-muted underline underline-offset-4 hover:text-danger"
                    >
                      {t('cart.remove')}
                    </button>
                  </div>
                </div>
                <Stepper
                  value={line.qty}
                  min={1}
                  max={maxPerOrder}
                  onChange={(next) => cart.setQty(line.key, next)}
                  labelIncrease={t('cart.increase')}
                  labelDecrease={t('cart.decrease')}
                />
              </li>
            ))}
          </ul>
          <div className="ticket-edge" aria-hidden="true" />
        </div>

        <Field
          label={t('cart.name')}
          hint={t('cart.nameHint')}
          placeholder={t('cart.namePlaceholder')}
          value={cart.customerName}
          onChange={(event) => cart.setCustomerName(event.target.value.slice(0, 20))}
          maxLength={20}
          autoComplete="given-name"
          error={nameError ?? undefined}
        />

        <Field
          label={t('cart.note')}
          placeholder={t('cart.notePlaceholder')}
          value={cart.note}
          onChange={(event) => cart.setNote(event.target.value.slice(0, 140))}
          maxLength={140}
        />

        {error ? (
          <div role="alert" className="rounded-[var(--radius-md)] bg-danger/10 px-3.5 py-3 text-sm font-bold text-danger">
            {error}
          </div>
        ) : null}
      </main>

      <div
        className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-md border-t-2 border-ink bg-panel px-4 pt-3"
        style={{ paddingBottom: 'calc(0.9rem + env(safe-area-inset-bottom))' }}
      >
        {overLimit ? (
          <p className="mb-3 rounded-[var(--radius-md)] bg-gold-100 px-3 py-2 text-sm font-bold text-cocoa-900">
            {t('cart.limitPerOrder', { count: maxPerOrder })}
          </p>
        ) : null}
        <p className="mb-2.5 text-[0.8125rem] leading-snug text-ink-muted">
          {freeMode ? t('cart.free') : t('cart.payAtCounter')}
          {left !== null ? ` ${t('cart.limitLeft', { count: left })}` : ''}
        </p>
        <div className="flex items-center gap-4">
          <div>
            <p className="text-[0.8125rem] text-ink-muted">{t('cart.total')}</p>
            <p className={cx('tnum font-mono text-[1.625rem] leading-none font-medium tracking-[-0.03em] text-ink', freeMode && 'text-lg')}>
              {freeMode ? t('menu.free') : formatMoney(total)}
            </p>
          </div>
          <Button
            variant="accent"
            size="lg"
            className="flex-1"
            loading={submitting}
            disabled={!ordersOpen || cups === 0}
            onClick={() => void placeOrder()}
          >
            {submitting ? t('cart.placing') : t('cart.placeOrder')}
          </Button>
        </div>
      </div>
    </div>
  )
}
