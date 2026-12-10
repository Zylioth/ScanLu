/**
 * Captures the four images the README shows, from the demo backend.
 *
 * Start the dev server in demo mode first (no .env.local), then:
 *
 *   node scripts/readme-shots.mjs
 *
 * Writes into docs/, which is committed. The regular checks write into
 * screenshots/, which git ignores, so these two never collide.
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = process.env.SMOKE_BASE ?? 'http://localhost:5173'
const OUT = 'docs'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch(
  process.env.PW_EXECUTABLE
    ? { executablePath: process.env.PW_EXECUTABLE, args: ['--no-sandbox'] }
    : { channel: 'chrome', headless: true },
)

async function newPage(width, height, scale) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    locale: 'en-GB',
    hasTouch: scale > 1,
    isMobile: scale > 1,
  })
  await context.addInitScript(() => {
    try {
      localStorage.setItem('ohpos.welcome.seen', 'true')
    } catch {
      /* ignore */
    }
  })
  return context.newPage()
}

try {
  /* ---------------------------------------------------------- guest, phone */
  const phone = await newPage(390, 844, 2)
  await phone.goto(`${BASE}/menu`, { waitUntil: 'networkidle' })
  await phone.getByRole('heading', { name: 'Coffee' }).waitFor({ timeout: 20000 })
  await phone.waitForTimeout(600)
  await phone.screenshot({ path: `${OUT}/guest-menu.png` })

  await phone.getByRole('button', { name: 'Add Latte' }).click()
  const sheet = phone.getByRole('dialog')
  await sheet.waitFor({ timeout: 8000 })
  await sheet.getByRole('button', { name: 'Less sweet' }).click()
  const oat = sheet.getByRole('button', { name: 'Oat milk' })
  if (await oat.count()) await oat.click()
  await phone.waitForTimeout(300)
  await phone.screenshot({ path: `${OUT}/order-sheet.png` })
  await phone.context().close()

  /* ---------------------------------------------------------- host, tablet */
  const host = await newPage(1180, 820, 1)
  await host.goto(`${BASE}/admin`, { waitUntil: 'networkidle' })
  await host.waitForURL('**/admin/login')
  await host.getByLabel('Passcode').fill('1234')
  await host.getByRole('button', { name: 'Sign in' }).click()
  await host.getByRole('heading', { name: 'Order board' }).waitFor({ timeout: 15000 })
  await host.waitForTimeout(800)
  await host.screenshot({ path: `${OUT}/host-board.png` })

  // Narrower, because Insights is a single column and a wide desktop frame
  // leaves half the image empty.
  await host.setViewportSize({ width: 820, height: 900 })
  await host.goto(`${BASE}/admin/stats`, { waitUntil: 'networkidle' })
  await host.getByRole('button', { name: 'Today' }).waitFor({ timeout: 15000 })
  await host.waitForTimeout(800)
  await host.screenshot({ path: `${OUT}/insights.png` })
  await host.context().close()
} finally {
  await browser.close()
}

console.log(`wrote ${OUT}/guest-menu.png, order-sheet.png, host-board.png, insights.png`)
