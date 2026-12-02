/* 線上端對端測試：5 個梯次專屬問卷連結
 *
 * 依賴環境變數：
 *   E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD  後台管理員帳號
 *
 * 執行：node tests/e2e-batches.mjs
 */
import puppeteer from 'puppeteer-core'
import { existsSync } from 'node:fs'

const BASE = 'https://staurosleeace.github.io/ienglish-survey/'
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || ''
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || ''
const BATCHES = ['2026-12-08', '2026-12-22', '2027-01-05', '2027-01-19', '2027-02-16']

const results = []
const check = (name, ok, extra = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`)
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function findChrome() {
  return [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find((c) => existsSync(c))
}

const captured = []

async function fillAndSubmit(page, batchId, idx) {
  const url = `${BASE}#/?project=7day_english_camp&batch=${batchId}&src=e2e`
  // 只有 hash 變化不會重新載入 React，先導向 about:blank 強制完整 reload
  await page.goto('about:blank', { waitUntil: 'load' })
  await page.goto(url, { waitUntil: 'networkidle0' })
  await wait(900)

  const badge = await page.$eval('.landing-badge', (el) => el.textContent).catch(() => '')
  check(`[${batchId}] 問卷開啟並顯示標題`, (badge ?? '').includes('結營問券'), badge)

  await page.click('.btn--primary')
  await wait(400)
  const stamp = Date.now().toString(36)
  await page.type('.field input', `梯次家長${idx}${stamp}`)
  const inputs = await page.$$('.field input')
  await inputs[1].type(`梯次寶寶${idx}${stamp}`)
  await page.click('.survey-footer .btn--primary')
  await wait(500)

  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => {
      const opts = document.querySelectorAll('.opt.multi')
      opts[0]?.click()
    })
    await wait(250)
    await page.evaluate(() => {
      const opts = document.querySelectorAll('.opt.multi')
      opts[1]?.click()
    })
    await wait(250)
    await page.click('.survey-footer .btn--primary')
    await wait(450)
  }

  const hasFeedback = await page.$('.feedback-box')
  check(`[${batchId}] 到達回饋步驟`, !!hasFeedback)
  if (hasFeedback) {
    await page.type('.feedback-box', '孩子這七天每天都主動拿起小 i 閱讀，很開心，想了解正式方案。')
    await wait(5600)
    await page.click('.survey-footer .btn--primary')
    await wait(3000)
  }

  const modalTitle = await page.$eval('.modal-title', (el) => el.textContent).catch(() => '')
  check(`[${batchId}] 完成彈窗出現`, (modalTitle ?? '').includes('謝謝你'), modalTitle)
}

