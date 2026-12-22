// The limited demo is a separate entry point. It never imports the planner shell.
import { build } from 'esbuild'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const result = await build({
  entryPoints: ['demo/trial.tsx'],
  bundle: true,
  write: false,
  metafile: true,
  minify: true,
  jsx: 'automatic',
  target: 'safari16',
  define: { 'process.env.NODE_ENV': '"production"' },
})
for (const file of Object.keys(result.metafile.inputs)) {
  if (file.startsWith('src/'))
    assert.ok(['src/model.ts', 'src/hierarchy.ts', 'src/beijing.ts'].includes(file), file)
}
const icon = 'data:image/png;base64,' + readFileSync('cloud/public/icon-192.png').toString('base64')
const js = result.outputFiles[0].text.replaceAll('__ICON__', icon).replace(/<\/script/gi, '<\\/script')
const css = readFileSync('demo/trial.css', 'utf8')
const notice = ['LICENSE', 'THIRD_PARTY_NOTICES.txt']
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
const html = `<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><meta name="theme-color" content="#f4f6ff">
<title>无敌计划大王 · 互动体验</title>
<meta name="description" content="从今天到全年，亲手安排第一个 LLM 项目。只用示例数据，刷新即重置。">
<link rel="icon" href="${icon}"><link rel="license" href="https://polyformproject.org/licenses/noncommercial/1.0.0">
<style>${css}</style></head><body><div id="root"></div>
<noscript>互动体验需要 JavaScript。<a href="https://github.com/catink/mighty-planner">查看项目图解</a></noscript>
<pre hidden id="license-notices">${notice}</pre><script>${js}</script></body></html>`
assert.ok(
  !/localStorage|indexedDB|sessionStorage|navigator\.serviceWorker|\/api\/|\.netlify\.app|<script[^>]*\ssrc=/i.test(
    html,
  ),
)
mkdirSync('output', { recursive: true })
writeFileSync('output/mighty-planner-demo.html', html)
