import { chromium } from 'playwright'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, renameSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
mkdirSync('build', { recursive: true })
const root = mkdtempSync(resolve('build', '.icons-'))
const set = root + '/Icon.iconset'
const unpacked = root + '/Unpacked.iconset'
const check = process.argv[2] === '--check'
const target = check ? resolve(process.argv[3] || 'Icon.icns') : root + '/Icon.icns'
const variants = [16, 32, 128, 256, 512].flatMap((n) =>
  [1, 2].map((scale) => ({
    size: n * scale,
    name: 'icon_' + n + 'x' + n + (scale === 2 ? '@2x' : '') + '.png',
  })),
)
const logo = readFileSync('src/logo.svg', 'utf8')
let browser
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  // Rasterize the original SVG once offscreen. Repeated viewport screenshots
  // sometimes returned stale, duplicated strips when switching resolutions.
  const pngs = await page.evaluate(
    async ({ logo, sizes }) => {
      const canvas = (size) => {
        const c = document.createElement('canvas')
        c.width = c.height = size
        return c
      }
      const image = new Image()
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(logo)
      await image.decode()
      const master = canvas(2048)
      const dst = master.getContext('2d')
      const length = 1680
      const pad = (master.width - length) / 2
      dst.shadowColor = '#1c3a7b45'
      dst.shadowOffsetY = master.width * 0.02
      dst.shadowBlur = master.width * 0.04
      dst.drawImage(image, pad, pad, length, length)
      const results = {}
      for (const size of sizes) {
        const c = canvas(size)
        const ctx = c.getContext('2d')
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(master, 0, 0, size, size)
        results[size] = c.toDataURL('image/png').split(',')[1]
      }
      return results
    },
    { logo, sizes: [...new Set(variants.map((v) => v.size))] },
  )
  if (!check) {
    mkdirSync(set)
    for (const { name, size } of variants)
      writeFileSync(set + '/' + name, Buffer.from(pngs[size], 'base64'))
    execFileSync('iconutil', ['-c', 'icns', set, '-o', target])
  }
  // Inspect the actual ICNS slots after the system has encoded and decoded them.
  execFileSync('iconutil', ['-c', 'iconset', target, '-o', unpacked])
  const failures = []
  for (const { size, name } of variants) {
    const actual = readFileSync(unpacked + '/' + name).toString('base64')
    const metrics = await page.evaluate(
      async ({ size, actual, expected }) => {
        async function pixels(bytes) {
          const img = new Image()
          img.src = 'data:image/png;base64,' + bytes
          await img.decode()
          if (img.width !== size || img.height !== size) throw Error('Invalid slot dimensions')
          const c = document.createElement('canvas')
          c.width = c.height = size
          const ctx = c.getContext('2d', { willReadFrequently: true })
          ctx.drawImage(img, 0, 0)
          return ctx.getImageData(0, 0, size, size).data
        }
        const [a, b] = await Promise.all([pixels(actual), pixels(expected)])
        let l = size,
          t = size,
          r = -1,
          d = -1,
          err = 0,
          holes = 0
        const inset = Math.round(size * 0.16)
        for (let i = 0; i < a.length; i += 4) {
          const x = (i / 4) % size,
            y = Math.floor(i / 4 / size)
          if (a[i + 3] >= 128) {
            l = Math.min(l, x)
            r = Math.max(r, x)
            t = Math.min(t, y)
            d = Math.max(d, y)
          }
          if (x >= inset && x < size - inset && y >= inset && y < size - inset && a[i + 3] < 200) holes++
          err += Math.abs(a[i + 3] - b[i + 3])
          for (let k = 0; k < 3; k++) err += Math.abs(a[i + k] * a[i + 3] - b[i + k] * b[i + 3]) / 255
        }
        return {
          w: r - l + 1,
          h: d - t + 1,
          dx: Math.abs(l + r + 1 - size),
          dy: Math.abs(t + d + 1 - size),
          holes,
          mae: err / a.length,
        }
      },
      { size, actual, expected: pngs[size] },
    )
    const { w, h, dx, dy, holes, mae } = metrics
    const valid =
      w === h && Math.abs(w - size * 0.82) <= 1.1 && dx <= 1 && dy <= 1 && !holes && mae < 1.5
    console.log(valid ? 'PASS' : 'FAIL', name, w + 'x' + h, 'holes', holes, 'mean error', mae.toFixed(3))
    if (!valid) failures.push(name)
  }
  assert.deepEqual(failures, [], 'Damaged Mac icon slots')
  if (!check) {
    // Keep build/Icon.iconset aligned with the source asset used by future builds.
    mkdirSync('build/Icon.iconset', { recursive: true })
    for (const { name } of variants) renameSync(set + '/' + name, 'build/Icon.iconset/' + name)
    renameSync(target, 'Icon.icns')
  }
} finally {
  await browser?.close()
  rmSync(root, { recursive: true, force: true })
}
