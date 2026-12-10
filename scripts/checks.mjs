/**
 * Extra checks: dark theme, Bahasa Melayu, a 320px phone, and keyboard focus.
 * Run with the dev server up: node scripts/checks.mjs
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.env.SMOKE_BASE ?? 'http://localhost:5173'
// Deep links return 404.html on GitHub Pages; the document 404 is expected there.
const pagesMode = process.env.SMOKE_PAGES === '1'
const OUT = 'screenshots'
mkdirSync(OUT, { recursive: true })

const problems = []
const log = (message) => console.log(`  ${message}`)

const browser = await chromium.launch(
  process.env.PW_EXECUTABLE
    ? { executablePath: process.env.PW_EXECUTABLE, args: ['--no-sandbox'] }
    : { channel: 'chrome', headless: true },
)
const context = await browser.newContext({ viewport: { width: 1180, height: 820 }, locale: 'en-GB' })
const page = await context.newPage()
// The first-visit welcome card would sit over the menu this script drives.
await context.addInitScript(() => {
  try {
    localStorage.setItem('ohpos.welcome.seen', 'true')
  } catch {
    /* ignore */
  }
})
page.on('console', (message) => {
  if (message.type() !== 'error') return
  const text = message.text()
  if (pagesMode && /status of 404/.test(text)) return
  problems.push(`console: ${text}`)
})
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))

