import { test, expect, type Page } from '@playwright/test'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PORT = 8789
const BASE_URL = `http://localhost:${PORT}`
const OWNER_EMAIL = 'e2e@etzan.test'
const OWNER_PASSWORD = 'etzan-e2e-strong-password-2026'
const SETUP_TOKEN = 'b'.repeat(64)

let persistDir = ''
let workerProc: ChildProcess | null = null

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
  mkdirSync('evidence', { recursive: true })
  persistDir = mkdtempSync(join(tmpdir(), 'etzan-pw-'))
  execFileSync(
    'npx',
    ['--no-install', 'wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', persistDir],
    { stdio: 'pipe' }
  )
  const tokenHash = createHash('sha256').update(SETUP_TOKEN).digest('hex')
  const expires = Date.now() + 3_600_000
  const sql =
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
    { stdio: 'pipe' }
  )
  await waitForServer(`${BASE_URL}/`)
})

test.afterAll(async () => {
  if (workerProc && !workerProc.killed) {
    workerProc.kill('SIGTERM')
    await new Promise((r) => setTimeout(r, 500))
  }
  if (persistDir) rmSync(persistDir, { recursive: true, force: true })
})

async function authenticate(page: Page) {
  await page.goto(`${BASE_URL}/#setup=${SETUP_TOKEN}&choose-email=1`)
  await page.locator('#setup-email').fill(OWNER_EMAIL)
  const passwordInputs = page.locator('input[type="password"]')
  await expect(passwordInputs.first()).toBeVisible()
  await passwordInputs.nth(0).fill(OWNER_PASSWORD)
  await passwordInputs.nth(1).fill(OWNER_PASSWORD)
  await page.getByRole('button', { name: /حفظ كلمة المرور|تفعيل/ }).click()

  await expect(page.locator('#auth-email')).toBeVisible()
  await page.locator('#auth-email').fill(OWNER_EMAIL)
  await page.locator('#auth-password').fill(OWNER_PASSWORD)
  await page.getByRole('button', { name: 'دخول إلى اتزان' }).click()
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' })).toBeVisible()
}

