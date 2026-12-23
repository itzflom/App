// Renders fixed scroll positions to PNG. Usage: node scripts/shots.mjs [out] [w] [h] [p,p,p] [flags: 2x reduced drawer]
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright')

const [out = 'shots', w = '1440', h = '810', ps = '0,0.15,0.355,0.545,0.745,1', flags = ''] = process.argv.slice(2)
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.glb': 'model/gltf-binary' }
const root = new URL('../dist/', import.meta.url).pathname
const srv = createServer(async (q, r) => {
  const p = q.url.split('?')[0]
  try {
    const b = await readFile(join(root, p === '/' ? 'index.html' : p))
    r.writeHead(200, { 'content-type': mime[extname(p)] ?? 'text/html' }).end(b)
  } catch { r.writeHead(404).end() }
}).listen(0)
const url = `http://localhost:${srv.address().port}/?debug`
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: flags.includes('2x') ? 2 : 1, reducedMotion: flags.includes('reduced') ? 'reduce' : 'no-preference' })
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver Message/.test(m.text()) && console.log(m.type(), m.text().slice(0, 1500)))
page.on('pageerror', (e) => console.log('pageerror', e.message, e.stack?.slice(0, 600)))
page.setDefaultTimeout(240000)
const t0 = Date.now()
if (flags.includes('reduced')) await page.addInitScript(() => localStorage.setItem('long-motion', 'cut'))
await page.goto(url)
await page.waitForFunction(() => window.scene && !document.querySelector('[data-loader]'), null, { timeout: 240000 })
console.log('ready in', Date.now() - t0, 'ms')
for (const p of ps.split(',')) {
  const s = await page.evaluate(async (p) => {
    window.scene.jump(p)
    const t = performance.now()
    await new Promise((r) => setTimeout(r, 3200))
    return { ...window.scene.stats, t: performance.now() - t }
  }, +p)
  await page.screenshot({ path: `${out}/${w}_${p}.png`, timeout: 240000 })
  if (flags.includes('drawer')) {
    for (const [i, name] of [[0, 'a'], [1, 'b']]) {
      await page.getByRole('button', { name: i ? /Next/ : /01 \/\// }).click()
      await page.waitForTimeout(4500)
      await page.screenshot({ path: `${out}/${w}_drawer_${name}.png`, timeout: 240000 })
    }
  }
  console.log(p, JSON.stringify(s))
}
await browser.close()
srv.close()
