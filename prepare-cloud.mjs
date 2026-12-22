import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
const buildId = createHash('sha256')
  .update(readFileSync('dist/index.html'))
  .update(readFileSync('cloud/public/sw.js'))
  .update(readFileSync('cloud/public/manifest.webmanifest'))
  .update(readFileSync('cloud/public/apple-touch-icon.png'))
  .update(readFileSync('cloud/public/maskable.png'))
  .update(version)
  .digest('hex')
  .slice(0, 16)
const head =
  `<meta name="wudi-build" content="${buildId}"><meta name="wudi-version" content="${version}">` +
  '<meta name="shixu-cloud" content="1"><meta name="theme-color" content="#ffffff"><meta name="apple-mobile-web-app-title" content="无敌计划大王"><meta name="apple-mobile-web-app-capable" content="yes"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"><link rel="icon" href="/favicon.svg">'
const html = readFileSync('dist/index.html', 'utf8')
  .replace('</head>', head + '</head>')
  .replace(
    "connect-src 'self' ws://localhost:* ws://127.0.0.1:*",
    "connect-src 'self'; frame-src 'none'; base-uri 'none'; worker-src 'self'; object-src 'none'",
  )
if (!html.includes('shixu-cloud') || html.includes('localhost:')) throw Error('检查网页打包结果')
if (process.env.VITE_SHIXU_HOST) {
  const host = process.env.VITE_SHIXU_HOST
  if (!/^[a-z0-9-]+\.netlify\.app$/.test(host) || !html.includes(host)) throw Error('Invalid host')
  writeFileSync('personal/lib/site.mjs', 'export const siteHost = ' + JSON.stringify(host) + '\n')
  mkdirSync('personal/public', { recursive: true })
  for (const f of [
    'manifest.webmanifest',
    'sw.js',
    'icon-192.png',
    'icon-512.png',
    'maskable.png',
    'apple-touch-icon.png',
    'favicon.svg',
  ])
    copyFileSync('cloud/public/' + f, 'personal/public/' + f)
  copyFileSync('THIRD_PARTY_NOTICES.txt', 'personal/public/THIRD_PARTY_NOTICES.txt')
  writeFileSync('personal/public/index.html', html)
  writeFileSync('personal/public/release.json', JSON.stringify({ version, build: buildId }))
  writeFileSync(
    'personal/public/sw.js',
    '// ' + buildId + '\n' + readFileSync('cloud/public/sw.js', 'utf8'),
  )
  const { build } = await import('esbuild')
  await build({
    entryPoints: ['src/model.ts'],
    format: 'esm',
    platform: 'node',
    bundle: true,
    outfile: 'personal/lib/model.mjs',
  })
} else {
  throw Error('Use node kit.mjs build HOST')
}