test('secondary pages: RTL interactive flows across all 6 pages on desktop and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 })
  await authenticate(page)

  // Verify RTL direction
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')

  const nav = page.getByRole('navigation', { name: 'التنقل الرئيسي' })

  // 1. Schedule page (جدولي)
  await nav.getByRole('button', { name: 'جدولي' }).click()
  await expect(page.getByRole('heading', { name: 'جدولي وتتبّع الوقت' })).toBeVisible()
  await page.getByRole('button', { name: 'إضافة نشاط' }).click()
  await page.locator('#task-title').fill('مذاكرة الخوارزميات')
  await page.locator('#task-time').fill('16:00')
  await page.getByRole('button', { name: 'إضافة للجدول' }).click()
  await expect(page.getByText('مذاكرة الخوارزميات')).toBeVisible()

  // Start and stop focus timer on Schedule
  await page.locator('#timer-title').fill('جلسة تركيز تجريبية')
  await page.getByRole('button', { name: 'بدء الجلسة' }).click()
  await expect(page.getByRole('button', { name: 'إنهاء وحفظ' })).toBeVisible()
  await page.getByRole('button', { name: 'إنهاء وحفظ' }).click()
  await expect(page.getByRole('button', { name: 'بدء الجلسة' })).toBeVisible()

  await page.screenshot({ path: 'evidence/schedule-desktop.png' })

  // 2. Habits page (عاداتي)
  await nav.getByRole('button', { name: 'عاداتي' }).click()
  await expect(page.getByRole('heading', { name: 'العادات والتحديات والدعم السلوكي' })).toBeVisible()
  await page.getByRole('button', { name: 'عادة أو تحدٍّ جديد' }).click()
  await page.locator('#habit-title').fill('ورد القراءة اليومي')
  await page.getByRole('button', { name: 'إنشاء العادة' }).click()
  await expect(page.getByText('ورد القراءة اليومي')).toBeVisible()
  await page.getByRole('button', { name: 'تم الإنجاز' }).first().click()
  await expect(page.getByText('100%')).toBeVisible()

  // Emergency coping ("ساعدني أقاوم العادة")
  await page.getByRole('button', { name: 'ساعدني أقاوم العادة' }).click()
  await page.getByRole('button', { name: 'اقترح خطة فورية' }).click()
  await expect(page.getByText('الخطوة المقترحة الآن:')).toBeVisible()
  await page.getByRole('button', { name: 'إغلاق' }).click()

  await page.screenshot({ path: 'evidence/habits-desktop.png' })

  // 3. Goals page (أهدافي)
  await nav.getByRole('button', { name: 'أهدافي' }).click()
  await expect(page.getByRole('heading', { name: 'الأهداف ومجالات الحياة' })).toBeVisible()
  await page.locator('#goal-title').fill('إتقان بناء الأنظمة')
  await page.getByRole('button', { name: 'حفظ الهدف' }).click()
  await expect(page.getByText('إتقان بناء الأنظمة')).toBeVisible()

  // Quran tab & due review
  await page.getByRole('button', { name: /القرآن والمراجعة/ }).click()
  await expect(page.getByText('سجل مراجع موثوق')).toBeVisible()
  await page.getByRole('button', { name: 'حفظ وحدة القرآن' }).click()
  await expect(page.getByText('الفاتحة (1–7)')).toBeVisible()

  await page.screenshot({ path: 'evidence/goals-desktop.png' })

  // 4. AI Assistant page (مساعدي الذكي)
  await nav.getByRole('button', { name: 'مساعدي الذكي' }).click()
  await expect(page.getByRole('heading', { name: 'المساعد الذكي والذاكرة' })).toBeVisible()
  await page.getByRole('button', { name: 'ضع خطة دراسة: أساسيات الخوارزميات' }).click()
  await expect(page.getByText('توليد خطة دراسية')).toBeVisible()
  // Edit study item -> Confirm must disable until saved
  const item1Input = page.getByLabel('عنوان البند 1')
  await item1Input.fill('مراجعة هياكل البيانات الأساسية')
  const confirmBtn = page.getByRole('button', { name: 'تأكيد واعتماد التغيير' }).first()
  await expect(confirmBtn).toBeDisabled()
  await page.getByRole('button', { name: 'حفظ التعديلات' }).click()
  await expect(confirmBtn).toBeEnabled()
  await confirmBtn.click()
  await expect(page.getByText('تم اعتماد وتنفيذ التغيير المقترح')).toBeVisible()
  await page.getByRole('button', { name: /سجل المقترحات/ }).click()
  await expect(page.getByText('تم التنفيذ').first()).toBeVisible()

  await page.screenshot({ path: 'evidence/assistant-desktop.png' })

  // 5. Progress page (تطوري)
  await nav.getByRole('button', { name: 'تطوري' }).click()
  await expect(page.getByRole('heading', { name: 'التطوّر والتقارير والمراجعات' })).toBeVisible()
  await expect(page.getByText('ورد القراءة اليومي')).toBeVisible()
  await page.locator('#rev-work').fill('أنجزت خطة اليوم بنجاح')
  await page.getByRole('button', { name: 'حفظ المراجعة' }).click()
  await expect(page.getByText('أنجزت خطة اليوم بنجاح')).toBeVisible()

  await page.screenshot({ path: 'evidence/progress-desktop.png' })

  // 6. Settings page (الإعدادات)
  await nav.getByRole('button', { name: 'الإعدادات' }).click()
  await expect(page.getByRole('heading', { name: 'الإعدادات والأمان والتذكيرات' })).toBeVisible()
  await page.getByRole('button', { name: 'حفظ التفضيلات' }).click()
  await expect(page.getByText('تم حفظ التفضيلات وساعات الهدوء')).toBeVisible()

  await page.screenshot({ path: 'evidence/settings-desktop.png' })

  // Mobile responsive check (390px) — no horizontal overflow
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('navigation', { name: 'شريط التنقل السفلي' }).getByRole('button', { name: 'جدولي' }).click()
  await expect(page.getByRole('heading', { name: 'جدولي وتتبّع الوقت' })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(overflow).toBe(false)
})
