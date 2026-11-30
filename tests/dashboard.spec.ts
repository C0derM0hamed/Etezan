import { test, expect, type Page } from '@playwright/test'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const OWNER_EMAIL = 'owner@etzan.test'
const OWNER_PASSWORD = 'etzan-dashboard-strong-pass-2026'
const SETUP_TOKEN = 'a'.repeat(64)

let PORT = 8791
let BASE_URL = `http://localhost:${PORT}`
let persistDir = ''
let workerProc: ChildProcess | null = null

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer()
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 8791
      srv.close(() => resolve(port))
    })
    srv.on('error', reject)
  })
}

async function waitForServer(url: string, timeoutMs = 25_000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok || res.status === 401 || res.status === 200) return
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  throw new Error(`Timed out waiting for ${url}`)
}

test.beforeAll(async () => {
  PORT = await getFreePort()
  BASE_URL = `http://localhost:${PORT}`
  mkdirSync('evidence', { recursive: true })
  persistDir = mkdtempSync(join(tmpdir(), 'etzan-dash-pw-'))

  execFileSync(
    'npx',
    ['--no-install', 'wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persistDir],
    { stdio: 'pipe' }
  )

  const tokenHash = createHash('sha256').update(SETUP_TOKEN).digest('hex')
  const expires = Date.now() + 3_600_000
  const sql =
    `INSERT INTO users(id,email) VALUES(1,'${OWNER_EMAIL}') ON CONFLICT(id) DO UPDATE SET email='${OWNER_EMAIL}',password_hash=NULL;` +
    `DELETE FROM setup_tokens;` +
    `INSERT INTO setup_tokens(hash,purpose,expires) VALUES('${tokenHash}','setup',${expires});`

  execFileSync(
    'npx',
    ['--no-install', 'wrangler', 'd1', 'execute', 'DB', '--local', '--persist-to', persistDir, '--command', sql],
    { stdio: 'pipe' }
  )

  workerProc = spawn(
    'npx',
    ['--no-install', 'wrangler', 'dev', '--port', String(PORT), '--persist-to', persistDir, '--log-level', 'error'],
    { stdio: 'pipe', detached: true }
  )
  await waitForServer(`${BASE_URL}/`)
})

test.afterAll(async () => {
  if (workerProc && workerProc.pid) {
    try {
      process.kill(-workerProc.pid, 'SIGTERM')
    } catch {
      workerProc.kill('SIGTERM')
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  if (persistDir) rmSync(persistDir, { recursive: true, force: true })
})

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const doc = document.documentElement
    const culprits: string[] = []
    const vw = window.innerWidth
    for (const el of Array.from(document.querySelectorAll('*'))) {
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      if (rect.right > vw + 1 || rect.left < -1) {
        const tag = el.tagName.toLowerCase()
        const cls = typeof el.className === 'string' ? el.className.slice(0, 60) : ''
        culprits.push(`${tag}.${cls} [L:${Math.round(rect.left)} R:${Math.round(rect.right)} W:${Math.round(rect.width)}]`)
        if (culprits.length >= 6) break
      }
    }
    return { scrollWidth: doc.scrollWidth, innerWidth: vw, culprits }
  })
  expect(
    metrics.scrollWidth,
    `${label}: overflow ${metrics.scrollWidth - metrics.innerWidth}px (${metrics.culprits.join('; ')})`
  ).toBeLessThanOrEqual(metrics.innerWidth)
}

