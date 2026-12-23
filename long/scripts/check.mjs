// Behaviour checks against a build. Usage: node scripts/check.mjs [motion reduced touch keys fallback claude]
// Each name runs in its own browser, all at once. "claude" needs dist-claude/, the rest need dist/.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const names = process.argv.slice(2)
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.webp': 'image/webp', '.glb': 'model/gltf-binary' }
const HOUSE = 0.355, ICE = 0.545, KEEPERS = 0.745

/** Serves the build under /App/ only, the way GitHub Pages does, so an absolute path would show up as a 404. */
function serve(mode) {
  const root = new URL(mode === 'claude' ? '../dist-claude/' : '../dist/', import.meta.url).pathname
  return createServer(async (q, r) => {
    const u = q.url.split('?')[0], ext = extname(u) || '.html'
    if (!u.startsWith('/App/') || (mode === 'claude' && /\.(glb|bin)$/.test(u))) return void r.writeHead(u.startsWith('/App/') ? 415 : 404).end()
    try {
      const b = await readFile(join(root, u === '/App/' ? 'index.html' : u.slice(5)))
      const csp = mode === 'claude' ? { 'content-security-policy': "default-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'" } : {}
      r.writeHead(200, { 'content-type': mime[ext] ?? 'application/octet-stream', ...csp }).end(b)
    } catch { r.writeHead(404).end() }
  }).listen(0)
}

