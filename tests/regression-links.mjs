/* 舊連結回歸檢查：確認既有問卷與 Super 專案未受影響 */
import puppeteer from 'puppeteer-core'
import { existsSync } from 'node:fs'

const BASE = 'https://staurosleeace.github.io/ienglish-survey/'
const CASES = [
  ['7 日營（舊梯次 2026-10-06）', '#/?project=7day_english_camp&batch=2026-10-06', '有什麼不一樣'],
  ['7 日營（無 batch 參數）', '#/?project=7day_english_camp', '有什麼不一樣'],
  ['7 日營（8 碼 batch 寫法）', '#/?project=7day_english_camp&batch=20261208', '有什麼不一樣'],
  ['Super 開始問卷', '#/?project=super_parents_7day_1', '這 7 天，先陪自己看見什麼'],
  ['Super 結束問卷', '#/?project=super_parents_7day_1&form=closing', '謝謝您今天來'],
  ['後台', '#/admin', '後台'],
]

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const chrome = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ].find((c) => existsSync(c))
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 844 })
  let bad = 0
  for (const [name, hash, needle] of CASES) {
    await page.goto('about:blank', { waitUntil: 'load' })
    await page.goto(BASE + hash, { waitUntil: 'networkidle0' })
    await wait(900)
    const text = await page.evaluate(() => document.body.innerText)
    const ok = (text || '').includes(needle)
    if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} — ${await page.title()}`)
  }
  await browser.close()
  console.log(bad === 0 ? '\n回歸檢查全數通過' : `\n${bad} 項失敗`)
  process.exit(bad ? 1 : 0)
}
main().catch((e) => {
  console.error(e)
  process.exit(1)
})