test('auth setup/login, single dashboard load, physical left sidebar + RTL, local font, Today flows & responsive QA', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  // 1. Unauthenticated view shows private login screen
  await page.goto(`${BASE_URL}/`)
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible()
  await expect(page.getByText('لا يوجد تسجيل عام')).toBeVisible()

  await page.screenshot({ path: 'evidence/login-desktop.png', fullPage: false })

  // Reject wrong password gracefully
  await page.locator('#auth-email').fill(OWNER_EMAIL)
  await page.locator('#auth-password').fill('wrong-password-attempt')
  await page.getByRole('button', { name: 'دخول إلى اتزان' }).click()
  await expect(page.getByRole('alert')).toBeVisible()

  // 2. Setup via /#setup=TOKEN
  await page.goto(`${BASE_URL}/#setup=${SETUP_TOKEN}`)
  await expect(page.getByRole('heading', { name: /إعداد كلمة المرور/ })).toBeVisible()
  await page.locator('#setup-password').fill('short')
  await page.locator('#setup-confirm').fill('short')
  await page.getByRole('button', { name: /حفظ كلمة المرور/ }).click()
  await expect(page.getByRole('alert')).toContainText('14')

  await page.locator('#setup-password').fill(OWNER_PASSWORD)
  await page.locator('#setup-confirm').fill(OWNER_PASSWORD)
  await page.getByRole('button', { name: /حفظ كلمة المرور/ }).click()
  await expect(page.getByRole('status')).toContainText('تم حفظ كلمة المرور')
  expect(page.url()).not.toContain('#setup=')

  // 3. Track /api/day requests on initial authenticated load to assert zero duplicate loads
  let initialDayLoads = 0
  const countDayLoads = (req: { url(): string; method(): string }) => {
    if (req.method() === 'GET' && req.url().includes('/api/day?')) {
      initialDayLoads++
    }
  }
  page.on('request', countDayLoads)

  await page.locator('#auth-email').fill(OWNER_EMAIL)
  await page.locator('#auth-password').fill(OWNER_PASSWORD)
  await page.getByRole('button', { name: 'دخول إلى اتزان' }).click()
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'عادات اليوم' })).toBeVisible()
  await page.waitForTimeout(500)
  page.off('request', countDayLoads)

  expect(initialDayLoads, 'Dashboard should fetch /api/day exactly once on initial mount').toBe(1)

  // 4. Verify physical LEFT desktop sidebar while preserving RTL content
  const layout = await page.evaluate(() => {
    const sidebar = document.querySelector('[data-testid="desktop-sidebar"]')
    const main = document.querySelector('main')
    const sRect = sidebar?.getBoundingClientRect()
    const mRect = main?.getBoundingClientRect()
    return {
      dir: document.documentElement.dir,
      sidebarLeft: sRect?.left ?? -1,
      sidebarRight: sRect?.right ?? -1,
      mainLeft: mRect?.left ?? -1,
      mainRight: mRect?.right ?? -1,
      viewportWidth: window.innerWidth,
    }
  })
  expect(layout.dir).toBe('rtl')
  expect(layout.sidebarLeft).toBeLessThanOrEqual(2)
  expect(layout.sidebarRight).toBeLessThanOrEqual(layout.mainLeft + 2)
  expect(layout.mainRight).toBeGreaterThan(layout.sidebarRight)

  // 5. Verify locally packaged Arabic font is loaded
  const loadedFonts = await page.evaluate(async () => {
    await document.fonts.ready
    return Array.from(document.fonts)
      .filter((f) => f.status === 'loaded')
      .map((f) => f.family.replace(/['"]/g, ''))
  })
  expect(loadedFonts).toContain('EtzanArabic')

  // 6. Apply starter templates for realistic populated Today dashboard
  await page.getByRole('button', { name: 'قوالب البداية' }).click()
  await expect(page.getByRole('dialog', { name: 'قوالب البداية الاختيارية' })).toBeVisible()
  await page.getByRole('button', { name: /اعتماد المختار/ }).click()
  await expect(page.getByText('العمل الحكومي').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'عادات اليوم' }).getByText('ورد القرآن والمراجعة')).toBeVisible()

  // 7. Quick Add: add scheduled task, unwanted habit, and reminder
  await page.getByRole('button', { name: 'إضافة سريعة' }).click()
  await page.locator('#qa-task-title').fill('مذاكرة البرمجة (ساعتان)')
  await page.locator('#qa-task-time').fill('15:00')
  await page.locator('#qa-task-duration').fill('120')
  await page.locator('#qa-task-priority').selectOption('3')
  await page.getByRole('button', { name: 'إضافة النشاط' }).click()
  await expect(page.getByText('مذاكرة البرمجة (ساعتان)').first()).toBeVisible()

  await page.getByRole('button', { name: 'إضافة سريعة' }).click()
  await page.getByRole('tab', { name: 'عادة / تحدٍ' }).click()
  await page.locator('#qa-habit-title').fill('تجنب السوشيال ميديا أثناء المذاكرة')
  await page.locator('#qa-habit-type').selectOption('abstain')
  await page.getByRole('button', { name: 'إضافة العادة' }).click()
  await expect(
    page.getByRole('region', { name: 'عادات اليوم' }).getByText('تجنب السوشيال ميديا أثناء المذاكرة')
  ).toBeVisible()

  await page.getByRole('button', { name: 'إضافة سريعة' }).click()
  await page.getByRole('tab', { name: 'تذكير' }).click()
  await page.locator('#qa-rem-title').fill('بدء جلسة مذاكرة البرمجة')
  await page.locator('#qa-rem-time').fill('14:45')
  await page.getByRole('button', { name: 'حفظ التذكير' }).click()
  await expect(page.getByRole('region', { name: 'تذكيرات قريبة' }).getByText('بدء جلسة مذاكرة البرمجة')).toBeVisible()

  // 8. Inline Top Priority + 1-click check-in
  await page.getByLabel('إضافة أولوية جديدة لليوم').fill('حفظ نصف حزب من القرآن')
  await page.getByRole('button', { name: 'إضافة', exact: true }).click()
  await expect(page.getByText('حفظ نصف حزب من القرآن').first()).toBeVisible()

  // Complete positive habit + unwanted habit avoidance
  await page.getByRole('checkbox', { name: 'تسجيل عادة ورد القرآن والمراجعة' }).click()
  await expect(page.getByRole('checkbox', { name: 'تسجيل عادة ورد القرآن والمراجعة' })).toHaveAttribute('aria-checked', 'true')

  await page.getByRole('checkbox', { name: 'تأكيد الالتزام بتجنب تجنب السوشيال ميديا أثناء المذاكرة' }).click()
  await expect(page.getByText('تم الالتزام بنجاح').first()).toBeVisible()

  // Complete top priority
  await page.getByRole('checkbox', { name: 'إكمال الأولوية: مذاكرة البرمجة (ساعتان)' }).click()
  await expect(page.getByRole('checkbox', { name: 'إكمال الأولوية: مذاكرة البرمجة (ساعتان)' })).toHaveAttribute('aria-checked', 'true')

  // 9. Help Me Resist modal (local curated strategy)
  await page.getByRole('button', { name: 'ساعدني أقاوم' }).click()
  await expect(page.getByRole('dialog', { name: 'ساعدني أقاوم العادة' })).toBeVisible()
  await page.getByRole('button', { name: 'اقترح خطوة عملية الآن' }).click()
  await expect(page.getByText('الخطوة العملية المقترحة الآن')).toBeVisible()
  await page.getByRole('button', { name: 'تم، سأعود ليومي' }).click()

  // 10. Focus timer start + reload recovery + stop
  await page.getByRole('button', { name: 'بدء جلسة تركيز الآن' }).click()
  await expect(page.getByRole('status', { name: 'مؤقت التركيز النشط' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('status', { name: 'مؤقت التركيز النشط' })).toBeVisible()
  await page.getByRole('button', { name: 'إنهاء وحفظ جلسة التركيز' }).click()
  await expect(page.getByRole('status', { name: 'مؤقت التركيز النشط' })).toHaveCount(0)

  // 11. Desktop visual QA & screenshot (1440x900) — wait for transient toast to clear
  await expect(page.getByRole('status')).toHaveCount(0, { timeout: 6000 })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(200)
  await assertNoHorizontalOverflow(page, 'Desktop 1440x900')
  await page.screenshot({ path: 'evidence/dashboard-desktop.png', fullPage: true })

  // 12. Tablet visual QA & screenshot (768x1024)
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.waitForTimeout(200)
  await assertNoHorizontalOverflow(page, 'Tablet 768x1024')
  await page.screenshot({ path: 'evidence/dashboard-tablet.png', fullPage: true })

  // 13. Mobile visual QA & screenshot (390x844) — strict 0px horizontal overflow check
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(200)
  await assertNoHorizontalOverflow(page, 'Mobile 390x844')
  await page.screenshot({ path: 'evidence/dashboard-mobile.png', fullPage: false })

  // Mobile drawer opens cleanly without horizontal overflow
  await page.getByRole('button', { name: 'فتح قائمة التنقل' }).click()
  await expect(page.getByRole('dialog', { name: 'قائمة التنقل' })).toBeVisible()
  await assertNoHorizontalOverflow(page, 'Mobile 390x844 drawer open')
  await page.getByRole('button', { name: 'إغلاق القائمة الجانبية' }).click()

  // 14. Date navigation to tomorrow disables future habit check-in & shows "العودة لليوم"
  await page.getByRole('button', { name: 'اليوم التالي' }).click()
  await expect(page.getByRole('button', { name: 'العودة لليوم' })).toBeVisible()
  await expect(page.getByText('يوم مستقبلي').first()).toBeVisible()
  await page.getByRole('button', { name: 'العودة لليوم' }).click()
  await expect(page.getByRole('button', { name: 'العودة لليوم' })).toHaveCount(0)

  // 15. Logout returns cleanly to private login screen
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'تسجيل الخروج' }).click()
  await expect(page.getByRole('heading', { name: 'تسجيل الدخول' })).toBeVisible()
})