async function check(mode) {
  const srv = serve(mode)
  const gl = mode === 'fallback' ? ['--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  const browser = await chromium.launch({ args: gl })
  const ctx = await browser.newContext(mode === 'touch' ? { ...devices['iPhone 13'], defaultBrowserType: undefined, deviceScaleFactor: 1 } : { viewport: { width: 480, height: 300 }, reducedMotion: mode === 'reduced' ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  // count AudioContexts, so autoplay would be caught
  await page.addInitScript(() => { window.__audio = 0; const A = window.AudioContext; window.AudioContext = class extends A { constructor(...a) { super(...a); window.__audio++ } } })
  let bad = 0
  const ok = (name, v, info = '') => { if (!v) bad++; console.log(`${mode}: ${v ? 'pass' : 'FAIL'}  ${name} ${v ? '' : info}`) }
  const noise = []
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text()) && noise.push(m.text().slice(0, 300)))
  page.on('pageerror', (e) => noise.push(e.message))
  const at = () => page.evaluate(() => window.scene.s.p)
  const until = async (f, ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await page.waitForTimeout(120) } return false }
  const lands = (p, ms) => until(async () => Math.abs((await at()) - p) < 1e-4 && (await page.evaluate(() => !window.scene.flight)), ms)
  /** Every position the camera was drawn at since the last call. */
  const watch = () => page.evaluate(() => {
    const s = window.scene, was = window.__seen ?? []
    if (!window.__seen) { const f = s.on.frame; s.on.frame = (x) => { window.__seen.push([performance.now(), x.p]); f(x) } }
    window.__seen = []
    return was
  })
  const between = (seen, a, b) => new Set(seen.filter(([, p]) => p > a + 0.01 && p < b - 0.01).map(([, p]) => p.toFixed(4))).size
  const swipe = (from, to, step = 20) => page.evaluate(([from, to, step]) => {
    const c = document.querySelector('canvas'), d = Math.sign(to - from)
    const f = (type, y) => c.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [new Touch({ identifier: 1, target: c, clientX: 150, clientY: y })] }))
    f('touchstart', from)
    for (let y = from; (to - y) * d > 0; y += step * d) f('touchmove', y + step * d)
    f('touchend', to)
  }, [from, to, step])
  const ready = () => page.waitForFunction(() => window.scene?.ready, null, { timeout: 60000 })
  const open = () => page.waitForFunction(() => !document.querySelector('[data-loader]'), null, { timeout: 60000 })

  await page.goto(`http://localhost:${srv.address().port}/App/?debug`)
  if (mode === 'fallback') {
    ok('static page appears', await until(async () => (await page.getByText('needs WebGL').count()) > 0))
    ok('both projects are on it', (await page.getByText('Cáng').count()) > 0 && (await page.getByText('Dēng').count()) > 0)
  } else {
    await ready()
    if (mode === 'reduced') {
      ok('asks before cutting or flying', await until(async () => (await page.getByRole('button', { name: 'Fly between scenes' }).count()) === 1))
      await page.getByRole('button', { name: 'Cut between scenes' }).click()
    }
    await open()
    await watch()
  }

  if (mode === 'claude') ok('runs without .glb or .bin files', true)
  if (mode === 'motion') {
    ok('page itself does not scroll', await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && getComputedStyle(document.body).overflow === 'hidden'))
    await page.mouse.move(300, 150)
    await page.mouse.wheel(0, 8)
    await page.waitForTimeout(1600)
    ok('a stray touch of the wheel drifts back', (await at()) < 0.001, await at())
    await watch()
    await page.mouse.wheel(0, 100)
    ok('one scroll lands on the house', await lands(HOUSE), await at())
    const seen = await watch()
    ok('it flies there instead of cutting', between(seen, 0, HOUSE) >= 8, `${between(seen, 0, HOUSE)} frames in between`)
    ok('it never goes backwards', seen.every(([, p], i) => !i || p >= seen[i - 1][1] - 1e-6))
    await page.mouse.wheel(0, 100)
    await until(async () => (await at()) > 0.42)
    await page.mouse.wheel(0, -100)
    ok('scrolling back turns it round', await lands(HOUSE), await at())
    for (let i = 0; i < 25; i++) { await page.mouse.wheel(0, 40 * 0.8 ** i + 1); await page.waitForTimeout(16) }
    ok('a trackpad swipe with momentum moves one scene', (await lands(ICE)) && (await page.waitForTimeout(900), Math.abs((await at()) - ICE) < 1e-4), await at())
    ok('no audio before a click', await page.evaluate(() => window.__audio === 0))
    await page.getByRole('button', { name: /Sound/ }).click()
    ok('sound turns on', await until(() => page.evaluate(() => window.__audio === 1 && /On/.test(document.querySelector('button[aria-pressed]').textContent))))
    ok('no motion switch unless the device asks for less', (await page.getByRole('button', { name: /Motion/ }).count()) === 0)
  }
  if (mode === 'keys') {
    await page.keyboard.press('ArrowDown')
    ok('Down flies to the house', await lands(HOUSE), await at())
    await page.keyboard.press('Shift+Space')
    ok('Shift Space flies back', await lands(0), await at())
    await page.keyboard.press('End')
    ok('End flies to the dragon', await lands(1), await at())
    await page.keyboard.press('Home')
    ok('Home flies back', await lands(0), await at())
  }
  if (mode === 'reduced') {
    await page.mouse.move(300, 150)
    await page.mouse.wheel(0, 120)
    ok('Cut: one scroll shows the house', await lands(HOUSE), await at())
    ok('Cut: nothing in between', between(await watch(), 0, HOUSE) === 0)
    ok('Cut: the clock is stopped', (await page.evaluate(() => window.scene.time)) === 0)
    await page.getByRole('button', { name: 'Motion: Off' }).click()
    await page.waitForTimeout(900)
    await watch()
    await page.mouse.wheel(0, 120)
    ok('Motion on: the next scroll flies', (await lands(ICE)) && between(await watch(), HOUSE, ICE) >= 5, await at())
    await page.reload()
    await ready()
    await open()
    ok('the choice is remembered', (await page.getByRole('button', { name: 'Motion: On' }).count()) === 1)
    await page.evaluate(() => { window.__seen = undefined })
  }
  if (mode === 'touch') {
    ok('fits the phone', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await swipe(500, 485, 5)
    await page.waitForTimeout(1300)
    ok('a wobble goes nowhere', (await at()) < 0.001, await at())
    await watch()
    await swipe(600, 330)
    ok('one swipe lands on the house', await lands(HOUSE), await at())
    ok('it flies there instead of cutting', between(await watch(), 0, HOUSE) >= 6)
    await swipe(330, 600)
    ok('swiping back returns', await lands(0), await at())
  }

  if (['motion', 'reduced', 'touch'].includes(mode)) {
    await page.evaluate((p) => window.scene.jump(p), KEEPERS)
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
  if (mode === 'touch') {
    // Stop the real loop and feed it made-up frame times instead.
    const [capped, slow] = await page.evaluate(() => {
      const s = window.scene
      s.alive = false
      return [() => 33.3, (dpr) => 10 + 30 * dpr * dpr].map((ms) => {
        Object.assign(s, { dpr: 1.5, slow: 0, tried: null, misses: 0 })
        s.stats.fps = 60
        for (let i = 0; i < 600; i++) s.adapt(ms(s.dpr))
        return s.dpr
      })
    })
    ok('a phone held at 30 fps keeps its sharp picture', capped === 1.5, capped)
    ok('a slow phone gets a lighter picture', slow < 1, slow)
  }
  const real = mode === 'fallback' ? noise.filter((t) => !/WebGL/.test(t)) : noise
  ok('console is clean', real.length === 0, real.join(' | '))
  await browser.close()
  srv.close()
  return bad
}

const results = await Promise.all(names.map((n) => check(n).catch((e) => { console.log(`${n}: FAIL  ${e.message.split('\n')[0]}`); return 1 })))
process.exit(results.some(Boolean) ? 1 : 0)
