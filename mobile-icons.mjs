// Compile the same vector logo as the Mac build. Phone launchers supply the corner mask.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const svg = readFileSync(new URL('./src/logo.svg', import.meta.url), 'utf8')
const fullBleed = svg.replace(/(<rect [^>]*?) rx="[^"]+"/, '$1')
assert.notEqual(fullBleed, svg)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  for (const [name, size] of [
    ['apple-touch-icon', 180],
    ['maskable', 512],
  ]) {
    const png = await page.evaluate(
      async ({ source, size }) => {
        const image = new Image()
        image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source)
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = size
        const context = canvas.getContext('2d')
        context.drawImage(image, 0, 0, size, size)
        const pixels = context.getImageData(0, 0, size, size).data
        let symbol = 0
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] !== 255) throw Error('Transparent phone icon')
          if (pixels[i] > 150) {
            symbol++
            const x = (((i / 4) % size) + 0.5) / size - 0.5
            const y = (Math.floor(i / 4 / size) + 0.5) / size - 0.5
            if (Math.hypot(x, y) > 0.4) throw Error('Logo outside mask safe zone')
          }
        }
        if (symbol < size * size * 0.1) throw Error('Missing phone symbol')
        return canvas.toDataURL().split(',')[1]
      },
      { source: fullBleed, size },
    )
    writeFileSync(
      new URL('./cloud/public/' + name + '.png', import.meta.url),
      Buffer.from(png, 'base64'),
    )
    console.log('PASS', name, size, 'opaque, safe for launcher masks')
  }
} finally {
  await browser.close()
}
