// Embed the public PNG at standard Win32 shell sizes without a third-party graphics tool.
import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  const sizes = [16, 24, 32, 48, 64, 128, 256]
  const png = readFileSync('../cloud/public/icon-512.png').toString('base64')
  const entries = await page.evaluate(
    async ({ sizes, png }) => {
      const img = new Image()
      img.src = 'data:image/png;base64,' + png
      await img.decode()
      return sizes.map((n) => {
        const c = document.createElement('canvas')
        c.width = c.height = n
        const ctx = c.getContext('2d')
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(img, 0, 0, n, n)
        return Array.from(ctx.getImageData(0, 0, n, n).data)
      })
    },
    { sizes, png },
  )
  const head = Buffer.alloc(6 + 16 * sizes.length)
  head.writeUInt16LE(1, 2)
  head.writeUInt16LE(sizes.length, 4)
  let offset = head.length
  const data = entries.map((rgba, k) => {
    const n = sizes[k],
      pos = 6 + k * 16,
      row = Math.ceil(n / 32) * 4
    const bmp = Buffer.alloc(40 + n * n * 4 + row * n)
    bmp.writeUInt32LE(40, 0)
    bmp.writeUInt32LE(n, 4)
    bmp.writeUInt32LE(2 * n, 8)
    bmp.writeUInt16LE(1, 12)
    bmp.writeUInt16LE(32, 14)
    bmp.writeUInt32LE(n * n * 4, 20)
    for (let i = 0; i < n * n; i++) {
      const x = i % n,
        y = n - 1 - Math.floor(i / n),
        dst = 40 + 4 * (x + y * n)
      bmp[dst] = rgba[4 * i + 2]
      bmp[dst + 1] = rgba[4 * i + 1]
      bmp[dst + 2] = rgba[4 * i]
      bmp[dst + 3] = rgba[4 * i + 3]
      if (!rgba[4 * i + 3]) bmp[40 + 4 * n * n + row * y + (x >> 3)] |= 128 >> (x & 7)
    }
    head[pos] = head[pos + 1] = n % 256
    head.writeUInt16LE(1, pos + 4)
    head.writeUInt16LE(32, pos + 6)
    head.writeUInt32LE(bmp.length, pos + 8)
    head.writeUInt32LE(offset, pos + 12)
    offset += bmp.length
    return bmp
  })
  writeFileSync('planner.ico', Buffer.concat([head, ...data]))
} finally {
  await browser.close()
}
