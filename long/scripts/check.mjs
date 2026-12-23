// Behaviour checks against dist/. Usage: node scripts/check.mjs [motion|reduced|fallback|touch]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const mode = process.argv[2] ?? 'motion'
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.glb': 'model/gltf-binary' }
const root = new URL('../dist/', import.meta.url).pathname
const srv = createServer(async (q, r) => {
  const u = q.url.split('?')[0], p = u === '/' ? '/index.html' : u
  try {
    const b = await readFile(join(root, p))
    r.writeHead(200, { 'content-type': mime[extname(p)] ?? 'application/octet-stream' }).end(b)
  } catch { r.writeHead(404).end() }
}).listen(0)
const gpu = mode === 'fallback' ? ['--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const browser = await chromium.launch({ args: gpu })
const ctx = await browser.newContext(mode === 'touch' ? { ...devices['iPhone 13'], defaultBrowserType: undefined } : { viewport: { width: 640, height: 400 }, reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference' })
const page = await ctx.newPage()
// count AudioContexts, so autoplay would be caught
await page.addInitScript(() => { window.__audio = 0; const A = window.AudioContext; window.AudioContext = class extends A { constructor(...a) { super(...a); window.__audio++ } } })
let bad = 0
const ok = (name, v, info = '') => { if (!v) bad++; console.log(`${mode}: ${v ? 'pass' : 'FAIL'}  ${name} ${info}`) }
const noise = []
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text()) && noise.push(m.text().slice(0, 300)))
page.on('pageerror', (e) => noise.push(e.message))
await page.goto(`http://localhost:${srv.address().port}/?debug`)
const at = () => page.evaluate(() => window.scene.s.p)
const until = async (f, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await page.waitForTimeout(200) } return false }

if (mode === 'fallback') {
  ok('static page appears', await until(async () => (await page.getByText('needs WebGL').count()) > 0))
  ok('both projects are on it', (await page.getByText('Cáng').count()) > 0 && (await page.getByText('Dēng').count()) > 0)
  await page.screenshot({ path: process.argv[3] ?? '/dev/null', type: 'png' }).catch(() => {})
} else {
  await page.waitForFunction(() => window.scene && !document.querySelector('[role=status]'), null, { timeout: 60000 })
  ok('page itself does not scroll', await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && getComputedStyle(document.body).overflow === 'hidden'))
  if (mode === 'motion') {
    await page.mouse.move(300, 150)
    await page.mouse.wheel(0, 900)
    ok('wheel moves the camera', await until(async () => (await at()) > 0.01))
    await page.keyboard.press('End')
    ok('End goes to the dragon', await until(async () => (await at()) > 0.995))
    await page.keyboard.press('Home')
    ok('Home goes back', await until(async () => (await at()) < 0.005))
    ok('no audio before a click', await page.evaluate(() => window.__audio === 0))
    await page.getByRole('button', { name: /Sound/ }).click()
    ok('sound turns on', await until(() => page.evaluate(() => window.__audio === 1 && /On/.test(document.querySelector('button[aria-pressed]').textContent))))
  }
  if (mode === 'reduced') {
    await page.mouse.move(300, 150)
    await page.mouse.wheel(0, 120)
    ok('one gesture lands on the house', await until(async () => Math.abs((await at()) - 0.355) < 0.001))
    await page.waitForTimeout(900)
    await page.mouse.wheel(0, 120)
    ok('next gesture lands on the ice', await until(async () => Math.abs((await at()) - 0.545) < 0.001))
    ok('clock is stopped', (await page.evaluate(() => window.scene.time)) === 0)
  }
  if (mode === 'touch') {
    ok('fits the phone', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.evaluate(() => {
      const c = document.querySelector('canvas')
      const f = (type, y) => c.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: c, clientX: 150, clientY: y })] }))
      f('touchstart', 600); for (let y = 580; y > 200; y -= 20) f('touchmove', y); f('touchend', 200)
    })
    ok('swipe moves the camera', await until(async () => (await at()) > 0.03))
    await page.evaluate(() => window.scene.jump(0.745))
  } else await page.evaluate(() => window.scene.jump(0.745))
  const label = page.getByRole('button', { name: /01 \/\// })
  await until(async () => (await label.getAttribute('style'))?.includes('visible'))
  await label.click()
  ok('label opens the drawer', await until(async () => (await page.getByRole('dialog').count()) === 1))
  ok('focus is on Close', await until(() => page.evaluate(() => /Close/.test(document.activeElement?.textContent ?? ''))))
  await page.keyboard.press('Shift+Tab')
  ok('focus stays inside', await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')))
  await page.keyboard.press('Escape')
  ok('Escape closes it', await until(async () => (await page.getByRole('dialog').count()) === 0))
  ok('focus returns to the label', await until(() => page.evaluate(() => /01 \/\//.test(document.activeElement?.textContent ?? ''))))
}
const real = mode === 'fallback' ? noise.filter((t) => !/WebGL/.test(t)) : noise
ok('console is clean', real.length === 0, real.join(' | '))
await browser.close()
srv.close()
process.exit(bad ? 1 : 0)
