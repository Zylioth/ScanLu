import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { getBackend, isDemoMode } from '../../lib/backend'
import { APP_NAME } from '../../lib/brand'
import { DEMO_PASSCODE_HINT } from '../../lib/localBackend'
import { Button, Field } from '../../components/ui'
import { EmptyCupArt } from '../../components/Illustrations'
import { LanguageToggle } from '../../components/LanguageToggle'

// Typed once per device, then filled in for the next shift. It is only an
// address for a convenient form, never a credential.
const EMAIL_KEY = 'ohpos.admin.email'

function rememberedEmail(): string {
  try {
    return localStorage.getItem(EMAIL_KEY) ?? ''
  } catch {
    return ''
  }
}

function rememberEmail(email: string): void {
  try {
    localStorage.setItem(EMAIL_KEY, email)
  } catch {
    /* private mode: the field just stays empty next time */
  }
}

export function AdminLogin() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [email, setEmail] = useState(rememberedEmail)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const knownEmail = isDemoMode ? '' : email.trim()
  const focusPasswordFirst = knownEmail.length > 0

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const backend = await getBackend()
      const ok = await backend.signInAdmin(isDemoMode ? '' : email, password)
      if (!ok) {
        setError(isDemoMode ? t('admin.wrongPasscode') : t('admin.wrongCredentials'))
        return
      }
      // Signing in proves the account exists. Being on the admin list is a
      // separate question, and the answer has to be a sentence, not a redirect
      // loop back to this screen.
      if (!(await backend.isAdmin())) {
        await backend.signOutAdmin()
        setError(t('admin.notAdmin'))
        return
      }
      if (!isDemoMode) rememberEmail(email.trim())
      navigate('/admin', { replace: true })
    } catch {
      setError(t('error.NETWORK'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-dvh bg-canvas md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="flex items-center justify-between gap-4 bg-ink px-6 py-5 text-white md:flex-col md:items-start md:justify-between md:p-10">
        <div>
          <p className="text-3xl leading-none font-extrabold tracking-[-0.03em] md:text-6xl">{APP_NAME}</p>
          <p className="mt-2 hidden max-w-[16rem] text-sm text-white/70 md:block">{t('admin.loginHint')}</p>
        </div>
        <EmptyCupArt className="hidden size-40 text-white md:block" />
        <LanguageToggle onDark />
      </aside>

      <main className="grid place-items-center px-5 py-10">
        <div className="w-full max-w-sm">
          <p className="mb-3 font-mono text-xs tracking-wide text-ink-muted">{t('admin.login')}</p>
          <form
            onSubmit={(event) => void submit(event)}
            className="space-y-4 rounded-t-[var(--radius-sm)] bg-panel p-5"
          >
            <p className="text-xs text-ink-muted md:hidden">{t('admin.loginHint')}</p>

            {isDemoMode ? null : (
              <Field
                label={t('admin.email')}
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoFocus={!focusPasswordFirst}
              />
            )}

            <Field
              label={isDemoMode ? t('admin.passcode') : t('admin.password')}
              type="password"
              // Demo mode takes a numeric passcode, but a live install takes a real
              // password, and a number pad makes that impossible.
              inputMode={isDemoMode ? 'numeric' : 'text'}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoFocus={isDemoMode || focusPasswordFirst}
              placeholder={isDemoMode ? '••••' : undefined}
            />

            {error ? (
              <p
                role="alert"
                className="rounded-[var(--radius-sm)] border border-danger/30 bg-danger/8 px-3 py-2 text-sm font-medium text-danger"
              >
                {error}
              </p>
            ) : null}

            <Button type="submit" variant="accent" size="lg" fullWidth loading={busy}>
              <Lock className="size-4" aria-hidden="true" />
              {t('admin.signIn')}
            </Button>

            {isDemoMode ? (
              <p className="text-center font-mono text-xs text-ink-muted">
                {t('admin.demoHint', { code: DEMO_PASSCODE_HINT })}
              </p>
            ) : null}
          </form>
          <div className="ticket-edge" aria-hidden="true" />
        </div>
      </main>
    </div>
  )
}
