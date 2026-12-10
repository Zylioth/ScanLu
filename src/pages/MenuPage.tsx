import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Info, Plus } from 'lucide-react'
import { useMenu, useMyActiveOrders, usePublicStatus } from '../lib/hooks'
import { cartCupCount, useCart } from '../lib/store'
import type { MenuItemView } from '../lib/types'
import { formatMoney } from '../lib/format'
import { Banner, Button, Chip, Skeleton, cx } from '../components/ui'
import { EmptyMenuArt, PausedCupArt } from '../components/Illustrations'
import { ItemSheet } from '../components/ItemSheet'
import { WelcomeCard } from '../components/WelcomeCard'
import { LanguageToggle } from '../components/LanguageToggle'
import { HostNotice } from '../components/HostNotice'
import { StatusChip } from '../components/StatusChip'

function MenuItemRow({
  item,
  freeMode,
  onOpen,
  disabled,
  remainingCups,
  maxPerOrder,
}: {
  item: MenuItemView
  freeMode: boolean
  onOpen: () => void
  disabled: boolean
  remainingCups: number | null
  maxPerOrder: number
}) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const name = language === 'ms' ? item.name_ms : item.name_en
  const description = language === 'ms' ? item.description_ms : item.description_en
  const soldOut = item.available_units !== null && item.available_units <= 0
  const lowStock = item.available_units !== null && item.available_units > 0 && item.available_units <= 3
  const limitReached = remainingCups !== null && remainingCups <= 0
  const blocked = soldOut || disabled || limitReached

  return (
    <li className="flex items-center gap-3 border-t-[1.5px] border-dotted border-hairline py-3">
      <button
        type="button"
        onClick={onOpen}
        disabled={blocked}
        // Text stays at full contrast when unavailable. The state is carried by
        // the missing add button and the chips, so nothing drops below WCAG AA.
        className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
      >
        {item.image_url ? (
          <img
            src={item.image_url}
            alt=""
            width={1200}
            height={900}
            loading="lazy"
            className={cx(
              'size-12 shrink-0 rounded-[var(--radius-sm)] object-cover',
              soldOut && 'grayscale opacity-70',
            )}
          />
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="text-lg leading-tight font-bold text-ink">{name}</span>
            {/* At a free event there is no price, so no leader and no chip: the
                name is all the row needs to say. */}
            {!freeMode ? (
              <>
                <span
                  className="mb-1 min-w-3 flex-1 self-end border-b-[1.5px] border-dotted border-hairline"
                  aria-hidden="true"
                />
                <span className="tnum shrink-0 font-mono text-[0.9375rem] font-medium text-ink">
                  {formatMoney(item.price)}
                </span>
              </>
            ) : null}
          </span>
          {description ? (
            <span className="mt-0.5 block truncate text-[0.8125rem] text-ink-muted">{description}</span>
          ) : null}
          {soldOut || lowStock || limitReached ? (
            <span className="mt-1.5 flex flex-wrap gap-1.5">
              {soldOut ? <Chip tone="muted">{t('menu.soldOut')}</Chip> : null}
              {lowStock && !soldOut ? (
                <Chip tone="warning">{t('menu.onlyLeft', { count: item.available_units })}</Chip>
              ) : null}
              {limitReached && !soldOut ? (
                <Chip tone="info">{t('cart.limitPerOrder', { count: maxPerOrder })}</Chip>
              ) : null}
            </span>
          ) : null}
        </span>
      </button>
      {!blocked ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={t('menu.addNamed', { name })}
          className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-md)] bg-brand-700 text-cream-50 ring-1 ring-ink/25 transition-colors hover:bg-brand-800 active:scale-95"
        >
          <Plus className="size-5" strokeWidth={2.5} aria-hidden="true" />
        </button>
      ) : null}
    </li>
  )
}

