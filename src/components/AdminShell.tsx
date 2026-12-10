import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { BellRing, BellOff, ExternalLink, LogOut, Moon, Sun, WifiOff } from 'lucide-react'
import { getBackend, isDemoMode } from '../lib/backend'
import { useAdminOrders, useNow, useSettings } from '../lib/hooks'
import { isAudioMuted, isAudioUnlocked, playAdminChime, setAudioMuted, unlockAudio } from '../lib/audio'
import { useTheme } from '../lib/theme'
import { APP_NAME } from '../lib/brand'
import { Chip, Skeleton, cx } from '../components/ui'

const NAV = [
  { to: '/admin', labelKey: 'admin.board' },
  { to: '/admin/new-order', labelKey: 'admin.newOrder' },
  { to: '/admin/stats', labelKey: 'admin.stats' },
  { to: '/admin/menu', labelKey: 'admin.menu' },
  { to: '/admin/modifiers', labelKey: 'admin.modifiers' },
  { to: '/admin/ingredients', labelKey: 'admin.ingredients' },
  { to: '/admin/qr', labelKey: 'admin.qr' },
  { to: '/admin/settings', labelKey: 'admin.settings' },
]

export function AdminGate() {
  const [state, setState] = useState<'checking' | 'allowed' | 'denied'>('checking')
  const location = useLocation()

  useEffect(() => {
    let alive = true
    void (async () => {
      const backend = await getBackend()
      const admin = await backend.isAdmin()
      if (alive) setState(admin ? 'allowed' : 'denied')
    })()
    return () => {
      alive = false
    }
  }, [location.pathname])

  if (state === 'checking') {
    return (
      <div className="mx-auto max-w-md space-y-3 p-6">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  if (state === 'denied') {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />
  }
  return <Outlet />
}

function cupsIn(orders: { items: { qty: number }[]; status: string; placed_at: string }[], from: number) {
  return orders
    .filter((o) => o.status !== 'cancelled' && new Date(o.placed_at).getTime() >= from)
    .reduce((sum, o) => sum + o.items.reduce((n, i) => n + i.qty, 0), 0)
}

export function AdminShell() {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const orders = useAdminOrders()
  const settings = useSettings()
  const now = useNow(5000)
  const [theme, setTheme] = useTheme()
  const [audioOn, setAudioOn] = useState(() => isAudioUnlocked())
  const [muted, setMuted] = useState(() => isAudioMuted())
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const all = orders.data ?? []
  const active = all.filter((o) => o.status === 'placed' || o.status === 'preparing' || o.status === 'ready')
  const queueCups = active.reduce((sum, o) => sum + o.items.reduce((n, i) => n + i.qty, 0), 0)
  const thisHour = cupsIn(all, now - 3600_000)
  const cap = settings.data?.max_cups_per_hour ?? null
  const paused = settings.data ? !settings.data.orders_open : false
  // None of these paths prefix each other, so the order is only for reading.
  // The bare /admin board falls through to its own title.
  const PAGE_TITLES: Array<[path: string, labelKey: string]> = [
    ['/admin/modifiers', 'admin.modifiers'],
    ['/admin/ingredients', 'admin.ingredients'],
    ['/admin/settings', 'admin.settings'],
    ['/admin/new-order', 'admin.newOrder'],
    ['/admin/stats', 'admin.stats'],
    ['/admin/menu', 'admin.menu'],
    ['/admin/qr', 'admin.qr'],
  ]
  const titleKey = PAGE_TITLES.find(([path]) => location.pathname.startsWith(path))?.[1] ?? 'admin.title'
  const title = t(titleKey)

  const togglePause = async () => {
    const backend = await getBackend()
    await backend.updateSettings({ orders_open: paused })
    settings.refresh()
  }

  const iconButton =
    'grid size-11 shrink-0 max-[380px]:size-9 place-items-center rounded-[var(--radius-md)] text-white/85 hover:bg-white/12 hover:text-white'

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="no-print sticky top-0 z-30 bg-cocoa-900 text-white">
        <div className="flex flex-wrap items-center gap-x-4 px-5 max-md:gap-y-0">
          <span className="shrink-0 py-3 text-2xl font-extrabold tracking-[-0.03em] max-md:flex-1">{APP_NAME}</span>
          <nav
            aria-label={t('admin.title')}
            className="scrollbar-none -mx-1 flex min-w-0 items-center gap-0.5 overflow-x-auto px-1 md:flex-1 max-md:order-last max-md:w-full"
          >
            {NAV.map(({ to, labelKey }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/admin'}
                className={({ isActive }) =>
                  cx(
                    'flex min-h-11 shrink-0 items-center rounded-[var(--radius-md)] px-3 text-sm whitespace-nowrap',
                    isActive ? 'bg-white font-bold text-cocoa-900' : 'font-medium text-white/80 hover:bg-white/12 hover:text-white',
                  )
                }
              >
                {t(labelKey)}
              </NavLink>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-0.5">
            {!audioOn ? (
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    const ok = await unlockAudio()
                    setAudioOn(ok)
                    if (ok) playAdminChime()
                  })()
                }}
                aria-label={t('admin.enableSound')}
                title={t('admin.enableSound')}
                className={cx(iconButton, 'relative')}
              >
                <BellOff className="size-5" aria-hidden="true" />
                <span className="absolute top-2.5 right-2.5 size-2 bg-brand-500" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const next = !muted
                  setAudioMuted(next)
                  setMuted(next)
                  // Unmuting is also the chance to prove the sound works.
                  if (!next) {
                    void unlockAudio().then((ok) => {
                      setAudioOn(ok)
                      if (ok) playAdminChime()
                    })
                  }
                }}
                aria-pressed={muted}
                aria-label={muted ? t('admin.soundOff') : t('admin.soundOn')}
                title={muted ? t('admin.soundOff') : t('admin.soundOn')}
                className={iconButton}
              >
                {muted ? <BellOff className="size-5" aria-hidden="true" /> : <BellRing className="size-5" aria-hidden="true" />}
              </button>
            )}
            <Link to="/menu" target="_blank" rel="noreferrer" aria-label={t('admin.guestView')} title={t('admin.guestView')} className={iconButton}>
              <ExternalLink className="size-5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
              className={iconButton}
            >
              {theme === 'dark' ? <Sun className="size-5" aria-hidden="true" /> : <Moon className="size-5" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  const backend = await getBackend()
                  await backend.signOutAdmin()
                  // Through the router, so the /ScanLu/ base is respected. A raw
                  // location.assign('/admin/login') goes to the domain root and
                  // lands the host on the guest menu.
                  navigate('/admin/login', { replace: true })
                })()
              }}
              aria-label={t('admin.signOut')}
              title={t('admin.signOut')}
              className={iconButton}
            >
              <LogOut className="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void togglePause()}
              aria-pressed={paused}
              className={cx(
                'ml-2 min-h-11 rounded-[var(--radius-md)] px-4 text-sm max-[380px]:ml-1 max-[380px]:px-2.5 max-[380px]:text-xs font-extrabold whitespace-nowrap transition-colors',
                paused ? 'bg-white text-cocoa-900 hover:bg-white/90' : 'bg-brand-500 text-cocoa-900 hover:brightness-95',
              )}
            >
              {paused ? t('admin.resume') : t('admin.pause')}
            </button>
          </div>
        </div>
        {isDemoMode ? (
          <p className="bg-gold-100 px-5 py-1 text-xs font-medium text-cocoa-900">{t('admin.demoBadge')}</p>
        ) : null}
      </header>

      {paused ? (
        <div className="no-print flex items-center gap-2 bg-brand-500 px-5 py-2 text-sm font-bold text-cocoa-900">
          <BellOff className="size-4" aria-hidden="true" />
          {t('admin.paused')}
        </div>
      ) : null}

      <div className="no-print flex flex-wrap items-end justify-between gap-x-6 gap-y-2 px-5 pt-5 pb-3">
        <h1 className="text-[1.875rem] leading-none font-extrabold tracking-[-0.03em] text-ink">{title}</h1>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[0.8125rem] text-ink-muted">
          {!online ? (
            <Chip tone="danger" icon={<WifiOff className="size-3.5" aria-hidden="true" />}>
              {t('admin.disconnected')}
            </Chip>
          ) : null}
          <span className="tnum">{t('admin.queue', { count: queueCups })}</span>
          <span className="tnum">
            {cap === null ? t('admin.today', { used: thisHour }) : t('admin.thisHour', { used: thisHour, cap })}
          </span>
        </div>
      </div>

      <main className="min-h-0 flex-1">
        <Outlet />
      </main>
    </div>
  )
}
