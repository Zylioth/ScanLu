import { useTranslation } from 'react-i18next'
import { LANG_KEY, setLanguage, type Lang } from '../lib/i18n'
import { cx } from './ui'

/** `onDark` is for the black menu header; the default suits light surfaces. */
export function LanguageToggle({ className, onDark }: { className?: string; onDark?: boolean }) {
  const { i18n, t } = useTranslation()
  const current: Lang = i18n.language === 'ms' ? 'ms' : 'en'

  return (
    <div role="group" aria-label={t('common.language')} className={cx('flex items-center gap-1.5', className)}>
      {(['en', 'ms'] as Lang[]).map((lang) => {
        const active = current === lang
        return (
          <button
            key={lang}
            type="button"
            aria-pressed={active}
            onClick={() => {
              setLanguage(lang)
              try {
                localStorage.setItem(LANG_KEY, lang)
              } catch {
                /* storage blocked */
              }
            }}
            className={cx(
              'min-h-11 min-w-11 rounded-[var(--radius-md)] px-3 font-mono text-[0.8125rem] font-medium transition-colors',
              onDark
                ? active
                  ? 'bg-white text-cocoa-900'
                  : 'border border-white/45 text-white hover:bg-white/10'
                : active
                  ? 'bg-brand-700 text-cream-50 ring-1 ring-ink/25'
                  : 'border border-hairline text-ink hover:border-ink',
            )}
          >
            {lang === 'en' ? 'EN' : 'BM'}
          </button>
        )
      })}
    </div>
  )
}