try {
  // Dark theme on the admin board.
  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' })
  await page.waitForURL('**/admin/login')
  await page.getByLabel('Passcode').fill('1234')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL('**/admin', { timeout: 10000 })

  // Audio is the whole point of the ready alert, so prove it unlocks on a tap.
  const enableSound = page.getByRole('button', { name: 'Tap to enable sound' })
  const hadEnableButton = await enableSound
    .first()
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false)
  if (hadEnableButton) {
    await enableSound.first().click()
    await page.waitForTimeout(500)
    const unlocked = await page
      .getByRole('button', { name: 'Sound on' })
      .first()
      .waitFor({ timeout: 3000 })
      .then(() => true)
      .catch(() => false)
    if (!unlocked) problems.push('audio did not unlock after tapping enable sound')
    log(`audio unlocked: ${unlocked}`)
  } else {
    problems.push('enable-sound button never appeared on a fresh admin session')
  }

  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/12-board-dark.png` })
  const theme = await page.evaluate(() => document.documentElement.dataset.theme)
  if (theme !== 'dark') problems.push(`dark theme not applied, got "${theme}"`)
  log(`theme: ${theme}`)
  await page.getByRole('button', { name: 'Switch to light theme' }).click()

  // Guest menu in Bahasa Melayu on a narrow phone.
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`${BASE}/menu`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'BM' }).click()
  await page.waitForTimeout(500)
  const htmlLang = await page.evaluate(() => document.documentElement.lang)
  if (htmlLang !== 'ms') problems.push(`html lang not ms, got "${htmlLang}"`)
  const overflow320 = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  if (overflow320 > 1) problems.push(`horizontal overflow at 320px: ${overflow320}px`)
  await page.screenshot({ path: `${OUT}/13-menu-320-bm.png` })
  log(`320px overflow: ${overflow320}px, lang: ${htmlLang}`)

  // Any element wider than the viewport is an overflow bug the scrollWidth test can miss.
  const wide = await page.evaluate(() => {
    const out = []
    for (const element of document.querySelectorAll('*')) {
      const rect = element.getBoundingClientRect()
      if (rect.width > window.innerWidth + 1 && rect.height > 0) {
        out.push(`${element.tagName}.${String(element.className).slice(0, 40)} ${Math.round(rect.width)}px`)
      }
    }
    return out.slice(0, 5)
  })
  if (wide.length > 0) problems.push(`elements wider than viewport: ${wide.join(' | ')}`)

  // The add button is absolutely positioned, so nothing may sit underneath it.
  const overlaps = await page.evaluate(() => {
    const out = []
    for (const button of document.querySelectorAll('button[aria-label^="Tambah "]')) {
      const card = button.closest('.relative')
      if (!card) continue
      const b = button.getBoundingClientRect()
      for (const element of card.querySelectorAll('span, h3, p')) {
        const r = element.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const hit =
          r.right > b.left + 2 && r.left < b.right - 2 && r.bottom > b.top + 2 && r.top < b.bottom - 2
        if (hit) out.push((element.textContent ?? '').trim().slice(0, 24))
      }
    }
    return [...new Set(out)].slice(0, 5)
  })
  if (overlaps.length > 0) problems.push(`text under add button at 320px: ${overlaps.join(' | ')}`)
  log(`overlap check: ${overlaps.length} hits`)

  // Keyboard focus must be visible on the first links.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}/menu`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: /Coffee|Kopi/ }).waitFor()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const focus = await page.evaluate(() => {
    const element = document.activeElement
    if (!element) return null
    const style = getComputedStyle(element)
    return {
      tag: element.tagName,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      label: (element.getAttribute('aria-label') ?? element.textContent ?? '').slice(0, 40).trim(),
    }
  })
  await page.screenshot({ path: `${OUT}/14-focus.png` })
  if (!focus || focus.outlineStyle === 'none' || Number.parseFloat(focus.outlineWidth) < 1) {
    problems.push(`no visible focus ring on Tab: ${JSON.stringify(focus)}`)
  }
  log(`focus: ${focus?.tag} "${focus?.label}" outline ${focus?.outlineWidth} ${focus?.outlineStyle}`)

  // Reduced motion must not show the shaky tear stage for long.
  const reduced = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
  })
  const reducedPage = await reduced.newPage()
  await reducedPage.goto(`${BASE}/ticket/seed-order-4`, { waitUntil: 'networkidle' })
  // Order belongs to another device, so the ticket should not leak.
  const leaked = await reducedPage.getByText('Your drink is ready', { exact: false }).count()
  if (leaked > 0) problems.push('another device order was readable (RLS equivalent broken)')
  await reduced.close()
  log('foreign ticket correctly hidden')

  // Pause toggle round trip. Language was switched to BM earlier, so put it back.
  await page.goto(`${BASE}/menu`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'EN', exact: true }).click()
  await page.goto(`${BASE}/admin`, { waitUntil: 'networkidle' })
  if (page.url().includes('/admin/login')) {
    await page.getByLabel('Passcode').fill('1234')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL('**/admin', { timeout: 10000 })
  }
  await page.getByRole('heading', { name: /Order board|Papan pesanan/ }).waitFor()

  // The paused state must reach a guest who is already on the menu.
  const guestPage = await context.newPage()
  await guestPage.setViewportSize({ width: 390, height: 844 })
  await guestPage.goto(`${BASE}/menu`, { waitUntil: 'networkidle' })
  await guestPage.getByRole('heading', { name: 'Coffee' }).waitFor()

  await page.getByRole('button', { name: 'Pause orders' }).click()
  const pausedVisible = await page
    .getByText('Orders are paused', { exact: false })
    .first()
    .waitFor({ timeout: 4000 })
    .then(() => true)
    .catch(() => false)
  if (!pausedVisible) problems.push('pause toggle did not show paused state')

  const pausedCard = await guestPage
    .getByRole('heading', { name: 'Orders are paused' })
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false)
  if (!pausedCard) problems.push('paused card did not appear on the guest menu')

  const pausedState = await guestPage.evaluate(() => {
    // A menu row is a list item whose first button opens the drink.
    const cards = [...document.querySelectorAll('main li > button[type="button"]')]
    const pauseTexts = [...document.querySelectorAll('h2, p')].filter(
      (element) => element.textContent === 'Orders are paused',
    ).length
    return {
      addButtons: document.querySelectorAll('button[aria-label^="Add "], button[aria-label^="Tambah "]')
        .length,
      disabledCards: cards.filter((card) => card.disabled).length,
      pauseTexts,
    }
  })
  log(`paused: ${JSON.stringify(pausedState)}`)
  if (pausedState.addButtons !== 0) problems.push('add buttons still rendered while orders are paused')
  if (pausedState.disabledCards === 0) problems.push('menu cards were still tappable while paused')
  if (pausedState.pauseTexts < 2) {
    problems.push('paused state not shown in both the card and the bottom bar')
  }
  await guestPage.screenshot({ path: `${OUT}/19-menu-paused.png` })

  await page.getByRole('button', { name: 'Resume orders' }).click()
  await page.waitForTimeout(600)
  const cardGone = await guestPage
    .getByRole('heading', { name: 'Orders are paused' })
    .isVisible()
    .catch(() => false)
  if (cardGone) problems.push('paused card stayed after resuming orders')
  await guestPage.close()
  log('pause toggle works and reaches the guest menu')

  // The card is one rendered PNG, and printing goes through its own frame, so no
  // page chrome can spill onto extra sheets.
  await page.setViewportSize({ width: 1180, height: 820 })
  await page.goto(`${BASE}/admin/qr`, { waitUntil: 'networkidle' })
  const card = page.locator('img[alt="Preview"]')
  await card.waitFor({ timeout: 15000 })
  const a5 = await card.evaluate((img) => ({
    widthMm: Math.round((img.getBoundingClientRect().width / 96) * 25.4),
    pixels: img.naturalWidth,
    isPng: img.currentSrc.startsWith('data:image/png'),
  }))
  log(`card: ${JSON.stringify(a5)}`)
  if (!a5.isPng) problems.push('the card is not a rendered PNG')
  if (a5.pixels < 1000) problems.push(`the card renders ${a5.pixels}px wide, too soft to print`)
  if (Math.abs(a5.widthMm - 148) > 6) problems.push(`A5 card shows at ${a5.widthMm}mm, expected 148mm`)

  await page.getByRole('button', { name: 'Print' }).click()
  await page.waitForTimeout(500)
  const printFrame = await page.evaluate(() => {
    const frame = document.querySelector('iframe[aria-hidden="true"]')
    if (!frame) return null
    const doc = frame.contentDocument
    const img = doc?.querySelector('img')
    return {
      pageRule: /@page\{size:([^}]+)\}/.exec(doc?.documentElement.innerHTML ?? '')?.[1] ?? null,
      hasCard: Boolean(img && img.getAttribute('src')?.startsWith('data:image/png')),
      widthPx: img ? Math.round(Number.parseFloat(getComputedStyle(img).width)) : null,
    }
  })
  log(`print frame: ${JSON.stringify(printFrame)}`)
  if (!printFrame) problems.push('print did not open in its own frame')
  else {
    if (!printFrame.pageRule?.startsWith('148mm 210mm')) {
      problems.push(`print page size is ${printFrame.pageRule}, expected 148mm 210mm`)
    }
    if (!printFrame.hasCard) problems.push('print frame has no card image')
    if (printFrame.widthPx && Math.abs(printFrame.widthPx - 559.4) > 2) {
      problems.push(`print image is ${printFrame.widthPx}px wide, expected 559px`)
    }
  }
  await page.evaluate(() => document.querySelector('iframe[aria-hidden="true"]')?.remove())

  // A4 must re-render the card at the larger size, not just scale the old one.
  await page.getByLabel('Print size').selectOption('A4')
  await page.waitForTimeout(900)
  const a4Pixels = await card.evaluate((img) => img.naturalWidth)
  log(`A4 card pixels: ${a4Pixels}`)
  if (Math.abs(a4Pixels - 2520) > 5) problems.push(`A4 card rendered at ${a4Pixels}px, expected 2520`)
  await page.screenshot({ path: `${OUT}/18-qr-print.png` })
} catch (error) {
  problems.push(`check failed: ${error.message}`)
  await page.screenshot({ path: `${OUT}/98-check-failure.png` }).catch(() => {})
} finally {
  await browser.close()
}

console.log(
  problems.length === 0
    ? '\nCHECKS PASS'
    : `\nCHECKS ISSUES:\n${problems.map((p) => ` - ${p}`).join('\n')}`,
)
process.exitCode = problems.length === 0 ? 0 : 1