export function MenuPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const menu = useMenu()
  const status = usePublicStatus()
  const activeOrders = useMyActiveOrders()
  const cart = useCart()

  const [openItem, setOpenItem] = useState<MenuItemView | null>(null)
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map())

  const categories = menu.data?.categories ?? []
  const items = menu.data?.items ?? []
  const groups = menu.data?.groups ?? []
  const cups = cartCupCount(cart.lines)
  const ordersClosed = status.data ? !status.data.orders_open : false

  const itemsByCategory = useMemo(() => {
    const map = new Map<string, MenuItemView[]>()
    for (const category of categories) {
      map.set(
        category.id,
        items.filter((item) => item.category_id === category.id),
      )
    }
    return map
  }, [categories, items])

  useEffect(() => {
    if (categories.length === 0) return
    setActiveCategory((prev) => prev ?? categories[0].id)
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (visible?.target.id) {
          setActiveCategory(visible.target.id.replace('category-', ''))
        }
      },
      { rootMargin: '-120px 0px -60% 0px', threshold: 0 },
    )
    for (const element of sectionRefs.current.values()) observer.observe(element)
    return () => observer.disconnect()
  }, [categories, items.length])

  const primaryActive = activeOrders.data?.[0] ?? null
  const freeMode = status.data?.free_mode ?? false
  const cartTotal = cart.lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0)
  const name = (category: { name_en: string; name_ms: string }) =>
    i18n.language === 'ms' ? category.name_ms : category.name_en

  return (
    <div className="min-h-dvh bg-canvas pb-32">
      <header className="sticky top-0 z-30">
        <div className="flex items-center justify-between gap-3 bg-cocoa-900 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 text-white">
          <h1 className="min-w-0 truncate text-[1.625rem] leading-tight font-extrabold tracking-[-0.03em]">
            {status.data?.event_name ?? t('menu.title')}
          </h1>
          <LanguageToggle onDark />
        </div>
        {status.data && !ordersClosed ? (
          <div className="flex items-center justify-between gap-3 bg-brand-500 px-4 py-2.5 font-mono text-[0.8125rem] font-medium text-cocoa-900">
            <span>
              {status.data.queue_cups > 0
                ? t('menu.queue', { count: status.data.queue_cups })
                : t('ticket.etaSoon')}
            </span>
            <span>
              {status.data.wait_minutes > 0
                ? t('menu.wait', { count: status.data.wait_minutes })
                : t('ticket.etaSoon')}
            </span>
          </div>
        ) : null}
        {categories.length > 1 ? (
          <nav
            aria-label={t('menu.title')}
            className="scrollbar-none flex gap-2 overflow-x-auto bg-canvas px-4 pt-3 pb-2"
          >
            {categories.map((category) => {
              const active = activeCategory === category.id
              return (
                <button
                  key={category.id}
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => {
                    const element = sectionRefs.current.get(category.id)
                    element?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                  className={cx(
                    // 44px tall: this is the main way to move around the menu on
                    // a phone, and a thumb is not a cursor.
                    'min-h-11 shrink-0 rounded-[var(--radius-md)] px-4 text-[0.9375rem] font-bold whitespace-nowrap transition-colors',
                    active
                      ? 'bg-brand-700 text-cream-50 ring-1 ring-ink/25'
                      : 'border-[1.5px] border-ink text-ink hover:bg-ink/6',
                  )}
                >
                  {name(category)}
                </button>
              )
            })}
          </nav>
        ) : null}
      </header>

      <HostNotice />

      {!ordersClosed && status.data?.banner ? (
        <div className="mt-3">
          <Banner tone="gold" icon={<Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}>
            {status.data.banner}
          </Banner>
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-2xl px-4 pt-3 md:max-w-3xl">
        {primaryActive ? (
          <Link
            to={`/ticket/${primaryActive.id}`}
            className="mb-4 flex items-center gap-3 rounded-[var(--radius-sm)] bg-cocoa-900 p-3.5 text-white"
          >
            <div className="min-w-0 flex-1">
              <p className="font-mono text-xs text-white/75">{t('menu.yourTicket')}</p>
              <p className="tnum font-mono text-2xl leading-tight font-medium tracking-[-0.04em] text-brand-500">
                {primaryActive.display_number}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusChip status={primaryActive.status} className="bg-white text-cocoa-900" />
              <ArrowRight className="size-4" aria-hidden="true" />
            </div>
          </Link>
        ) : null}

        {ordersClosed ? (
          <section
            aria-live="polite"
            className="relative mb-4 rounded-[var(--radius-sm)] bg-brand-500 p-5 text-cocoa-900"
          >
            <PausedCupArt className="absolute top-4 right-4 size-16" />
            <h2 className="pr-16 text-[2.5rem] leading-none font-extrabold tracking-[-0.035em]">{t('menu.paused')}</h2>
            <p className="mt-3 text-lg leading-snug font-bold">{status.data?.banner || t('menu.pausedBody')}</p>
            <p className="mt-3 border-t-[1.5px] border-dotted border-cocoa-900 pt-2.5 text-sm font-medium">
              {t('menu.closedBrowse')}
            </p>
          </section>
        ) : null}

        {menu.loading && !menu.data ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="flex items-center gap-3 rounded-[var(--radius-sm)] bg-panel p-3">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
                <Skeleton className="size-11 shrink-0" />
              </div>
            ))}
          </div>
        ) : menu.error ? (
          <div className="rounded-[var(--radius-sm)] bg-panel p-6 text-center">
            <p className="font-bold text-ink">{t('error.NETWORK')}</p>
            <Button variant="secondary" className="mt-3" onClick={menu.refresh}>
              {t('common.retry')}
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-[var(--radius-sm)] border-2 border-dashed border-hairline bg-panel p-8 text-center">
            <EmptyMenuArt className="mx-auto mb-3 size-20 text-ink" />
            <p className="text-lg font-extrabold text-ink">{t('menu.emptyMenu')}</p>
            <p className="mt-1 text-sm text-ink-muted">{t('menu.emptyMenuBody')}</p>
          </div>
        ) : (
          <div className="space-y-6">
            {categories.map((category) => {
              const categoryItems = itemsByCategory.get(category.id) ?? []
              if (categoryItems.length === 0) return null
              return (
                <section
                  key={category.id}
                  id={`category-${category.id}`}
                  ref={(element) => {
                    if (element) sectionRefs.current.set(category.id, element)
                    else sectionRefs.current.delete(category.id)
                  }}
                  className="scroll-mt-40"
                >
                  <div
                    className={cx(
                      'rounded-t-[var(--radius-sm)] bg-panel px-4 pt-3',
                      ordersClosed && 'outline-2 -outline-offset-2 outline-dashed outline-ink-muted',
                    )}
                  >
                    <h2 className="font-mono text-[0.8125rem] font-normal tracking-normal text-ink-muted">
                      {name(category)}
                    </h2>
                    {/* Two columns only when there is room for two readable rows;
                        below that this is one full width list. */}
                    <ul className="md:grid md:grid-cols-2 md:gap-x-8">
                      {categoryItems.map((item) => (
                        <MenuItemRow
                          key={item.id}
                          item={item}
                          freeMode={freeMode}
                          onOpen={() => setOpenItem(item)}
                          disabled={ordersClosed}
                          remainingCups={status.data?.person_remaining ?? null}
                          maxPerOrder={status.data?.max_cups_per_order ?? 2}
                        />
                      ))}
                    </ul>
                  </div>
                  <div className="ticket-edge" aria-hidden="true" />
                </section>
              )
            })}
          </div>
        )}
      </main>

      {ordersClosed ? (
        <div className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-2xl px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:max-w-3xl">
          <div className="flex items-center justify-center gap-2.5 rounded-[var(--radius-md)] bg-cocoa-900 px-4 py-4 text-white">
            <span className="size-2.5 shrink-0 bg-brand-500" aria-hidden="true" />
            <p className="text-base font-bold">{t('menu.paused')}</p>
          </div>
        </div>
      ) : cups > 0 ? (
        <div
          className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-2xl px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:max-w-3xl"
          style={{ animation: 'ticket-in 320ms var(--ease-spring) both' }}
        >
          <button
            type="button"
            onClick={() => navigate('/cart')}
            className="flex h-15 w-full items-center justify-between gap-3 rounded-[var(--radius-md)] bg-brand-500 px-5 text-cocoa-900 shadow-[var(--shadow-lift)] transition-transform active:scale-[0.99]"
          >
            <span className="text-[1.0625rem] font-extrabold">
              {t('menu.viewOrder', { count: cups })}
              <span className="sr-only"> {t('menu.viewOrderAction')}</span>
            </span>
            {!freeMode ? (
              <span className="tnum font-mono text-[1.0625rem] font-medium">{formatMoney(cartTotal)}</span>
            ) : null}
          </button>
        </div>
      ) : null}

      <ItemSheet
        item={openItem}
        groups={groups}
        open={openItem !== null}
        onClose={() => setOpenItem(null)}
        freeMode={freeMode}
        maxQty={status.data?.max_cups_per_order ?? 2}
        remainingCups={status.data?.person_remaining ?? null}
        onAdd={({ qty, optionIds, unitPrice }) => {
          if (!openItem) return
          cart.addLine({ menuItemId: openItem.id, qty, optionIds, unitPrice })
        }}
      />

      <WelcomeCard />
    </div>
  )
}