async function main() {
  if (!(ADMIN_EMAIL && ADMIN_PASSWORD)) {
    console.log('⏭️  缺少 E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD，跳過。')
    process.exit(0)
  }
  const chromePath = findChrome()
  if (!chromePath) throw new Error('找不到 Chrome/Edge')

  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 })

  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/rest/v1/survey_responses')) {
      try {
        const raw = JSON.parse(req.postData() || 'null')
        const body = Array.isArray(raw) ? raw[0] : raw
        if (body && body.batch) captured.push(body)
      } catch {
        /* ignore */
      }
    }
  })

  const consoleErrors = []
  page.on('pageerror', (e) => consoleErrors.push(String(e)))

  try {
    console.log('=== 1. 五個梯次連結填寫並送出 ===')
    for (let i = 0; i < BATCHES.length; i++) {
      await fillAndSubmit(page, BATCHES[i], i + 1)
    }

    console.log('\n=== 2. 送出資料的 batch 欄位 ===')
    check('共送出 5 筆', captured.length === 5, `${captured.length} 筆`)
    for (const b of BATCHES) {
      const hit = captured.find((c) => c.batch === b)
      check(`送出資料記錄 batch=${b}`, !!hit)
      if (hit) {
        check(`  project_id 正確`, hit.project_id === '7day_english_camp', hit.project_id)
        check(`  survey_type=start`, hit.survey_type === 'start', hit.survey_type)
      }
    }
    const wrong = captured.filter((c) => !BATCHES.includes(c.batch))
    check('沒有任何一筆落到非預期梯次', wrong.length === 0, wrong.map((w) => w.batch).join(','))

    console.log('\n=== 3. 後台登入 ===')
    await page.goto(`${BASE}#/admin`, { waitUntil: 'networkidle0' })
    await page.reload({ waitUntil: 'networkidle0' })
    await wait(900)
    if (await page.$('.login-box')) {
      await page.type('.login-box input[type="text"]', ADMIN_EMAIL)
      await page.type('.login-box input[type="password"]', ADMIN_PASSWORD)
      await page.click('.login-box button')
      await wait(3000)
    }
    const statCards = await page.$$eval('.stat-card .num', (els) => els.length)
    check('後台登入成功', statCards >= 4, `${statCards} 張統計卡`)

    console.log('\n=== 4. 梯次管理面板 ===')
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.admin-actions button')].find((b) =>
        (b.textContent || '').includes('梯次管理'),
      )
      btn?.click()
    })
    await wait(3000)

    const panelRows = await page.$$eval('.batch-manager table.responses tbody tr', (rows) =>
      rows.map((r) => [...r.querySelectorAll('td')].map((td) => (td.textContent || '').trim())),
    )
    check('梯次管理顯示 5 個梯次', panelRows.length === 5, `${panelRows.length} 列`)

    const names = panelRows.map((r) => r[0])
    for (const n of ['十二月第一梯次', '十二月第二梯次', '一月第一梯次', '一月第二梯次', '二月梯次']) {
      check(`面板包含「${n}」`, names.some((x) => x.includes(n)), names.join(' | '))
    }
    const dateCells = panelRows.map((r) => `${r[1]}~${r[2]}`)
    check(
      '面板顯示開營／結營日期',
      dateCells.every((d) => d.includes('2026/') || d.includes('2027/')),
      dateCells.join(' | '),
    )

    const countCells = panelRows.map((r) => r[3])
    check('各梯次填寫數皆 ≥ 1', countCells.every((c) => /\d+/.test(c) && Number(c.replace(/\D/g, '')) >= 1), countCells.join(' | '))

    const linkCells = panelRows.map((r) => r[4])
    check(
      '每列皆有專屬問卷連結',
      BATCHES.every((b) => linkCells.some((l) => l.includes(`batch=${b}`))),
      linkCells.join(' | '),
    )

    // 複製連結
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.batch-actions button')].find((b) =>
        (b.textContent || '').includes('複製連結'),
      )
      btn?.click()
    })
    await wait(900)
    const notice = await page.$eval('.notice', (el) => el.textContent).catch(() => '')
    check('複製連結顯示成功提示', (notice ?? '').includes('已複製'), notice)

    // 查看資料 → 應切回 7 日營並篩選該梯次
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.batch-actions button')].find((b) =>
        (b.textContent || '').includes('查看資料'),
      )
      btn?.click()
    })
    await wait(2500)
    const filterValue = await page.$eval('.admin-select', (el) => el.value).catch(() => '')
    const rowCount = await page.$$eval('table.responses tbody tr', (els) => els.length)
    check('「查看資料」已依梯次篩選', filterValue === '2026-12-08', `filter=${filterValue}`)
    check('篩選後顯示該梯次資料', rowCount >= 1, `${rowCount} 列`)

    const batchCell = await page.$eval('table.responses tbody tr td:nth-last-child(5)', (el) =>
      (el.textContent || '').trim(),
    ).catch(() => '')
    check('資料列顯示梯次名稱', batchCell.includes('十二月第一梯次'), batchCell)

    console.log('\n=== 5. 匯出（依梯次篩選） ===')
    const exportOk = await page.$eval('.admin-tools', (el) => (el.textContent || '').includes('匯出 Excel'))
    check('篩選狀態下可匯出', !!exportOk)

    console.log('\n=== 6. 清除測試資料 ===')
    for (const b of BATCHES) {
      await page.select('.admin-select', b)
      await wait(1500)
      let guard = 0
      let n = await page.$$eval('table.responses tbody tr', (els) => els.length)
      while (n > 0 && guard < 8) {
        guard++
        await page.evaluate(() => document.querySelector('.row-delete')?.click())
        await wait(700)
        await page.evaluate(() => document.querySelector('.confirm-ok')?.click())
        await wait(2500)
        n = await page.$$eval('table.responses tbody tr', (els) => els.length)
      }
      check(`[${b}] 測試資料已全數刪除`, n === 0, `剩 ${n} 列`)
    }

    check('無未預期 page error', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
  } finally {
    await browser.close()
  }

  const failed = results.filter((r) => !r.ok)
  console.log(`\n=== 結果：${results.length - failed.length}/${results.length} 通過 ===`)
  failed.forEach((f) => console.log('  FAIL:', f.name))
  process.exit(failed.length ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
